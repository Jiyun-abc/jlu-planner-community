'use strict'
const $=id=>document.getElementById(id)
const {days,timing,at,reason,weeksText,clockRange,weekCount}=Planner
const api=window.desktop
const escapeHtml=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const e=escapeHtml
const icon=id=>'<svg><use href="#i-'+id+'"/></svg>'
let plan,week,selected=[],warnings=new Map(),colors=[],slot=null,tab='all',saving=false,busy=false,timer
function toast(message){
  $('toast').textContent=message
  $('toast').classList.add('show')
  clearTimeout(timer)
  timer=setTimeout(()=>$('toast').classList.remove('show'),3000)
}
const option=(value,text)=>new Option(text,value)
const weekNumbers=Array.from({length:weekCount},(_,i)=>i+1)
$('current').replaceChildren(...weekNumbers.map(w=>option(w,'第 '+w+' 周')))
$('weeks').innerHTML=weekNumbers.map(w=>'<button data-week="'+w+'" aria-label="第 '+w+' 周">'+w+'</button>').join('')
const inWeek=s=>s.weeks.includes(week)
function load({list,plan:data}){
  plan=data
  week=plan?.week||1
  showPlans(list)
  colors=plan?.stats.map(s=>s.group)||[]
  $('category').replaceChildren(option('','全部类别'),...colors.map(g=>option(g,g)),option('已选课程','已选课程'))
  slot=null;tab='all'
  reset()
  render()
}
function reset(){
  $('q').value='';$('category').value='';$('free').checked=false;$('weekOnly').checked=false
}
function render(){
  selected=plan?.ids.map(id=>plan.courses.find(c=>c.id===id))||[]
  warnings=new Map((plan?.courses||[]).map(c=>[c.id,reason(c,selected)]))
  $('saved').innerHTML=plan?icon('check')+' 已保存在本机':''
  renderWeek()
}
function renderWeek(){
  $('current').value=week
  $('prev').disabled=week===1
  $('next').disabled=week===weekCount
  const times=selected.flatMap(c=>c.slots)
  $('summary').innerHTML='本周 <b>'+times.filter(inWeek).length+'</b> 次 <i></i>已排 <b>'+selected.length+'</b> 个班 <i></i>合计 <b>'+Number(selected.reduce((a,c)=>a+(+c.credit||0),0).toFixed(2))+'</b> 学分'
  for(const button of $('weeks').children){
    const w=Number(button.dataset.week)
    button.classList.toggle('active',w===week)
    button.setAttribute('aria-pressed',String(w===week))
    button.title='第 '+w+' 周 · 已排 '+times.filter(s=>s.weeks.includes(w)).length+' 次课'
  }
  grid();cards()
}
function grid(){
  const periods=Math.max(Planner.periods.length,...(plan?.courses||[]).flatMap(c=>c.slots.map(s=>s.end)))
  const grid=$('grid')
  grid.style.setProperty('--count',periods)
  let html=['节次',...days.slice(1)].map((day,i)=>'<div class="day '+(i>5?'weekend':'')+'">'+day+'</div>').join('')
  const counts=new Map()
  for(const c of plan?.courses||[]){
    if(plan.ids.includes(c.id)||warnings.get(c.id))continue
    const seen=new Set()
    for(const t of c.slots)if(t.weeks.includes(week))
      for(let p=t.start;p<=t.end;p++)seen.add(t.day+'-'+p)
    for(const id of seen)counts.set(id,(counts.get(id)||0)+1)
  }
  for(let p=1;p<=periods;p++){
    html+='<div class="period" style="grid-area:'+(p+1)+' / 1"><b>'+p+'</b><span>'+clockRange(p)+'</span></div>'
    for(let d=1;d<=7;d++){
      const c=selected.find(c=>at(c,week,d,p))
      const t=c&&at(c,week,d,p)
      if(t&&p!==t.start)continue
      const span=t?t.end-p+1:1
      const focus=slot?.day===d&&slot.period>=p&&slot.period<p+span
      const count=counts.get(d+'-'+p)||0
      const title='第'+week+'周 '+days[d]+' 第'+p+'节 '+clockRange(p,p+span-1)+' · '+(t?(c.source?'已选 · ':'')+c.name+' '+timing(t)+' '+t.room:count+' 个可加入教学班')
      const content=t?'<div class="block"><strong>'+e(c.name)+'</strong><small>'+e(t.room||c.teacher)+'</small><small>'+weeksText(t.weeks)+'</small></div>':
        '<span class="count">'+(count||'')+'</span><span class="plus">+</span>'
      html+='<button data-d="'+d+'" data-p="'+p+'" data-span="'+span+'" style="grid-area:'+(p+1)+' / '+(d+1)+' / span '+span+'" class="cell '+(d>5?'weekend ':'')+(t?'occupied tone'+(selected.indexOf(c)%5):'')+(c?.source?' fixed':'')+(focus?' focus':'')+'" title="'+e(title)+'" aria-label="'+e(title)+'">'+content+'</button>'
    }
  }
  grid.innerHTML=html
  $('hint').textContent=plan?'格内数字为本周该节可加入的教学班数，点击查看详情':'先采集课程，再点击格子选择教学班'
}
function cards(){
  const filter=$('category').value,query=$('q').value.toLowerCase().trim()
  const mine=tab==='mine',starred=tab==='favorites'
  const favorites=new Set(plan?.favorites||[])
  const pool=plan?.courses||[]
  const showing=mine?selected:starred?pool.filter(c=>favorites.has(c.id)):pool
  const matches=showing.filter(c=>
    (!slot||at(c,week,slot.day,slot.period))&&
    (!$('weekOnly').checked||c.slots.some(inWeek))&&
    (!filter||(filter==='已选课程'?!!c.source:c.groups.includes(filter)))&&
    (!query||[c.name,c.teacher,c.code,c.section,c.campus].join(' ').toLowerCase().includes(query))&&
    (mine||!$('free').checked||!warnings.get(c.id)&&!plan.ids.includes(c.id)))
  const rank=c=>plan.ids.includes(c.id)?0:warnings.get(c.id)?2:1
  if(slot)matches.sort((a,b)=>rank(a)-rank(b))
  for(const id of ['all','mine','favorites']){
    $(id).classList.toggle('active',tab===id)
    $(id).setAttribute('aria-pressed',String(tab===id))
  }
  $('favorites').textContent='我的收藏 '+favorites.size
  $('mine').textContent='已排课程 '+selected.length
  $('available').hidden=mine
  $('weekFilter').hidden=!!slot
  const periodLabel=slot?'第'+week+'周 '+days[slot.day]+' 第'+slot.period+'节':''
  $('scope').innerHTML=(slot?'<button id="clear" title="清除时段筛选">'+periodLabel+icon('x')+'</button>':'<span>'+($('weekOnly').checked?'第 '+week+' 周':'全学期')+'</span>')+'<span>'+matches.length+' 个教学班</span>'
  if(slot)$('clear').onclick=()=>{slot=null;grid();cards()}
  const list=$('cards')
  list.scrollTop=0
  list.innerHTML=matches.map(c=>{
    const added=plan.ids.includes(c.id),msg=warnings.get(c.id)
    const saved=favorites.has(c.id),label=saved?'取消收藏':'收藏'
    const star='<button type="button" class="favorite" data-favorite="'+e(c.id)+'" aria-pressed="'+saved+'" aria-label="'+label+' '+e(c.name+' '+(c.section||''))+'" title="'+label+'">'+icon('star')+(saved?'已收藏':'收藏')+'</button>'
    const action=added?'移出课表':msg?(c.issue?'待核实':msg.includes('时间冲突')?'时间冲突':'已排同课'):icon('plus')+'加入'
    const info=[c.teacher,c.category,c.credit!==''?c.credit+' 学分':'',c.campus].filter(Boolean)
    const lines=c.slots.map(s=>'<div class="meeting'+(inWeek(s)?' thisWeek':'')+'">'+icon('time')+'<div>'+timing(s)+'<small>'+e([clockRange(s.start,s.end),s.room].filter(Boolean).join(' · '))+'</small></div></div>').join('')
    return '<article class="tone'+Math.max(0,colors.indexOf(c.groups[0]))+(added?' added':'')+'"><div class="row"><span class="tag">'+e(c.groups.join(' / '))+'</span><span class="code">'+e(c.code)+(c.section?' · '+e(c.section)+'班':'')+'</span></div>'+
      (c.source?'<div class="source">✓ 已选 · '+(plan.imported?'导入记录 · ':'')+({school:'官网读取',manual:'手动补录',catalog:'课程库确认'})[c.source]+'</div>':'')+
      (c.review||c.catalogReview?'<div class="warning">待核对 · '+e([c.review,c.catalogReview].filter(Boolean).join(' · '))+'</div>':'')+
      '<div class="courseTitle"><h3>'+e(c.name)+'</h3>'+star+'</div>'+
      (msg?'<div class="warning">'+e(msg)+(c.issue&&c.raw?' · '+e(c.raw):'')+'</div>':'')+
      '<div class="info">'+e(info.join(' · '))+'</div>'+lines+
      '<div class="bottom"><span>'+(added?icon('check')+' 已加入':c.issue?'':c.slots.some(s=>s.weeks.includes(week))?'本周上课':'本周无课')+
      '</span>'+(c.source==='manual'?'<button data-edit="'+e(c.id)+'">编辑</button>':'')+'<button class="'+(added?'remove':'add')+'" data-id="'+e(c.id)+'" '+(msg?'disabled':'')+'>'+action+'</button></div></article>'
  }).join('')||'<div class="empty">'+(!plan?'尚无课程数据<br><button class="primary" id="first">采集课程</button>':starred&&!favorites.size?'还没有收藏的课程<br>点击课程卡片上的星标即可收藏<br><button id="browse">查看候选课程</button>':mine&&!selected.length?'还没有排入课程<br>点击课表选择上课时段':'没有匹配的课程<br><button id="reset">清除筛选</button>')+'</div>'
  if($('browse'))$('browse').onclick=()=>$('all').click()
  if($('first'))$('first').onclick=openDialog
  if($('reset'))$('reset').onclick=()=>{reset();slot=null;grid();cards()}
}
async function change(ids){
  if(saving)return false
  const editing=plan
  saving=true
  try{
    await api.edit(editing.batch,week,ids)
    if(plan!==editing)return false
    plan.ids=ids
    render()
    return true
  }catch(err){toast(err.message);return false}
  finally{saving=false}
}
$('plans').onchange=async()=>{
  const batch=$('plans').value
  $('plans').disabled=true
  try{
    const data=await api.state(batch)
    await api.previewWeek(batch,data.plan.week)
    load(data)
  }catch(err){$('plans').value=plan?.batch||'';toast(err.message)}
  finally{$('plans').disabled=false}
}
function previewWeek(w){
  if(!Number.isInteger(w)||w<1||w>weekCount||w===week)return
  week=w
  const target=plan
  if(target){
    target.week=w
    api.previewWeek(target.batch,w).catch(err=>{
      if(target===plan&&week===w){
        $('saved').textContent='预览周次未保存'
        toast(err.message)
      }
    })
  }
  renderWeek()
}
$('weeks').onclick=ev=>previewWeek(Number(ev.target.dataset.week))
$('current').onchange=()=>previewWeek(Number($('current').value))
$('prev').onclick=()=>previewWeek(week-1)
$('next').onclick=()=>previewWeek(week+1)
$('grid').onclick=ev=>{
  const cell=ev.target.closest('[data-d]')
  if(!cell)return
  if(!plan)return openDialog()
  const r=cell.getBoundingClientRect(), span=+cell.dataset.span
  const offset=ev.detail?Math.max(0,Math.min(span-1,Math.floor((ev.clientY-r.top)*span/r.height))):0
  slot={day:+cell.dataset.d,period:+cell.dataset.p+offset}
  tab='all';reset();grid();cards()
}
$('cards').onclick=async ev=>{
  const star=ev.target.closest('[data-favorite]')
  if(star){
    if(star.disabled)return
    const target=plan,id=star.dataset.favorite,enabled=!target.favorites.includes(id)
    const focused=document.activeElement===star
    star.disabled=true
    try{
      const favorites=await api.setFavorite(target.batch,id,enabled)
      if(target!==plan)return
      target.favorites=favorites
      const scroll=$('cards').scrollTop
      cards()
      $('cards').scrollTop=scroll
      if(focused)$('cards').querySelector('[data-favorite="'+CSS.escape(id)+'"]')?.focus({preventScroll:true})
      toast(enabled?'已加入我的收藏':'已取消收藏')
    }catch(err){toast(err.message)}
    finally{star.disabled=false}
    return
  }
  const edit=ev.target.closest('[data-edit]')
  if(edit)return openEnrollment(plan.courses.find(c=>c.id===edit.dataset.edit))
  const btn=ev.target.closest('[data-id]')
  if(!btn||btn.disabled||saving)return
  const id=btn.dataset.id,added=plan.ids.includes(id)
  const fixed=plan.courses.find(c=>c.id===id&&c.source)
  if(fixed)return removeFixed(fixed)
  if(!added&&warnings.get(id))return toast(warnings.get(id))
  const scroll=$('cards').scrollTop
  if(await change(added?plan.ids.filter(k=>k!==id):[...plan.ids,id])){
    if(!slot)$('cards').scrollTop=scroll
    toast(added?'已移出全部时段':'已加入该班全部上课时段')
  }
}
for(const id of ['q','category','free','weekOnly'])$(id).oninput=cards
for(const id of ['all','mine','favorites'])$(id).onclick=()=>{tab=id;slot=null;reset();grid();cards()}
function stats(data){
  return '<table><thead><tr><th>官网类别</th><th>页数</th><th>官网条数</th><th>教学班</th></tr></thead><tbody>'+
    data.stats.map(x=>'<tr><td>'+e(x.group)+'</td><td>'+x.pages+'</td><td>'+x.total+'</td><td>'+x.count+'</td></tr>').join('')+'</tbody></table>'
}
function openDialog(){
  $('importNotice').hidden=!plan?.imported
  $('address').value=plan?.address||''
  $('last').innerHTML=plan?.updated?'<h4>上次采集 · '+new Date(plan.updated).toLocaleString('zh-CN')+'</h4>'+stats(plan)+'<p>共 '+plan.courses.length+' 个教学班，'+plan.courses.filter(c=>c.issue).length+' 个时间待核实。换学期时可粘贴新链接或清空地址从首页进入。</p>':''
  $('progress').textContent='';$('preview').innerHTML=''
  $('collect').showModal()
}
function lock(value){
  busy=value
  for(const id of ['address','open','start','apply'])if($(id))$(id).disabled=value
}
$('sync').onclick=openDialog
$('close').onclick=()=>$('collect').close()
$('collect').onclose=()=>api.cancel()
$('open').onclick=async()=>{
  $('preview').innerHTML=''
  try{await api.open($('address').value.trim());$('progress').textContent='请手动登录并进入选课列表。'}
  catch(err){$('progress').textContent=err.message}
}
$('focus').onclick=async()=>{try{await api.focus()}catch(err){$('progress').textContent=err.message}}
api.progress(msg=>{$('progress').textContent='正在读取 '+msg})
$('start').onclick=async()=>{
  if(busy)return
  lock(true)
  $('preview').innerHTML='';$('last').innerHTML=''
  try{
    const p=await api.collect(plan?.batch)
    $('progress').textContent='已完成读取，请核对后保存。'
    $('preview').innerHTML=(p.link?'<p>确认后将把本地课表关联到此批次。</p>':'')+stats(p)+
      (p.favoriteCount||p.lostFavorites.length?'<p>保留收藏 '+p.favoriteCount+' 个班。</p>':'')+
      (p.lostFavorites.length?'<div class="warning">以下教学班已下架或无法匹配，确认更新后将移出收藏<br>'+p.lostFavorites.map(e).join('<br>')+'</div>':'')+
      (p.fixed?'<p>保留已选 '+p.fixed+' 个班。'+(p.review.length?'候选时段有变化，仍使用已选时间，请核对 '+e(p.review.join('、')):'')+'</p>':'')+'<p>共 '+p.total+' 个教学班，'+p.missing+' 个时间待核实。'+
      (p.existing?'新增 '+p.added+'，移除 '+p.removed+'，保留已排 '+p.ids.length+'。':'将建立独立档案，其他批次不变。')+'</p>'+
      (p.changed.length?'<p>已排课程有调整 · '+e(p.changed.join('、'))+'</p>':'')+
      (p.dropped.length?'<div class="warning">以下课程将移出课表<br>'+p.dropped.map(e).join('<br>')+'</div>':'')+
      '<label>课表名称（选填） · '+e(p.code)+'<input id="label" maxlength="60" value="'+e(p.label)+'"></label><button id="apply" class="primary">'+(p.link?'关联并保存':p.existing?'确认替换本批次':'保存新批次')+'</button>'
    $('apply').onclick=async()=>{
      lock(true)
      try{load(await api.apply($('label').value));$('collect').close();toast('课程已保存在本机')}
      catch(err){$('progress').textContent=err.message}finally{lock(false)}
    }
  }catch(err){$('progress').textContent=err.message+'。原课表未更改。'}
  finally{lock(false)}
}
api.state().then(load).catch(err=>toast(err.message))

