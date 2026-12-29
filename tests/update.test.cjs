const test=require('node:test')
const assert=require('node:assert/strict')
const {compare,parseRelease,checksum,checkLatest,latest,releases,download}=require('../src/updates.cjs')
const {createHash}=require('node:crypto')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const bytes=Buffer.from('package data')
const hash=createHash('sha256').update(bytes).digest('hex')
const filename='jlu-planner-community-2.0.0-win-x64.zip'
function release(){
  return {tag_name:'v2.0.0',prerelease:false,draft:false,assets:[filename,filename+'.sha256'].map(name=>({
    name,state:'uploaded',size:name===filename?bytes.length:106,
    browser_download_url:releases+'/download/v2.0.0/'+name,digest:'sha256:'+hash
  }))}
}
test('正式版逐段比较版本号，不误报同版本和本地较高版本',()=>{
  assert.equal(compare('v1.10.0','1.9.9'),1)
  assert.equal(compare('1.4.0','v1.4.0'),0)
  assert.equal(compare('v1.1.0','1.4.0'),-1)
  assert.equal(parseRelease(release(),'2.0.0').artifact,undefined)
  assert.equal(parseRelease(release(),'3.0.0').order,-1)
  for(const patch of [{draft:true},{prerelease:true},{tag_name:'v2.0.0-rc.1'},{tag_name:'v3/../1'}])
    assert.throws(()=>parseRelease({...release(),...patch},'1.0.0'))
})
test('仅接受目标仓库的同版本 ZIP 和对应校验文件，缺件仍可提示',()=>{
  for(const modify of [
    r=>r.assets.pop(),
    r=>r.assets[0].browser_download_url='https://example.org/file',
    r=>r.assets[0].size=Number.MAX_SAFE_INTEGER,
    r=>r.assets.push(r.assets[0])
  ]){
    const r=release();modify(r)
    const info=parseRelease(r,'1.4.0')
    assert.equal(info.order,1)
    assert.equal(info.artifact,undefined)
  }
  const {artifact}=parseRelease(release(),'1.4.0')
  assert.equal(checksum(hash+'  '+filename+'\n',artifact),hash)
  for(const s of [hash+'  other.zip',hash,'0'.repeat(64)+'  '+filename,hash+'  '+filename+'\nmore'])
    assert.throws(()=>checksum(s,artifact))
})
test('检查只请求固定公开接口。安全重定向、完整下载、错误摘要和超长响应',async t=>{
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'.jike-update-'))
  t.after(()=>fs.rmSync(stage,{recursive:true,force:true}))
  let mode='ok'
  t.mock.method(global,'fetch',async (url,options)=>{
    assert.equal(options.credentials,'omit')
    assert.equal(options.redirect,'manual')
    if(url===latest)return Response.json(release())
    if(url.endsWith('.sha256'))return new Response(hash+'  '+filename)
    if(url.startsWith('https://release-assets.githubusercontent.com/'))
      return new Response(mode==='size'?Buffer.concat([bytes,bytes]):mode==='bad'?Buffer.alloc(bytes.length):bytes)
    return Response.redirect(mode==='host'?'https://example.org/file':'https://release-assets.githubusercontent.com/demo')
  })
  const {artifact}=await checkLatest('1.0.0')
  const file=path.join(stage,'package.zip')
  assert.equal(await download(artifact,stage,undefined,()=>{}),hash)
  assert.deepEqual(fs.readFileSync(file),bytes)
  for(mode of ['bad','size','host']){
    fs.rmSync(file,{force:true})
    await assert.rejects(download(artifact,stage,undefined,()=>{}),/校验失败|大小|下载地址/)
  }
})
