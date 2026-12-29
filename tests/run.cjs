const { _electron }=require('playwright-core')
const path=require('path'),fs=require('fs')
async function boot(folder){
  const app=await _electron.launch({executablePath:path.resolve('dist/吉课/吉课.exe'),args:['--user-data-dir='+folder],timeout:16000})
  try {
    const p=await app.firstWindow()
    await app.evaluate(({app})=>{
      global.fetch=async()=>Response.json({tag_name:'v'+app.getVersion(),draft:false,prerelease:false})
    })
    p.setDefaultTimeout(4500)
    const pathUsed=await app.evaluate(({app})=>app.getPath('userData'))
    if(path.resolve(folder)!==path.resolve(pathUsed))throw Error('测试目录不匹配 '+pathUsed)
    await p.waitForSelector('#weeks button')
    return [app,p]
  }catch(err){await app.close();throw err}
}
function folder(){
  return fs.mkdtempSync(path.join(require('node:os').tmpdir(),'jlu-planner-test-'))
}
function cleanup(dir){
  if(path.dirname(dir)!==path.resolve(require('node:os').tmpdir()) ||
      !/^jlu-planner-test-[a-z0-9]{6}$/i.test(path.basename(dir)))throw Error('测试目录不匹配')
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})
}
module.exports={boot,folder,cleanup}
