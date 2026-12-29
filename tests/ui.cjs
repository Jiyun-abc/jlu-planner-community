const assert=require('node:assert/strict')
const {boot,folder,cleanup}=require('./run.cjs')
const {fixture,data,catalog}=require('./fixture.cjs')
const dir=folder()
let app,p
const ok=console.log
async function start(){
  ;[app,p]=await boot(dir)
  p.on('pageerror',err=>console.error(err))
}
async function selectWeek(w){
  await p.click('[data-week="'+w+'"]')
  await p.waitForSelector('[data-week="'+w+'"].active')
}
const cell=(d,n)=>p.locator('[data-d="'+d+'"][data-p="'+n+'"]')
const card=name=>p.locator('article').filter({hasText:name}).first()
async function pick(name){
  await card(name).locator('.add').click()
  await card(name).locator('.remove').waitFor()
}
async function school(rows,batch){
  await app.evaluate(({session},body)=>{
    const ses=session.fromPartition('school')
    if(ses.protocol.isProtocolHandled('https'))ses.protocol.unhandle('https')
    ses.protocol.handle('https',()=>new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}}))
  },fixture(rows))
  await p.click('#sync')
  await p.fill('#address','https://icourses.jlu.edu.cn/test?batchId='+batch)
  await p.click('#open')
  await p.waitForTimeout(450)
  await p.click('#start')
  try{await p.waitForSelector('#apply',{timeout:17000})}catch(err){console.log(await p.innerText('#progress'));throw err}
}
async function accept(){
  await p.click('#apply')
  await p.locator('#collect').waitFor({state:'hidden'})
}
async function run(){
  await start()
  await p.click('#sync');await p.click('#start')
  await p.waitForFunction(()=>document.querySelector('#progress').innerText.includes('原课表未更改'))
  await p.click('#close')
  ok('未登录不覆盖')
  await school(data,'test-a')
  await accept()
  assert.equal(await p.locator('article').count(),5)
  await cell(1,2).click()
  assert.deepEqual(await p.locator('h3').allTextContents(),['样例0'])
  await pick('样例0')
  await cell(4,1).click()
  assert.equal(await card('样例2').locator('button').isDisabled(),true)
  assert.match(await card('样例2').innerText(),/时间冲突.*19周/)
  await p.check('#free')
  assert.equal(await p.locator('article').count(),0)
  ok('第1周空格添加候选时拦截第19周其他时段冲突，隐藏冲突筛选有效')
  await selectWeek(2)
  await cell(1,1).click();await pick('样例1')
  for(let w=1;w<=19;w++){
    await selectWeek(w)
    assert.deepEqual(await p.locator('.block strong').allTextContents(),['样例'+(w%2?0:1)])
  }
  ok('第1至19周逐周验证单双周同一节次交替显示')
  await app.close();await start()
  assert.equal(await p.inputValue('#current'),'19')
  assert.equal(await p.locator('.block strong').innerText(),'样例0')
  await p.click('#mine')
  assert.equal(await p.locator('article').count(),2)
  await card('样例1').locator('.remove').click()
  await p.waitForFunction(()=>document.querySelectorAll('article').length===1)
  await selectWeek(2)
  assert.equal(await p.locator('.block').count(),0)
  ok('重启恢复周次和已排课程，移出后不再显示')
  const next=structuredClone(data)
  next[0].times[0].room='调整后'
  await school(next,'test-a')
  assert.match(await p.innerText('#preview'),/保留已排 1/)
  assert.match(await p.innerText('#preview'),/样例0/)
  await accept()
  await selectWeek(1)
  assert.match(await p.locator('.block').innerText(),/调整后/)
  ok('同批次更新先预览，保留匹配选择并刷新时间地点')
  const rows=catalog()
  await school(rows,'test-b')
  const counts=await p.locator('#preview tbody tr').evaluateAll(trs=>trs.map(tr=>[...tr.cells].map(c=>c.textContent)))
  assert.deepEqual(counts,[...new Set(rows.map(r=>r.group))].map(group=>{
    const n=rows.filter(r=>r.group===group).length
    return [group,String(Math.ceil(n/10)),String(n),String(n)]
  }))
  await accept()
  assert.equal(await p.locator('article').count(),rows.length)
  assert.equal(await p.locator('.block').count(),0)
  assert.equal(await p.locator('#plans option').count(),2)
  await p.selectOption('#plans','test-a');await p.locator('.block').waitFor()
  await p.selectOption('#plans','test-b')
  await p.waitForFunction(()=>!document.querySelector('.block'))
  ok('新批次独立建档，切回旧档案后课表仍在')
  for(const group of new Set(rows.map(r=>r.group))){
    await p.selectOption('#category',{label:group})
    assert.equal(await p.locator('article').count(),rows.filter(r=>r.group===group).length)
  }
  await p.click('#all')
  assert.equal(await p.locator('article button:disabled').count(),rows.filter(r=>!r.times.length).length)
  ok('合成数据多页采集，五类筛选数量逐项匹配，缺少时间的课程禁选')
  await cell(5,6).click()
  await pick('分段课甲')
  await selectWeek(10)
  assert.equal(await p.locator('.block').count(),2)
  await selectWeek(9)
  assert.equal(await p.locator('.block').count(),1)
  await selectWeek(3)
  await cell(3,6).click()
  await pick('实验课乙')
  assert.equal(await card('实验课丙').locator('button').isDisabled(),true)
  assert.match(await card('实验课丙').innerText(),/时间冲突/)
  assert.equal(await p.locator('.block strong').filter({hasText:'实验课丙'}).count(),0)
  ok('第9周与第10周时段切换，冲突班禁选且未显示在课表中')
}
run().catch(err=>{
  console.error(err)
  process.exitCode=1
}).finally(async()=>{
  try{if(app)await app.close()}finally{cleanup(dir)}
})