const enroll=$('enrollment')
let editingId=null,enrollBusy=false,enrollRun=0
function reportEnrollment(text='',error=false){
  $('enrollMessage').classList.toggle('error',error)
  $('enrollMessage').textContent=text
  if(error)$('enrollMessage').scrollIntoView({block:'nearest'})
}
function setMethod(mode){
  for(const button of $('methods').children){
    const active=button.dataset.mode===mode
    button.classList.toggle('active',active)
    button.setAttribute('aria-pressed',String(active))
    $(button.dataset.mode+'Pane').hidden=!active
  }
  reportEnrollment()
  if(mode==='catalog')showOptions()
  $('enrollTitle').textContent=editingId?'编辑已选课程':'添加已选课程'
}
function addTime(s={}){
  const row=document.createElement('div')
  row.className='timeRow'
  const select=(label,field,values,initial)=>'<label>'+label+'<select class="'+field+'">'+values.map((v,i)=>'<option value="'+(i+1)+'" '+(i+1===initial?'selected':'')+'>'+v+'</option>').join('')+'</select></label>'
  const periods=Planner.periods.map((_,i)=>i+1)
  const start=s.start||slot?.period||1
  row.innerHTML=select('星期','day',days.slice(1),s.day||slot?.day||1)+
    select('开始节','from',periods,start)+select('结束节','to',periods,s.end||Math.min(12,start+1))+
    '<label>周次<input class="weeks" required maxlength="200" placeholder="如 1-16" value="'+e(s.weeks?.join(',')||'')+'"></label>'+
    '<label>地点<input class="room" maxlength="100" placeholder="选填" value="'+e(s.room)+'"></label>'+
    '<button type="button" aria-label="删除时段">×</button>'
  row.querySelector('.from').onchange=ev=>{
    const end=row.querySelector('.to')
    if(+end.value<+ev.target.value)end.value=Math.min(12,+ev.target.value+1)
  }
  row.querySelector('button').onclick=()=>{if($('meetings').childElementCount>1)row.remove()}
  $('meetings').append(row)
  $('meetings').scrollTop=$('meetings').scrollHeight
}
function openEnrollment(course){
  if(saving||busy||enroll.open||enrollBusy)return
  editingId=course?.id||null
  $('schoolLink').value=plan?.address||''
  $('schoolPreview').replaceChildren()
  $('findClass').value=''
  $('methods').hidden=!!course
  $('manualPane').reset()
  $('meetings').replaceChildren()
  if(course){
    $('courseName').value=course.name
    $('courseCode').value=course.code
    $('classNo').value=course.section
    $('instructor').value=course.teacher
    $('credits').value=course.credit
    course.slots.forEach(addTime)
  }else addTime()
  $('saveClass').textContent=course?'保存修改':'确认添加'
  $('methods').querySelector('[data-mode=school]').hidden=!!plan?.imported
  setMethod(course?'manual':plan?.imported?'catalog':'school')
  enroll.showModal()
}
$('enroll').onclick=()=>openEnrollment()
$('dismiss').onclick=()=>enroll.close()
enroll.onclose=()=>{enrollRun++;api.cancel()}
$('methods').onclick=ev=>{if(ev.target.dataset.mode)setMethod(ev.target.dataset.mode)}
$('moreTime').onclick=()=>addTime()

