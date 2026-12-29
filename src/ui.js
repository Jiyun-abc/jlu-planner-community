'use strict'
const $=id=>document.getElementById(id)
const {days,timing,at,reason,weeksText,clockRange,weekCount}=Planner
const api=window.desktop
const escapeHtml=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const e=escapeHtml
const icon=id=>'<svg><use href="#i-'+id+'"/></svg>'
let plan,week,selected=[],warnings=new Map(),colors=[],slot=null,mine=false,saving=false,busy=false,timer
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
  $('plans').replaceChildren(...(list.length?list.map(x=>option(x.batch,x.label)):[option('','尚未采集')]))
  $('plans').disabled=!list.length
  if(plan)$('plans').value=plan.batch
  colors=plan?.stats.map(s=>s.group)||[]
  $('category').replaceChildren(option('','全部类别'),...colors.map(g=>option(g,g)))
  slot=null;mine=false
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
      const title='第'+week+'周 '+days[d]+' 第'+p+'节 '+clockRange(p,p+span-1)+' · '+(t?c.name+' '+timing(t)+' '+t.room:count+' 个可加入教学班')
      const content=t?'<div class="block"><strong>'+e(c.name)+'</strong><small>'+e(t.room||c.teacher)+'</small><small>'+weeksText(t.weeks)+'</small></div>':
        '<span class="count">'+(count||'')+'</span><span class="plus">+</span>'
      html+='<button data-d="'+d+'" data-p="'+p+'" data-span="'+span+'" style="grid-area:'+(p+1)+' / '+(d+1)+' / span '+span+'" class="cell '+(d>5?'weekend ':'')+(t?'occupied tone'+(selected.indexOf(c)%5):'')+(focus?' focus':'')+'" title="'+e(title)+'" aria-label="'+e(title)+'">'+content+'</button>'
    }
  }
  grid.innerHTML=html
  $('hint').textContent=plan?'格内数字为本周该节可加入的教学班数，点击查看详情':'先采集课程，再点击格子选择教学班'
}
function cards(){
  const filter=$('category').value,query=$('q').value.toLowerCase().trim()
  const showing=mine?selected:plan?.courses||[]
  const matches=showing.filter(c=>
    (!slot||at(c,week,slot.day,slot.period))&&
    (!$('weekOnly').checked||c.slots.some(inWeek))&&
    (!filter||c.groups.includes(filter))&&
    (!query||[c.name,c.teacher,c.code,c.section,c.campus].join(' ').toLowerCase().includes(query))&&
    (mine||!$('free').checked||!warnings.get(c.id)&&!plan.ids.includes(c.id)))
  const rank=c=>plan.ids.includes(c.id)?0:warnings.get(c.id)?2:1
  if(slot)matches.sort((a,b)=>rank(a)-rank(b))
  $('all').classList.toggle('active',!mine)
  $('mine').classList.toggle('active',mine)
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
    const action=added?'移出课表':msg?(c.issue?'待核实':'时间冲突'):icon('plus')+'加入'
    const info=[c.teacher,c.credit!==''?c.credit+' 学分':'',c.campus].filter(Boolean)
    const lines=c.slots.map(s=>'<div class="meeting'+(inWeek(s)?' thisWeek':'')+'">'+icon('time')+'<div>'+timing(s)+'<small>'+e([clockRange(s.start,s.end),s.room].filter(Boolean).join(' · '))+'</small></div></div>').join('')
    return '<article class="tone'+colors.indexOf(c.groups[0])+(added?' added':'')+'"><div class="row"><span class="tag">'+e(c.groups.join(' / '))+'</span><span class="code">'+e(c.code)+(c.section?' · '+e(c.section)+'班':'')+'</span></div>'+
      '<h3>'+e(c.name)+'</h3>'+
      (msg?'<div class="warning">'+e(msg)+(c.issue&&c.raw?' · '+e(c.raw):'')+'</div>':'')+
      '<div class="info">'+e(info.join(' · '))+'</div>'+lines+
      '<div class="bottom"><span>'+(added?icon('check')+' 已加入':c.issue?'':c.slots.some(s=>s.weeks.includes(week))?'本周上课':'本周无课')+
      '</span><button class="'+(added?'remove':'add')+'" data-id="'+e(c.id)+'" '+(msg?'disabled':'')+'>'+action+'</button></div></article>'
  }).join('')||'<div class="empty">'+(!plan?'尚无课程数据<br><button class="primary" id="first">采集课程</button>':mine&&!selected.length?'还没有排入课程<br>点击课表选择上课时段':'没有匹配的课程<br><button id="reset">清除筛选</button>')+'</div>'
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
$('plans').onchange=async()=>load(await api.state($('plans').value))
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
  mine=false;reset();grid();cards()
}
$('cards').onclick=async ev=>{
  const btn=ev.target.closest('[data-id]')
  if(!btn||btn.disabled||saving)return
  const id=btn.dataset.id,added=plan.ids.includes(id)
  if(!added&&warnings.get(id))return toast(warnings.get(id))
  const scroll=$('cards').scrollTop
  if(await change(added?plan.ids.filter(k=>k!==id):[...plan.ids,id])){
    if(!slot)$('cards').scrollTop=scroll
    toast(added?'已移出全部时段':'已加入该班全部上课时段')
  }
}
for(const id of ['q','category','free','weekOnly'])$(id).oninput=cards
for(const id of ['all','mine'])$(id).onclick=()=>{mine=id==='mine';slot=null;reset();grid();cards()}
function stats(data){
  return '<table><thead><tr><th>官网类别</th><th>页数</th><th>官网条数</th><th>教学班</th></tr></thead><tbody>'+
    data.stats.map(x=>'<tr><td>'+e(x.group)+'</td><td>'+x.pages+'</td><td>'+x.total+'</td><td>'+x.count+'</td></tr>').join('')+'</tbody></table>'
}
function openDialog(){
  $('address').value=plan?.address||''
  $('last').innerHTML=plan?'<h4>上次采集 · '+new Date(plan.updated).toLocaleString('zh-CN')+'</h4>'+stats(plan)+'<p>共 '+plan.courses.length+' 个教学班，'+plan.courses.filter(c=>c.issue).length+' 个时间待核实。换学期时可粘贴新链接或清空地址从首页进入。</p>':''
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
    const p=await api.collect()
    $('progress').textContent='已完成读取，请核对后保存。'
    $('preview').innerHTML=stats(p)+'<p>共 '+p.total+' 个教学班，'+p.missing+' 个时间待核实。'+
      (p.existing?'新增 '+p.added+'，移除 '+p.removed+'，保留已排 '+p.ids.length+'。':'将建立独立档案，其他批次不变。')+'</p>'+
      (p.changed.length?'<p>已排课程有调整 · '+e(p.changed.join('、'))+'</p>':'')+
      (p.dropped.length?'<div class="warning">以下课程将移出课表<br>'+p.dropped.map(e).join('<br>')+'</div>':'')+
      '<label>学期名称<input id="label" maxlength="60" value="'+e(p.label)+'"></label><button id="apply" class="primary">'+(p.existing?'确认替换本批次':'保存新批次')+'</button>'
    $('apply').onclick=async()=>{
      lock(true)
      try{load(await api.apply($('label').value));$('collect').close();toast('课程已保存在本机')}
      catch(err){$('progress').textContent=err.message}finally{lock(false)}
    }
  }catch(err){$('progress').textContent=err.message+'。原课表未更改。'}
  finally{lock(false)}
}
api.state().then(load).catch(err=>toast(err.message))
