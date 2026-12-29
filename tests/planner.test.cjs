const {test}=require('node:test')
const assert=require('node:assert/strict')
const {weeks,normalize,decode}=require('../src/normalize.cjs')
const {conflict,at,weeksText,reason}=require('../src/core.js')
const {Store}=require('../src/store.cjs')
const {resolveMenus}=require('../src/collect.cjs')
const {data,catalog}=require('./fixture.cjs')
const classes=data.map(decode)
test('1 至 19 周均能拦截仅发生在该周的重叠，同时列出多个冲突对象和具体时间',()=>{
  const base={day:4,start:9,end:10}
  const all={id:'A',name:'甲',slots:[{...base,weeks:Array.from({length:19},(_,i)=>i+1)}]}
  const store=new Store(':memory:')
  for(let w=1;w<=19;w++){
    const one={id:'B',name:'乙',slots:[{day:4,start:10,end:11,weeks:[w]}]}
    const another={id:'C',name:'丙',slots:[{day:4,start:11,end:12,weeks:[w]}]}
    const msg=reason(one,[all,another])
    assert.ok(msg.includes('甲 / 周四 10节 · '+w+'周 19:06–19:50'))
    assert.ok(msg.includes('丙 / 周四 11节 · '+w+'周 20:00–20:45'))
    store.save({batch:'test',courses:[all,one,another]},'逐周冲突')
    store.update('test',1,['A','C'])
    store.previewWeek('test',w)
    assert.deepEqual(store.get().ids,['A','C'])
    assert.throws(()=>store.update('test',1,['A','C','B']),/时间冲突/)
    assert.equal(store.get().week,w)
  }
  for(const bad of [0,20,1.5])assert.throws(()=>store.previewWeek('test',bad),/周次无效/)
  store.db.close()
})
test('按学校菜单原名匹配，优先基础课，不以其他分类补缺',()=>{
  const names=data.map(c=>c.group)
  assert.deepEqual(resolveMenus([...names,'通识教育非核心课']),names)
  assert.equal(resolveMenus([...names.filter((_,i)=>i!==2),'通识教育非核心课'])[2],'通识教育非核心课')
  assert.throws(()=>resolveMenus(names.slice(1)),/缺少分类/)
})
test('解析位串、分段周、单双周与第19周',()=>{
  assert.deepEqual(weeks('001011',''),[3,5,6])
  assert.deepEqual(weeks('','1-4周,8-12周(双),19周'),[1,2,3,4,8,10,12,19])
  assert.equal(weeksText([1,3,5]),'1–5周（单）')
  assert.deepEqual(weeks('','1-19周（单）'),[1,3,5,7,9,11,13,15,17,19])
})
test('部分交叠算冲突，相邻节、不同天、单双周互不冲突',()=>{
  const [a,b,c,d]=classes
  assert.equal(conflict(a,[b,d]),null)
  assert.equal(conflict({...a,id:'new',slots:[{...a.slots[0],start:3,end:4}]},[a]),null)
  assert.deepEqual(conflict(c,[a]),{day:1,start:2,end:2,weeks:[19],name:a.name})
  assert.equal(conflict(c,[b]),null)
})
test('坏数据不会只导入半个班，空时间不可排入',()=>{
  assert.ok(reason(classes.at(-1),[]))
  assert.ok(decode({...data[0],raw:'星期一 星期二'}).issue)
  assert.ok(decode({...data[0],times:[...data[0].times,{...data[0].times[0],start:2}]}).issue)
  for(const bad of [{day:0},{end:0},{bits:'0'.repeat(19)+'1'},{start:NaN}]){
    const row=structuredClone(data[2]);Object.assign(row.times[1],bad)
    assert.equal(decode(row).slots.length,0)
  }
})
test('跨分类相同教学班合并，同名不同班独立保存',()=>{
  const [a,b]=data
  const snap=normalize({rows:[a,{...a,group:b.group},{...b,name:a.name}]})
  assert.equal(snap.courses.length,2)
  assert.deepEqual(snap.courses[0].groups,[a.group,b.group])
  assert.throws(()=>normalize({rows:[a,{...a,name:'改名'}]}),/不一致/)
})
test('数据库层拒绝强行添加冲突、重复和时间未知的教学班，写入失败保持原计划',()=>{
  const store=new Store(':memory:')
  const [a,b,c,d,f]=classes
  store.save({courses:classes,batch:'t'},'测试')
  store.update('t',19,[a.id,b.id,d.id])
  for(const ids of [[a.id,c.id],[b.id,b.id],[f.id],['unknown']])assert.throws(()=>store.update('t',1,ids))
  assert.equal(store.get().week,19)
  assert.deepEqual(store.get().ids,[a.id,b.id,d.id])
  const next={batch:'t',courses:[a,{...b,slots:a.slots}]}
  const preview=store.preview(next)
  assert.deepEqual(preview.ids,[a.id])
  assert.match(preview.dropped[0],/时间冲突/)
  assert.match(preview.dropped[1],/已不在课程库/)
  assert.equal(store.get().ids.length,3)
  assert.deepEqual(store.save(next,'更新').ids,[a.id])
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM history').get().n,1)
  store.db.close()
})
test('独立展开模拟数据的原始周位串，对照全部课表格子及两两冲突',()=>{
  const raw={rows:catalog()}
  const {courses}=normalize(raw)
  const occupied=new Map()
  let sessions=0
  for(const row of raw.rows){
    const set=new Set()
    for(const t of row.times){
      sessions++
      const w=Array.from(t.bits).flatMap((v,i)=>v==='1'?[i+1]:[])
      assert.deepEqual(w,weeks('',t.text).sort((a,b)=>a-b))
      for(const week of w)for(let p=t.start;p<=t.end;p++)set.add([week,t.day,p].join('/'))
    }
    occupied.set(row.id,set)
  }
  const periods=Math.max(12,...raw.rows.flatMap(r=>r.times.map(t=>t.end)))
  let pairs=0,hits=0,cells=0
  for(const [i,c] of courses.entries()){
    const slots=occupied.get(c.id)
    for(let w=1;w<=19;w++)for(let d=1;d<=7;d++)for(let p=1;p<=periods;p++){
      cells++
      assert.equal(!!at(c,w,d,p),slots.has([w,d,p].join('/')))
    }
    for(const b of courses.slice(0,i)){
      const expected=[...slots].some(t=>occupied.get(b.id).has(t))
      assert.equal(!!conflict(c,[b]),expected)
      assert.equal(!!conflict(b,[c]),expected)
      pairs++
      if(expected)hits++
    }
  }
  const summary={classes:courses.length,sessions,unscheduled:courses.filter(c=>c.issue).length,periods,cells,pairs,hits}
  console.log(summary)
  assert.equal(cells,48*19*7*12)
  assert.equal(pairs,48*47/2)
  assert.ok(hits>0 && hits<pairs)
})

test('仅保留学校链接中的批次参数，拒绝其他来源',()=>{
  const {cleanURL,origin}=require('../src/school.cjs')
  assert.equal(cleanURL(origin+'/test?batchId=demo&extra=sample#anchor'),origin+'/test?batchId=demo')
  const withUser=new URL(origin)
  withUser.username='demo'
  for(const url of ['http://icourses.jlu.edu.cn','https://example.org',withUser.href]){
    assert.throws(()=>cleanURL(url))
  }
})
