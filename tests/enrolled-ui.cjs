const {boot,folder,cleanup}=require('./run.cjs')
const {fixture,data}=require('./fixture.cjs')
const assert=require('node:assert/strict')
const dir=folder()
let app,p
const click=s=>p.click(s)
const errors=[]
async function start(){
  ;[app,p]=await boot(dir)
  p.on('pageerror',err=>errors.push(err.message))
}
async function intercept(body){
  await app.evaluate(({session},html)=>{
    const ses=session.fromPartition('school')
    if(ses.protocol.isProtocolHandled('https'))ses.protocol.unhandle('https')
    ses.protocol.handle('https',()=>new Response(html,{headers:{'content-type':'text/html; charset=utf-8'}}))
  },body)
}
function schoolTable(){
  const records=[
    {KCH:data[0].code,KCM:data[0].name,JXBID:data[0].id,KXH:'01',XF:2,YPSJDD:'1-19周(单) 星期一 第1节-第2节'},
    {KCH:'SAMPLE',KCM:'示例体育',JXBID:'demo-sport',KXH:'01',XF:1,YPSJDD:'1-16周 星期六 第1节-第2节 示例场地'},
    {KCH:'LATE',KCM:'示例冲突',JXBID:'late',KXH:'03',XF:1,YPSJDD:'19周 星期一 第2节-第3节'},
    {KCH:'BAD',KCM:'时间待定',JXBID:'bad',KXH:'03',XF:1,YPSJDD:'待安排'}
  ]
  return '<!doctype html><meta charset="utf-8"><button class="el-menu-item" onclick="this.classList.add(\'is-active\')">已选课程</button>'+
    '<div class="el-table"><table><thead><tr><th>课程号/课程名</th><th>时间地点</th><th>是否冲突</th></tr></thead></table>'+
    '<div class="el-table__body-wrapper"><table><tbody>'+records.map(r=>'<tr class="el-table__row"><td>'+r.KCH+'</td></tr>').join('')+
    '</tbody></table></div></div><script>document.querySelector(".el-table").__vue__={data:'+JSON.stringify(records)+'}</script>'
}
async function sync(){
  await click('#sync')
  await p.fill('#address','https://icourses.jlu.edu.cn/test?batchId=demo')
  await click('#open')
  await p.waitForTimeout(350)
  await click('#start')
  await p.waitForSelector('#apply',{timeout:12000})
  await click('#apply')
  await p.waitForSelector('#collect',{state:'hidden'})
}
async function preview(){
  await click('#enroll')
  await click('#launchSchool')
  await p.waitForTimeout(350)
  await click('#readSchool')
  await p.waitForSelector('#acceptSelected')
}
async function manual(name){
  await click('#enroll')
  await click('[data-mode=manual]')
  await p.fill('#courseName',name)
  await p.selectOption('.timeRow .day','6')
  await p.fill('.timeRow .weeks','1-16')
}
async function run(){
  await start()
  await intercept(fixture(data))
  await sync()
  await click('[data-id=demo0]')
  await p.waitForSelector('.remove[data-id=demo0]')
  await intercept(schoolTable())
  await preview()
  assert.match(await p.innerText('#schoolPreview'),/已排转为已选/)
  assert.match(await p.innerText('#schoolPreview'),/时间冲突.*19周/)
  assert.match(await p.innerText('#schoolPreview'),/无法识别/)
  await click('#dismiss')
  assert.equal(await p.locator('.block').count(),1)
  await preview()
  await click('#acceptSelected')
  await p.waitForSelector('#enrollment',{state:'hidden'})
  assert.equal(await p.locator('.fixed .block').count(),2)
  assert.match(await p.innerText('#summary'),/已排 2 个班.*合计 3 学分/)
  await click('#all')
  await p.selectOption('#category','已选课程')
  assert.equal(await p.locator('article').count(),2)
  await p.selectOption('#category',data[0].group)
  assert.equal(await p.locator('article').count(),1)
  await preview()
  assert.ok(await p.isDisabled('#acceptSelected'))
  await click('#dismiss')
  await click('[data-week="16"]')
  await p.waitForSelector('[data-d="6"][data-p="1"].fixed')
  await click('[data-week="17"]')
  assert.equal(await p.locator('[data-d="6"][data-p="1"].fixed').count(),0)
  await click('[data-week="1"]')
  console.log('官网预览、取消、冲突与无效时间跳过、重复读取、类别和跨周显示通过')
  await manual('手动演示')
  await click('#saveClass')
  await p.waitForSelector('#enrollMessage.error')
  assert.match(await p.innerText('#enrollMessage'),/时间冲突/)
  await p.fill('.timeRow .weeks','17-19')
  await click('#moreTime')
  await p.locator('.timeRow .day').last().selectOption('7')
  await p.locator('.timeRow .weeks').last().fill('1-8双')
  await click('#saveClass')
  await p.waitForSelector('[data-edit]')
  await click('[data-edit]')
  assert.equal(await p.locator('.timeRow').count(),2)
  await p.fill('#instructor','示例教师')
  await click('#saveClass')
  await p.waitForSelector('#enrollment',{state:'hidden'})
  assert.match(await p.innerText('#cards'),/示例教师/)
  await click('#enroll')
  await click('[data-mode=catalog]')
  assert.ok(await p.isDisabled('[data-confirm=demo0]'))
  await click('[data-confirm=demo1]')
  await p.waitForSelector('#enrollment',{state:'hidden'})
  await intercept(fixture(data))
  await sync()
  await app.close()
  await start()
  await click('#mine')
  assert.equal(await p.locator('article').count(),4)
  await click('[data-week="19"]')
  assert.match(await p.innerText('[data-d="6"][data-p="1"]'),/手动演示/)
  await click('.remove[data-id=demo0]')
  await click('#keepFixed')
  await click('.remove[data-id=demo0]')
  await click('#dropFixed')
  await p.waitForSelector('#removeFixed',{state:'hidden'})
  assert.equal(await p.locator('article').count(),3)
  await click('#all')
  assert.ok(await p.isEnabled('.add[data-id=demo0]'))
  assert.deepEqual(errors,[])
  console.log('手动冲突、多时段、编辑、课程库标记、重新采集、重启恢复、移出还原通过')
}
run().catch(async err=>{
  console.error(err,errors)
  if(p&&!p.isClosed())console.log(await p.innerText('#enrollMessage'))
  process.exitCode=1
}).finally(async()=>{
  if(app)await app.close()
  cleanup(dir)
})
