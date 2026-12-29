'use strict'
;(()=>{
  const api=window.desktop
  const el=id=>document.getElementById(id)
  const history=el('history'),prompt=el('upgrade')
  const check=el('checkNow'),later=el('later'),install=el('upgradeNow')
  const bar=el('downloadBar')
  let info,offer,checking=false,installing=false,autoStarted=false,preferencesBusy=false
  function status(id,message,error=false){
    el(id).textContent=message
    el(id).classList.toggle('error',error)
  }
  function node(tag,text,cls){
    const item=document.createElement(tag)
    item.textContent=text
    if(cls)item.className=cls
    return item
  }
  function showLog(){
    el('currentVersion').textContent='当前版本 v'+info.version
    for(const entry of info.log){
      const heading=node('h3','v'+entry.number+' · '+entry.title)
      if(entry.number===info.version)heading.append(node('span','当前版本','versionBadge'))
      const list=document.createElement('ul')
      for(const line of entry.lines)list.append(node('li',line))
      el('historyEntries').append(heading,list)
    }
    status('checkResult','启动时自动检查 GitHub 最新正式版')
  }
  function controls(){
    for(const id of ['muteSetting','mutePrompt']){
      el(id).checked=info.muted
      el(id).disabled=preferencesBusy||installing
    }
    later.disabled=preferencesBusy
    install.disabled=preferencesBusy||installing
    check.disabled=preferencesBusy||checking
  }
  async function setReminder(event){
    const muted=event.target.checked
    preferencesBusy=true
    const msg=prompt.open?'updateStatus':'checkResult'
    const task=api.muteUpdates(muted)
    controls()
    try{
      info.muted=await task
      status(msg,info.muted?'已关闭后续版本的自动提醒':'已恢复自动提醒')
    }catch(err){status(msg,err.message,true)}
    finally{preferencesBusy=false;controls()}
  }
  function present(){
    if(!offer||prompt.open)return
    el('versionPair').textContent='当前 v'+info.version+'  →  最新 v'+offer.remote
    // Release descriptions are untrusted plain text, never HTML.
    el('releaseNotes').textContent=offer.notes.replace(/^#{1,6}\s+/gm,'').replace(/\*\*/g,'').trim()||'此版本未提供更新说明。'
    el('upgradeHint').textContent=offer.canDownload?
      '下载并校验完成后，吉课会自动重启，学校登录会话将结束。旧版程序会保留，课表和收藏继续使用。':
      '缺少匹配的免安装包或校验文件，或正在从源码运行。请前往发布页查看。'
    install.textContent=offer.canDownload?'更新到 v'+offer.remote:'查看 v'+offer.remote+' 发布页'
    later.textContent='暂不更新'
    status('updateStatus','')
    bar.hidden=true
    controls()
    prompt.showModal()
    later.focus()
  }
  async function run(manual){
    if(!info||checking||installing)return
    autoStarted=true
    checking=true
    offer=null
    controls()
    check.textContent='检查中…'
    status('checkResult','正在连接 GitHub…')
    try{
      const result=await api.checkUpdates()
      const latest='GitHub 最新正式版 v'+result.remote
      if(result.order<=0){
        status('checkResult',result.order===0?'已是最新正式版':latest+'，当前版本更高')
        return
      }
      offer=result
      status('checkResult',latest+' 可用')
      if(manual||!info.muted){
        if(!manual&&document.querySelector('dialog[open]')){
          const afterClose=()=>{
            if(document.querySelector('dialog[open]'))return
            document.removeEventListener('close',afterClose,true)
            if(offer===result&&!info.muted)present()
          }
          document.addEventListener('close',afterClose,true)
        }else present()
      }
    }catch(err){status('checkResult',err.message,true)}
    finally{checking=false;check.textContent='检查更新';controls()}
  }
  api.updateProgress(step=>{
    if(!installing)return
    if(typeof step==='number'){
      bar.value=step
      status('updateStatus','正在下载 '+step+'%')
    }else{
      later.disabled=true
      bar.removeAttribute('value')
      status('updateStatus',step==='extract'?'正在校验并解压安装包…':'正在准备重启…')
    }
  })
  async function upgrade(){
    if(!offer||installing)return
    if(!offer.canDownload)return api.releasePage().catch(err=>status('updateStatus',err.message,true))
    installing=true
    controls()
    later.textContent='取消下载'
    install.textContent='正在更新…'
    bar.hidden=false
    bar.value=0
    status('updateStatus','正在获取校验信息…')
    try{await api.installUpdate(offer.remote)}
    catch(err){
      installing=false
      controls()
      bar.hidden=true
      later.textContent='暂不更新'
      install.textContent='更新到 v'+offer.remote
      status('updateStatus',err.message,true)
    }
  }
  prompt.oncancel=event=>{if(installing||preferencesBusy)event.preventDefault()}
  later.onclick=()=>{
    if(!installing)return prompt.close()
    later.disabled=true
    api.cancelUpdate()
  }
  install.onclick=upgrade
  check.onclick=()=>run(true)
  el('muteSetting').onchange=el('mutePrompt').onchange=setReminder
  el('releaseLink').onclick=()=>api.releasePage().catch(err=>status('checkResult',err.message,true))
  el('historyClose').onclick=()=>history.close()
  el('versions').onclick=()=>{
    if(!info)return toast('正在加载版本信息')
    history.showModal()
    el('historyEntries').scrollTop=0
  }
  api.updateInfo().then(result=>{
    info=result
    showLog()
    controls()
    if(info.restored)toast('更新未完成，已恢复原版本')
    setTimeout(()=>{if(!autoStarted)run(false)},2000)
  }).catch(()=>toast('版本信息暂不可用'))
})()
