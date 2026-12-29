const fs=require('node:fs')
const path=require('node:path')
const {checkLatest,install,errorText,releases}=require('./updates.cjs')
const {version}=require('../package.json')

function createUpdates(app,shell,ui,canInstall){
  const settings=path.join(app.getPath('userData'),'update-preferences.json')
  let muted=false,checking,release,controller,phase=''
  try{muted=JSON.parse(fs.readFileSync(settings,'utf8')).muted===true}catch{}
  const log=fs.readFileSync(path.join(__dirname,'../CHANGELOG.md'),'utf8').split(/^## v/m).slice(1).map(entry=>{
    const [heading,...lines]=entry.trim().split(/\r?\n/)
    const [number,title]=heading.split(' · ')
    return {number,title,lines:lines.filter(l=>l.startsWith('- ')).map(l=>l.slice(2))}
  })
  const restart=process.env.JIKE_RESTART
  const restored=process.env.JIKE_RESTORED==='1'
  delete process.env.JIKE_RESTART
  delete process.env.JIKE_RESTORED
  function ready(){
    if(/^\.jike-update-[a-zA-Z0-9]{6}$/.test(restart||'')){
      const stage=path.join(path.dirname(process.execPath),'..',restart)
      try{
        if(fs.realpathSync(stage)===stage&&fs.existsSync(path.join(stage,'waiting')))
          fs.writeFileSync(path.join(stage,'started'),version,{flag:'wx'})
      }catch{}
    }
    return {version,log,muted,restored}
  }
  async function check(){
    if(controller)throw Error('正在安装更新')
    if(!checking){
      release=null
      checking=checkLatest().then(data=>{
        release=data
        return {remote:data.remote,order:data.order,notes:data.notes,canDownload:!!data.artifact&&app.isPackaged}
      }).catch(err=>{throw Error(errorText(err))}).finally(()=>{checking=null})
    }
    return checking
  }
  async function upgrade(number){
    if(controller||checking||!canInstall()||!app.isPackaged)throw Error('请先结束采集，再用免安装版更新')
    if(!release?.artifact||release.remote!==number)throw Error('版本信息已变化，请重新检查')
    controller=new AbortController()
    phase='download'
    try{
      const profile=app.commandLine.getSwitchValue('user-data-dir')
      await install(release,profile,controller.signal,step=>{
        if(typeof step==='string')phase=step
        if(!ui.isDestroyed())ui.webContents.send('update-progress',step)
      })
      phase='done'
      setImmediate(()=>app.quit())
    }catch(err){
      const message=controller.signal.aborted?'已取消下载，当前版本未更改':errorText(err)
      controller=null
      phase=''
      throw Error(message)
    }
  }
  ui.on('close',event=>{
    if(controller&&phase!=='done'){
      event.preventDefault()
      controller.abort()
    }
  })
  return {
    updateInfo:ready,checkUpdates:check,
    muteUpdates:value=>{
      if(typeof value!=='boolean')throw Error('提醒设置无效')
      try{
        fs.writeFileSync(settings+'.tmp',JSON.stringify({muted:value}))
        fs.renameSync(settings+'.tmp',settings)
      }catch{throw Error('无法保存提醒偏好，请检查数据目录')}
      muted=value
      return muted
    },
    installUpdate:upgrade,
    cancelUpdate:()=>{if(phase==='download')controller?.abort()},
    releasePage:()=>shell.openExternal(releases+'/latest')
  }
}
module.exports={createUpdates}
