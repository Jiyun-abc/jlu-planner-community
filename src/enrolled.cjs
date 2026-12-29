const {randomUUID}=require('node:crypto')
const {key,sameCode,reason}=require('./core.js')
const {decode}=require('./normalize.cjs')

const section=c=>key(c.section).replace(/^0+(?=\d)/,'')
const signature=c=>c.slots.flatMap(s=>s.weeks.map(w=>[w,s.day,s.start,s.end].join('/'))).sort().join(',')
const sameName=(a,b)=>key(a.name)===key(b.name)
const compatible=(a,b)=>(!key(a.code)||!key(b.code)||sameCode(a,b))&&
  (!section(a)||!section(b)||section(a)===section(b))

// A course number identifies a subject, not necessarily its section.
function matchClass(c,pool){
  const direct=pool.find(x=>x.id===c.id || (c.schoolId&&x.schoolId===c.schoolId))
  if(direct){
    if(!compatible(c,direct)||!sameName(c,direct))throw Error('教学班标识与课程信息不一致，请核对')
    return direct
  }
  let matches=pool.filter(x=>sameCode(x,c)&&section(c)&&section(c)===section(x))
  if(matches.length===1&&!sameName(c,matches[0]))throw Error('课程号和班号相同，名称不同，请核对')
  if(!matches.length&&c.slots.length)matches=pool.filter(x=>compatible(c,x)&&sameName(c,x)&&signature(c)===signature(x))
  if(matches.length>1)throw Error('匹配到多个教学班，请核对课程号和班号')
  return matches[0]
}

function manual(input){
  const field=(value,n=100)=>String(value??'').trim().slice(0,n)
  const name=field(input.name),credit=field(input.credit)
  if(!key(name))throw Error('请填写课程名称')
  if(credit&&(!/^\d+(\.\d{1,2})?$/.test(credit)||+credit>100))throw Error('学分应为 0 至 100 的数字')
  const times=input.times.map(t=>{
    const text=field(t.text,200)
    if(!text||/周\s*\d/.test(text)||!Number.isInteger(t.start)||!Number.isInteger(t.end)||t.end>12)
      throw Error('请填写有效的周次和第 1 至 12 节')
    return {day:t.day,start:t.start,end:t.end,text,bits:'',room:field(t.room)}
  })
  const c=decode({name,code:field(input.code),section:field(input.section),credit,
    teacher:field(input.teacher),campus:'',times,group:'已选课程',id:'local:'+randomUUID()})
  if(c.issue||!c.slots.length)throw Error(c.issue||'请填写上课时间')
  return c
}

function view(raw){
  const {confirmed=[],...plan}=raw
  const fixed=new Map(confirmed.map(c=>[c.id,c]))
  const courses=plan.courses.map(c=>fixed.get(c.id)||c)
  for(const c of confirmed)if(!plan.courses.some(x=>x.id===c.id))courses.push(c)
  return {...plan,courses}
}

function attach(c,base){
  const result={...c,id:base?.id||c.id,groups:base?.groups?.length?[...base.groups]:['已选课程']}
  for(const field of ['code','section','credit','teacher','campus']){
    if(!String(result[field]??'').trim())result[field]=base?.[field]??''
  }
  return result
}
function rebase(raw,courses){
  const fixed=[]
  for(const c of raw?.confirmed||[]){
    const base=matchClass(c,courses)
    if(fixed.some(x=>x.id===(base?.id||c.id)))throw Error('多个已选班匹配到相同记录，请先核对原课表')
    const next=attach(c,base)
    if(base&&signature(base)!==signature(c))next.catalogReview='候选时间有变化，已保留已选时间，请核对'
    else delete next.catalogReview
    fixed.push(next)
  }
  return fixed
}

function put(raw,course,source,editId){
  const plan=view(raw)
  const old=editId&&plan.courses.find(c=>c.id===editId)
  if(editId&&old?.source!=='manual')throw Error('只能编辑手动补录的课程')
  if(course.issue||!course.slots.length)throw Error(course.issue||'缺少上课时间')
  const pool=old?plan.courses.filter(c=>c.id!==old.id):plan.courses
  const matched=matchClass(course,pool)
  const same=matched||old
  if(matched?.source&&source!=='school')throw Error('已添加该教学班，请勿重复添加')
  if(old&&matched&&plan.ids.includes(matched.id))throw Error('该教学班已在课表中')
  if(source==='manual'&&matched&&!old&&!matched.issue&&signature(matched)!==signature(course))
    throw Error('课程库已有此班但时间不同，请核对并从课程库确认')
  const chosen=plan.courses.filter(c=>plan.ids.includes(c.id)&&c.id!==same?.id&&c.id!==editId)
  if(chosen.some(c=>sameName(c,course)&&compatible(c,course)&&(!key(c.code)||!key(course.code))))
    throw Error('已有同名课程，请核对课程号、班号或编辑原时段')
  const base=matchClass(course,raw.courses)
  const c=attach({...course,source},base||(old?null:same))
  if(source==='school')c.schoolId=course.id
  if(!base){
    c.id=same?.id||course.id
    c.groups=['已选课程']
  }
  if(base&&signature(base)!==signature(c))c.catalogReview='与候选时间不一致，按已选时间排课'
  if(old&&!base&&raw.courses.some(x=>x.id===old.id))c.id=course.id
  const why=reason(c,chosen)
  if(why)throw Error(why)
  const fixed=raw.confirmed||[]
  const previous=same?.source&&same
  const unchanged=previous&&['id','name','code','section','credit','teacher','campus','source','schoolId','category','slots','review','catalogReview']
    .every(k=>JSON.stringify(previous[k])===JSON.stringify(c[k]))
  if(unchanged)return '已添加，无变化'
  if(same&&same.id!==c.id&&raw.favorites?.includes(same.id)){
    raw.favorites=[...new Set(raw.favorites.map(id=>id===same.id?c.id:id))]
  }
  raw.confirmed=[...fixed.filter(x=>x.id!==same?.id&&x.id!==editId),c]
  const had=plan.ids.includes(same?.id)
  raw.ids=[...plan.ids.filter(id=>id!==same?.id&&id!==editId),c.id]
  return previous?'更新已选':had?'已排转为已选':base?'合并课程库':'新增已选'
}

function syncSchool(raw,courses){
  const items=[],seen=new Set()
  for(const c of courses){
    const item={name:c.name,code:c.code,section:c.section,slots:c.slots,teacher:c.teacher,category:c.category}
    try{
      const prior=matchClass(c,view(raw).courses.filter(x=>raw.ids.includes(x.id)))
      const token=prior?.id||c.id
      if(seen.has(token))throw Error('已读取该教学班，跳过重复项')
      seen.add(token)
      item.action=put(raw,c,'school')
      const saved=raw.confirmed.find(x=>x.schoolId===c.id)
      seen.add(saved.id)
      if(prior&&signature(prior)!==signature(c))item.previous=prior.slots
    }catch(e){
      item.action='跳过'
      item.error=e.message
    }
    items.push(item)
  }
  for(const c of raw.confirmed||[]){
    if(c.source!=='school')continue
    const failed=items.find(i=>i.error&&sameCode(i,c)&&section(i)===section(c))
    if(!seen.has(c.id)||failed){
      const msg=failed?'本次更新未通过，保留原时段':'本次官网未返回，保留原时段'
      if(c.review!==msg)items.push({name:c.name,slots:c.slots,action:'待核对',notice:msg})
      c.review=msg
    }
  }
  return items
}
module.exports={view,manual,put,syncSchool,rebase,matchClass}