async function submitEnrollment(fn){
  if(enrollBusy)return
  const run=++enrollRun
  enrollBusy=true
  const controls=[...enroll.querySelectorAll('button:enabled:not(#dismiss),input:enabled,select:enabled')]
  for(const el of controls)el.disabled=true
  reportEnrollment('正在处理…')
  try{
    const result=await fn()
    if(result?.plan){
      load(result)
      if(enroll.open)enroll.close()
      $('mine').click()
      toast(result.action||'已更新本机课表')
    }else if(run===enrollRun&&enroll.open)reportEnrollment(result||'')
  }catch(err){if(run===enrollRun&&enroll.open)reportEnrollment(err.message,true)}
  finally{
    for(const el of controls)el.disabled=false
    enrollBusy=false
  }
}
$('manualPane').onsubmit=ev=>{
  ev.preventDefault()
  const times=[...$('meetings').children].map(row=>{
    const val=id=>row.querySelector('.'+id).value
    return {text:val('weeks'),room:val('room'),day:+val('day'),start:+val('from'),end:+val('to')}
  })
  const input={kind:'manual',editId:editingId,name:$('courseName').value,teacher:$('instructor').value,
    code:$('courseCode').value,section:$('classNo').value,credit:$('credits').value,times}
  submitEnrollment(()=>api.confirmClass(plan?.batch,input))
}
function description(c){
  const detail=[c.code,c.section&&c.section+'班',c.teacher,c.category].filter(Boolean).join(' · ')
  return '<b>'+e(c.name)+'</b> <small>'+e(detail)+'</small><small>'+e(c.slots.map(s=>timing(s)+(s.room?' · '+s.room:'')).join('\n'))+'</small>'
}
function showOptions(){
  const query=Planner.key($('findClass').value)
  const options=(plan?.courses||[]).filter(c=>!c.groups.includes('已选课程')&&
    Planner.key([c.name,c.code,c.section,c.teacher].join(' ')).includes(query))
  $('classOptions').innerHTML=options.map(c=>{
    const why=warnings.get(c.id)
    const label=c.source?'已添加':plan.ids.includes(c.id)?'标为已选':'确认添加'
    return '<div class="selection"><div>'+description(c)+(why?'<small class="issue">'+e(why)+'</small>':'')+'</div>'+
      '<button data-confirm="'+e(c.id)+'" '+(c.source||why?'disabled':'')+'>'+label+'</button></div>'
  }).join('')||'<p>没有匹配的教学班。可先采集课程，或使用手动补录。</p>'
}
$('findClass').oninput=showOptions
$('classOptions').onclick=ev=>{
  const id=ev.target.dataset.confirm
  if(id)submitEnrollment(()=>api.confirmClass(plan.batch,{kind:'catalog',id}))
}
$('launchSchool').onclick=()=>submitEnrollment(async()=>{
  $('schoolPreview').replaceChildren()
  await api.open($('schoolLink').value.trim())
  return '请在独立窗口完成登录，进入选课批次后点击“读取已选课程”。'
})
$('backSchool').onclick=()=>submitEnrollment(()=>api.focus())
$('readSchool').onclick=()=>submitEnrollment(async()=>{
  $('schoolPreview').replaceChildren()
  const p=await api.readSelected(plan?.batch)
  if(!enroll.open)return
  const skipped=p.items.filter(i=>i.error).length
  $('schoolPreview').innerHTML='<p>官网共 '+p.total+' 个班，跳过 '+skipped+' 项。'+
    (p.link?'确认后将把本地课表关联到此批次。':'')+'冲突项不写入，官网未返回的班保留待核对。</p>'+
    '<div id="schoolList">'+p.items.map(i=>'<div class="selection"><div>'+description(i)+
      (i.previous?'<small>原安排 · '+e(i.previous.map(timing).join(' / '))+'</small>':'')+
      (i.error||i.notice?'<small class="issue">'+e(i.error||i.notice)+'</small>':'')+'</div><b class="flag">'+e(i.action)+'</b></div>').join('')+
    '</div><div class="actions"><button class="primary" id="acceptSelected" '+(p.changed?'':'disabled')+'>'+
    (p.changed?'确认保存可用更新':'无可保存的更新')+'</button></div>'
  $('acceptSelected').onclick=()=>submitEnrollment(()=>api.applySelected())
})
function removeFixed(course){
  const loseFavorite=plan.favorites.includes(course.id)&&course.groups.includes('已选课程')
  $('removeText').textContent='确定从本机移出「'+course.name+'」的全部时段和已选标记？'+(loseFavorite?'此班不在候选库中，其收藏也将移除。':'')+'此操作不会在学校退课。'
  $('removeFixed').showModal()
  $('keepFixed').onclick=()=>$('removeFixed').close()
  $('dropFixed').onclick=async()=>{
    $('dropFixed').disabled=true
    try{
      const result=await api.confirmClass(plan.batch,{kind:'remove',id:course.id})
      load(result)
      $('mine').click()
      toast(result.action)
    }catch(err){toast(err.message)}
    finally{$('dropFixed').disabled=false;$('removeFixed').close()}
  }
}

