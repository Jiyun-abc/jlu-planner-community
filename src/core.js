'use strict'
const Planner = (() => {
  const days=['','周一','周二','周三','周四','周五','周六','周日']
  const weekCount=19
  const periods=[
    ['08:00','08:45'],['08:55','09:40'],['10:00','10:45'],['10:55','11:40'],
    ['13:30','14:15'],['14:25','15:10'],['15:30','16:15'],['16:25','17:10'],
    ['18:20','19:05'],['19:06','19:50'],['20:00','20:45'],['20:46','21:30']
  ]
  function clockRange(start,end=start){
    return periods[start-1]&&periods[end-1]?periods[start-1][0]+'–'+periods[end-1][1]:''
  }
  const unique = list => [...new Set(list)].sort((a,b)=>a-b)
  function ranges(list){
    const sorted=unique(list), out=[]
    for(let i=0;i<sorted.length;i++){
      const first=sorted[i]
      while(sorted[i+1]===sorted[i]+1)i++
      out.push(first===sorted[i]?first:first+'–'+sorted[i])
    }
    return out.join('、')
  }
  function weeksText(weeks){
    if(weeks.length>=3&&weeks.every((w,i)=>!i||w===weeks[i-1]+2))
      return weeks[0]+'–'+weeks.at(-1)+'周'+(weeks[0]%2?'（单）':'（双）')
    return ranges(weeks)+'周'
  }
  const timing=s=>days[s.day]+' '+s.start+(s.end===s.start?'':'–'+s.end)+'节 · '+weeksText(s.weeks)
  function at(c,week,day,period){
    return c.slots.find(s=>s.day===day && period>=s.start && period<=s.end && s.weeks.includes(week))
  }
  function* overlaps(c,selected){
    for(const other of selected){
      if(c.id===other.id)continue
      for(const a of c.slots)for(const b of other.slots){
        if(a.day!==b.day||a.start>b.end||b.start>a.end)continue
        const weeks=a.weeks.filter(w=>b.weeks.includes(w))
        if(weeks.length)yield {name:other.name,day:a.day,start:Math.max(a.start,b.start),end:Math.min(a.end,b.end),weeks}
      }
    }
  }
  function conflict(c,selected){
    return overlaps(c,selected).next().value||null
  }
  const key=value=>String(value??'').normalize('NFKC').replace(/\s+/g,'').toLowerCase()
  const sameCode=(a,b)=>!!key(a.code)&&key(a.code)===key(b.code)
  function reason(c,selected){
    if(!c.slots.length||c.issue)return c.issue||'时间待核实'
    const hits=new Map()
    for(const hit of overlaps(c,selected)){
      const key=JSON.stringify([hit.name,hit.day,hit.start,hit.end])
      const prev=hits.get(key)
      if(prev)prev.weeks=unique([...prev.weeks,...hit.weeks])
      else hits.set(key,hit)
    }
    const duplicate=selected.find(x=>x.id!==c.id&&(sameCode(x,c)||
      (x.source||c.source)&&(!key(x.code)||!key(c.code))&&key(x.name)&&key(x.name)===key(c.name)))
    const message=duplicate?'该课程已在课表中 · '+duplicate.name+'，请先移出原教学班':''
    const conflicts=[...hits.values()].map(hit=>'时间冲突 · '+hit.name+' / '+timing(hit)+' '+clockRange(hit.start,hit.end)).join('\n')
    return [conflicts,message].filter(Boolean).join('\n')
  }
  function reconcile(old,courses,fixed=[]){
    const kept=[...fixed], dropped=[],changed=[]
    for(const id of old?.ids||[]){
      if(old.courses.some(c=>c.id===id&&c.source)||fixed.some(c=>c.id===id))continue
      const prev=old.courses.find(c=>c.id===id)
      const c=courses.find(c=>c.id===id)
      const why=!c?'已不在课程库':c.name!==prev.name||c.code!==prev.code?'课程标识变化':reason(c,kept)
      if(why)dropped.push(prev.name+' · '+why)
      else {
        kept.push(c)
        if(JSON.stringify(prev.slots)!==JSON.stringify(c.slots)||c.teacher!==prev.teacher)changed.push(c.name)
      }
    }
    return {ids:kept.map(c=>c.id),changed,dropped}
  }
  return {key,sameCode,days,weekCount,periods,clockRange,ranges,weeksText,timing,at,conflict,reason,reconcile}
})()
if(typeof module!=='undefined')module.exports=Planner
