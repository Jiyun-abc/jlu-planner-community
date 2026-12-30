const {randomUUID}=require('node:crypto')
const {weekCount,periods,key}=require('./core.js')
const {decode}=require('./normalize.cjs')
const {view}=require('./enrolled.cjs')

const maxBytes=8*1024*1024
function check(ok,why='课表文件内容无效'){
  if(!ok)throw Error(why)
}
function text(s,n=200){
  check(typeof s==='string'&&s.length<=n&&!/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(s),'课表文本字段无效或过长')
  return s.trim()
}
function nameOf(value){
  check(typeof value==='string'&&value.trim().length<=60&&!/[\r\n\t]/.test(value),'课表名称最多 60 个字符，请使用单行文字')
  return text(value.trim(),60)
}
function describe(row){
  const {batch,term='',label,imported=false,offline=false,named=false}=row
  const prefix=offline?'本地课表':term||(imported?'导入课表':'新学期')
  const code=prefix+' · '+batch.replace(/^(local|import):/,'').slice(0,6)
  // Earlier builds used the generated semester/code string as the editable label.
  const name=!named&&[term,code,'本地课表'].includes(label)?'':label||''
  return {batch,code,name,imported:!!imported}
}
function array(v,max){
  check(Array.isArray(v)&&v.length<=max,'课表列表缺失或数量超限')
  return v
}
function unique(values){
  check(new Set(values).size===values.length,'课表中存在重复记录')
  return values
}
function number(v,min,max){
  check(Number.isInteger(v)&&v>=min&&v<=max,'周次、星期或节次超出范围')
  return v
}
const fields=['name','code','section','teacher','campus','category','issue','review','catalogReview']
// File-local references preserve links between catalog and confirmed classes.
// Neither the school identifiers nor the raw database snapshot are exported.
function encode(raw){
  check(raw,'请先选择课表')
  const refs=new Map()
  function ref(id){
    if(!refs.has(id))refs.set(id,'c'+(refs.size+1))
    return refs.get(id)
  }
  function course(c,fixed){
    const record={id:ref(c.id),credit:String(c.credit??''),groups:c.groups,
      slots:c.slots.map(({day,start,end,weeks,room})=>({day,start,end,weeks,room:room||''}))}
    for(const k of fields)record[k]=c[k]??''
    if(fixed)record.source=c.source
    return record
  }
  const data={format:'jike-plan',version:1,name:describe(raw).name,term:raw.term||'',week:raw.week,
    groups:(raw.stats||[]).map(s=>s.group),
    courses:raw.courses.map(c=>course(c,false)),confirmed:(raw.confirmed||[]).map(c=>course(c,true)),
    ids:raw.ids.map(ref),favorites:(raw.favorites||[]).map(ref)}
  const content=JSON.stringify(data)
  check(!/https?:\/\/icourses\.jlu\.edu\.cn\b/i.test(content)&&
    !(raw.batch.length>=16&&content.includes(raw.batch)),'课表文字包含选课链接或批次号，请先移除')
  return content
}
function parse(content){
  check(Buffer.byteLength(content)<=maxBytes,'课表文件超过 8 MB')
  let data
  try{data=JSON.parse(content.replace(/^\uFEFF/,''))}catch{throw Error('无法解析课表，请选择吉课导出的 .jike 文件')}
  check(data?.format==='jike-plan','此文件不是吉课课表')
  check(data.version===1,'不支持此课表文件版本，请检查吉课更新')
  const groups=unique(array(data.groups,64).map(g=>text(g,100)))
  const ref=id=>{
    check(typeof id==='string'&&/^c[1-9]\d{0,5}$/.test(id),'无效的课程编号')
    return id
  }
  function course(c,fixed){
    check(c&&typeof c==='object')
    const item={id:ref(c.id),credit:text(c.credit,30)}
    check(!item.credit||Number.isFinite(+item.credit)&&+item.credit>=0&&+item.credit<=100,'学分无效')
    for(const k of fields)item[k]=text(c[k],500)
    check(key(item.name),'课程名称不能为空')
    item.groups=unique(array(c.groups,64).map(g=>text(g,100)))
    check(item.groups.length&&item.groups.every(Boolean),'缺少课程类别')
    for(const g of item.groups)if(g!=='已选课程'&&!groups.includes(g))groups.push(g)
    check(groups.length<=64,'课程类别过多')
    const times=array(c.slots,100).map(s=>{
      check(s&&typeof s==='object')
      const weeks=unique(array(s.weeks,weekCount).map(w=>number(w,1,weekCount)))
      check(weeks.length,'请指定上课周次')
      return {day:number(s.day,1,7),start:number(s.start,1,periods.length),end:number(s.end,1,periods.length),
        text:weeks.join(','),room:text(s.room,500)}
    })
    if(item.issue){
      check(!times.length&&!fixed,'待核实的班不能作为已选课程')
      item.slots=[]
    }else{
      const result=decode({times})
      check(!result.issue,result.issue)
      const count=result.slots.reduce((n,s)=>n+s.weeks.length,0)
      check(count===c.slots.reduce((n,s)=>n+s.weeks.length,0),'教学班时段重复')
      item.slots=result.slots
    }
    if(fixed){
      check(['school','manual','catalog'].includes(c.source),'已选课程来源无效')
      item.source=c.source
    }
    return item
  }
  const courses=array(data.courses,5000).map(c=>course(c,false))
  const confirmed=array(data.confirmed,200).map(c=>course(c,true))
  const pool=new Map(courses.map(c=>[c.id,c]))
  check(pool.size===courses.length,'课程库编号重复')
  unique(confirmed.map(c=>c.id))
  for(const c of confirmed){
    const base=pool.get(c.id)
    if(base)check(key(base.name)===key(c.name)&&(!base.code||!c.code||key(base.code)===key(c.code)),'已选课程与课程库不匹配')
    pool.set(c.id,c)
  }
  const ids=unique(array(data.ids,200).map(ref))
  const favorites=unique(array(data.favorites,5200).map(ref))
  check([...ids,...favorites].every(id=>pool.has(id)),'课程引用缺失')
  const stats=groups.map(group=>({group}))
  return {batch:'import:'+randomUUID(),imported:true,named:true,label:nameOf(data.name),
    term:text(data.term),week:number(data.week,1,weekCount),address:'',stats,courses,confirmed,ids,favorites}
}
function summary(raw){
  const plan=view(raw)
  return {...describe(raw),week:raw.week,count:plan.courses.length,selected:raw.ids.length,
    confirmed:raw.confirmed.length,favorites:raw.favorites.length,
    names:raw.ids.map(id=>plan.courses.find(c=>c.id===id).name)}
}
module.exports={maxBytes,describe,nameOf,encode,parse,summary}