const manager=$('planManager')
let currentInfo,importInfo,fileBusy=false
function fullTitle(item){
  return item.code+(item.name?' ｜ '+item.name:'')
}
function showPlans(list){
  currentInfo=list.find(x=>x.batch===plan?.batch)
  const select=$('plans')
  select.replaceChildren()
  for(const imported of [false,true]){
    const group=document.createElement('optgroup')
    group.label=imported?'导入的课表':'我的课表'
    for(const item of list.filter(x=>x.imported===imported)){
      const title=(imported&&!item.code.startsWith('导入课表 · ')?'导入 · ':'')+fullTitle(item)
      const entry=option(item.batch,title)
      entry.title=title
      group.append(entry)
    }
    if(group.children.length)select.append(group)
  }
  if(!list.length)select.append(option('','尚未采集'))
  select.disabled=!list.length
  if(plan)select.value=plan.batch
  select.title=select.selectedOptions[0]?.text||''
}
function fileStatus(message='',error=false){
  $('fileStatus').textContent=message
  $('fileStatus').classList.toggle('error',error)
}
function managerControls(){
  const changed=currentInfo&&$('planName').value.trim()!==currentInfo.name
  $('saveName').disabled=fileBusy||!changed
  $('exportPlan').disabled=fileBusy||!plan||changed
  $('exportPlan').title=changed?'请先保存名称':'导出当前课表'
  for(const id of ['importPlan','closeManager','backToPlans','acceptImport','importName','planName'])
    $(id).disabled=fileBusy
  if(currentInfo)$('namePreview').textContent=fullTitle({...currentInfo,name:$('planName').value.trim()})
}
function managerHome(){
  $('managerTitle').textContent='课表管理'
  $('planHome').hidden=false
  $('importReview').hidden=true
  $('activePlan').hidden=!plan
  if(plan){
    $('planName').value=currentInfo.name
    $('planCode').textContent=currentInfo.code
    $('planKind').textContent=plan.imported?'导入的课表':'我的课表'
    $('planStats').textContent='第 '+week+' 周 · 已排 '+plan.ids.length+' 个班 · 已选 '+plan.courses.filter(c=>c.source).length+' · 收藏 '+plan.favorites.length
  }
  fileStatus()
  managerControls()
}
async function fileAction(action){
  if(fileBusy)return
  fileBusy=true
  fileStatus()
  managerControls()
  try{await action()}
  catch(err){fileStatus(err.message,true)}
  finally{fileBusy=false;managerControls()}
}
$('managePlans').onclick=()=>{
  if(saving||enrollBusy||busy||$('plans').disabled&&plan)return toast('请稍后再试')
  managerHome()
  manager.showModal()
}
manager.oncancel=ev=>{if(fileBusy)ev.preventDefault()}
manager.onclose=()=>{importInfo=null;api.cancelImport()}
$('closeManager').onclick=()=>manager.close()
$('planName').oninput=()=>{fileStatus();managerControls()}
$('nameForm').onsubmit=ev=>{
  ev.preventDefault()
  fileAction(async()=>{
    const result=await api.renamePlan(plan.batch,$('planName').value)
    plan.label=result.plan.label
    showPlans(result.list)
    managerHome()
    fileStatus('名称已保存')
  })
}
$('exportPlan').onclick=()=>fileAction(async()=>{
  if(await api.exportPlan(plan.batch))fileStatus('已导出当前课表')
})
$('importPlan').onclick=()=>fileAction(async()=>{
  const data=await api.previewImport()
  if(!data)return
  importInfo=data
  $('managerTitle').textContent='导入预览'
  $('planHome').hidden=true
  $('importReview').hidden=false
  $('newCode').textContent=data.code
  $('importName').value=data.name
  $('importCounts').textContent='第 '+data.week+' 周 · 共 '+data.count+' 个班 · 已排 '+data.selected+' · 已选 '+data.confirmed+' · 收藏 '+data.favorites
  $('importCourses').textContent=data.names.join('、')||'暂无已排课程'
})
$('backToPlans').onclick=()=>fileAction(async()=>{
  await api.cancelImport()
  importInfo=null
  managerHome()
})
$('importForm').onsubmit=ev=>{
  ev.preventDefault()
  fileAction(async()=>{
    load(await api.importPlan(importInfo.batch,$('importName').value))
    manager.close()
    toast('已保存到「导入的课表」，原课表不变')
  })
}
