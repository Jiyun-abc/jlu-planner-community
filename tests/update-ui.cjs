const assert=require('node:assert/strict')
const {boot,folder,cleanup}=require('./run.cjs')
const {latest,releases}=require('../src/updates.cjs')
const {version}=require('../package.json')
const dir=folder()
let app,p
const issues=[]
async function start(){
  ;[app,p]=await boot(dir)
  p.on('pageerror',e=>issues.push(e.message))
  await app.evaluate((_,config)=>{
    global.updateCalls=0
    global.fetch=async url=>{
      if(url!==config.latest)throw Error('Unexpected download')
      global.updateCalls++
      const file='jlu-planner-community-9.10.0-win-x64.zip'
      return Response.json({tag_name:'v9.10.0',draft:false,prerelease:false,body:'示例更新内容 <b>文本</b>',
        assets:[file,file+'.sha256'].map(name=>({name,size:106,state:'uploaded',
          browser_download_url:config.releases+'/download/v9.10.0/'+name}))})
    }
  },{latest,releases})
}
async function run(){
  await start()
  await p.waitForSelector('#upgrade[open]',{timeout:6000})
  assert.equal(await p.textContent('#upgradeNow'),'更新到 v9.10.0')
  assert.equal(await p.textContent('#later'),'暂不更新')
  assert.equal(await p.isChecked('#mutePrompt'),false)
  assert.equal(await p.locator('#releaseNotes b').count(),0)
  await p.click('#later')
  assert.equal(await app.evaluate(()=>global.updateCalls),1)
  await app.close()
  await start()
  await p.waitForSelector('#upgrade[open]',{timeout:6000})
  await p.click('#mutePrompt')
  await p.waitForSelector('#mutePrompt:checked')
  await p.click('#later')
  await app.close()
  await start()
  await p.waitForFunction(()=>document.getElementById('checkResult').textContent.includes('9.10.0'))
  assert.equal(await p.isVisible('#upgrade'),false)
  await p.click('#versions')
  assert.equal(await p.isChecked('#muteSetting'),true)
  assert.equal(await p.textContent('#currentVersion'),'当前版本 v'+version)
  const headings=await p.locator('#historyEntries h3').allTextContents()
  for(const v of [version,'1.3.0','1.2.0','1.1.0','1.0.0'])assert.ok(headings.some(s=>s.includes(v)))
  await p.click('#checkNow')
  await p.waitForSelector('#upgrade[open]')
  await p.click('#later')
  await p.click('#muteSetting')
  await p.waitForSelector('#muteSetting:not(:checked)')
  await app.evaluate(()=>{global.fetch=async()=>{throw Error('fetch failed')}})
  await p.click('#checkNow')
  await p.waitForSelector('#checkResult.error')
  assert.equal(await p.isVisible('#upgrade'),false)
  await p.click('#historyClose')
  await p.click('[data-week="16"]')
  assert.equal(await p.inputValue('#current'),'16')
  await app.close()
  await start()
  await p.waitForSelector('#upgrade[open]',{timeout:6000})
  assert.equal(await p.isChecked('#mutePrompt'),false)
  assert.deepEqual(issues,[])
  console.log('自动检查、暂不更新、永久静音与恢复、手动检查、离线日志及失败后切周通过')
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(async()=>{
  try{if(app)await app.close()}finally{cleanup(dir)}
})
