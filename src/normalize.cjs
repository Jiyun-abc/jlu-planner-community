function weeks(bits,text){
  if(/^[01]+$/.test(bits))return [...bits].flatMap((b,i)=>b==='1'?[i+1]:[])
  const result=new Set()
  for(const part of text.replace(/[第周\s（）()\[\]]/g,'').split(/[、,，]/)){
    const match=/^(\d+)(?:[-~至–](\d+))?([单双]?)$/.exec(part)
    if(!match)return []
    const [,a,b=a,parity]=match
    if(+b>19||+a<1||+a>+b)return []
    for(let i=+a;i<=+b;i++)if(!parity||parity===(i%2?'单':'双'))result.add(i)
  }
  return [...result]
}
function decode(row){
  const {times,group,...info}=row
  const byTime=new Map()
  let issue=times.length?'':'缺少上课时间'
  for(const t of times){
    const {day,start,end,room}=t
    const ws=weeks(t.bits,t.text)
    if(!ws.length||ws.some(w=>w>19)||![day,start,end].every(Number.isInteger)||day<1||day>7||start<1||end<start||end>30){
      issue='周次或节次超出范围，待核实'
      break
    }
    const key=JSON.stringify([day,start,end,room])
    if(!byTime.has(key))byTime.set(key,{day,start,end,room,weeks:[]})
    const slot=byTime.get(key)
    slot.weeks=[...new Set([...slot.weeks,...ws])].sort((a,b)=>a-b)
  }
  const slots=[...byTime.values()].sort((a,b)=>a.day-b.day||a.start-b.start||a.end-b.end||a.weeks[0]-b.weeks[0])
  // A partly parsed or ambiguous class cannot safely occupy the grid.
  const stated=info.raw?.match(/星期[一二三四五六日天]/g)?.length
  if(stated&&stated>times.length)issue='上课时段不完整，待核实'
  if(slots.some((a,i)=>slots.slice(i+1).some(b=>a.day===b.day&&a.end>=b.start&&a.weeks.some(w=>b.weeks.includes(w)))))issue='班内时段重叠，待核实'
  return {...info,groups:[group],slots:issue?[]:slots,issue}
}
function normalize(snapshot){
  const {rows,...meta}=snapshot
  const courses=new Map(),bySection=new Map()
  for(const row of rows){
    const next=decode(row)
    const section=next.code&&next.section&&JSON.stringify([next.code,next.section,next.name])
    const prev=courses.get(row.id)||(section&&bySection.get(section))
    if(!prev){
      courses.set(row.id,next)
      if(section)bySection.set(section,next)
    }
    else {
      if(prev.name!==next.name||prev.code!==next.code||JSON.stringify(prev.slots)!==JSON.stringify(next.slots))throw Error('同一教学班在多个分类的记录不一致：'+next.name)
      if(!prev.groups.includes(row.group))prev.groups.push(row.group)
    }
  }
  const terms=[...new Set(rows.map(r=>r.term).filter(Boolean))]
  if(terms.length>1)throw Error('读取到不同学期的数据，已停止更新')
  return {...meta,term:terms[0]||'',courses:[...courses.values()]}
}
module.exports={normalize,weeks,decode}
