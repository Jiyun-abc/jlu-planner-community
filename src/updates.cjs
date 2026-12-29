const path=require('node:path')
const fs=require('node:fs')
const fsp=fs.promises
const {createHash}=require('node:crypto')
const {spawn,execFile}=require('node:child_process')
const {promisify}=require('node:util')
const {setTimeout:delay}=require('node:timers/promises')
const pkg=require('../package.json')
const repo='Jiyun-abc/jlu-planner-community'
const latest='https://api.github.com/repos/'+repo+'/releases/latest'
const releases='https://github.com/'+repo+'/releases'
const versionPattern=/^v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
const maxSize=512*1024*1024
function version(value){
  const parts=typeof value==='string'&&versionPattern.exec(value)
  if(!parts)throw Error('无法识别正式版本号')
  return parts.slice(1).join('.')
}
function compare(a,b){
  const left=version(a).split('.'),right=version(b).split('.')
  for(let i=0;i<3;i++)if(+left[i]!==+right[i])return Math.sign(left[i]-right[i])
  return 0
}
function parseRelease(data,current){
  if(data?.draft!==false||data.prerelease!==false)throw Error('未获取到正式版本')
  const remote=version(data.tag_name),order=compare(remote,current)
  const result={remote,order,notes:typeof data.body==='string'?data.body.slice(0,3500):''}
  if(order<=0)return result
  const file='jlu-planner-community-'+remote+'-win-x64.zip'
  const asset=name=>{
    const url=releases+'/download/'+data.tag_name+'/'+name
    const matches=(data.assets||[]).filter(a=>a.name===name&&a.state==='uploaded')
    const item=matches[0]
    if(matches.length!==1||item.browser_download_url!==url||!Number.isSafeInteger(item.size)||item.size<1)return null
    return {url,size:item.size,digest:item.digest}
  }
  const zip=asset(file),sum=asset(file+'.sha256')
  if(zip&&zip.size<=maxSize&&sum&&sum.size<=4096)result.artifact={file,zip,sum}
  return result
}
function checksum(text,artifact){
  const [hash,name,...rest]=text.trim().split(/\s+/)
  if(!/^[a-f0-9]{64}$/i.test(hash)||name?.replace(/^\*/,'')!==artifact.file||rest.length)
    throw Error('校验文件内容或文件名不匹配')
  if(artifact.zip.digest&&artifact.zip.digest!=='sha256:'+hash.toLowerCase())
    throw Error('GitHub 摘要与校验文件不一致')
  return hash.toLowerCase()
}
async function request(url,signal){
  const hosts=new Set(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'])
  for(let redirects=0;redirects<=4;redirects++){
    const response=await fetch(url,{headers:{'User-Agent':'jlu-planner-update','Accept':url===latest?'application/vnd.github+json':'application/octet-stream'},
      signal,redirect:'manual',credentials:'omit'})
    if(response.status===200)return response
    await response.body?.cancel()
    const location=response.headers.get('location')
    if(url!==latest&&location&&[301,302,303,307,308].includes(response.status)){
      const next=new URL(location,url)
      if(next.protocol!=='https:'||next.username||next.password||next.port||!hosts.has(next.hostname))
        throw Error('下载地址未通过检查')
      url=next.href
      continue
    }
    if([403,429].includes(response.status))throw Error('GitHub 暂时限制了访问，请稍后重试')
    throw Error('GitHub 请求失败（HTTP '+response.status+'）')
  }
  throw Error('下载重定向次数过多')
}
async function readText(url,limit,signal){
  const response=await request(url,signal)
  let size=0
  const chunks=[]
  for await(const chunk of response.body){
    size+=chunk.length
    if(size>limit)throw Error('更新信息超过大小限制')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function checkLatest(current=pkg.version){
  const text=await readText(latest,2*1024*1024,AbortSignal.timeout(12000))
  return parseRelease(JSON.parse(text),current)
}
async function download(artifact,stage,signal,notify){
  const expected=checksum(await readText(artifact.sum.url,4096,signal),artifact)
  const res=await request(artifact.zip.url,signal)
  const hash=createHash('sha256')
  const file=await fsp.open(path.join(stage,'package.zip'),'wx')
  let total=0,last=-1
  try{
    for await(const chunk of res.body){
      total+=chunk.length
      if(total>artifact.zip.size)throw Error('下载大小超出预期')
      hash.update(chunk)
      await file.writeFile(chunk)
      const percent=Math.floor(total*100/artifact.zip.size)
      if(percent!==last){last=percent;notify(percent)}
    }
  }finally{await file.close()}
  if(total!==artifact.zip.size||hash.digest('hex')!==expected)throw Error('安装包 SHA-256 校验失败，已停止更新')
  return expected
}

const ps=()=>path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
function command(name){
  return ['-NoLogo','-NoProfile','-NonInteractive','-Command',fs.readFileSync(path.join(__dirname,name),'utf8')]
}
function verifyHome(home){
  if(process.platform!=='win32'||process.arch!=='x64'||path.basename(process.execPath)!=='吉课.exe'||
    path.resolve(__dirname,'../../..')!==home||fs.realpathSync(home)!==home||
    !fs.lstatSync(home).isDirectory())throw Error('自动安装仅适用于 Windows x64 免安装版')
  const known=/^(?:吉课\.exe|使用说明\.md|LICENSE(?:-app\.txt)?|LICENSES\.chromium\.html|version|vk_swiftshader_icd\.json|[\w-]+\.(?:dll|pak|bin|dat))$/i
  for(const file of fs.readdirSync(home,{withFileTypes:true})){
    if(file.isDirectory()&&['resources','locales'].includes(file.name))continue
    if(!file.isFile()||!known.test(file.name))throw Error('程序目录含其他文件，请将吉课单独放入文件夹后更新')
  }
}
async function extract(stage,expected,release){
  const opts={cwd:stage,windowsHide:true,timeout:120000,env:{...process.env,JIKE_DIGEST:expected}}
  try{await promisify(execFile)(ps(),command('extract.ps1'),opts)}
  catch{throw Error('安装包解压或复核失败，请检查磁盘空间或重新下载')}
  const root=path.join(stage,'吉课')
  const file=path.join(root,'resources','app','package.json')
  const meta=JSON.parse(await fsp.readFile(file,'utf8'))
  if(meta.version!==release.remote||meta.name!=='jlu-planner-community'||meta.main!=='main.cjs')
    throw Error('安装包与目标项目或版本不匹配')
  for(const rel of ['吉课.exe','resources/app/main.cjs','resources/app/preload.cjs','resources/app/src/index.html']){
    if(!(await fsp.lstat(path.join(root,rel))).isFile())throw Error('安装包缺少运行文件')
  }
  // Electron derives the profile path from the package name. Keep each edition's own profile.
  if(pkg.name==='jlu-planner'){
    meta.name=pkg.name
    await fsp.writeFile(file,JSON.stringify(meta,null,2)+'\n')
  }
  await fsp.unlink(path.join(stage,'package.zip'))
}
async function handoff(home,stage,profile){
  const env={...process.env,JIKE_HOME:home,JIKE_PID:String(process.pid),JIKE_OLD:pkg.version,JIKE_PROFILE:profile}
  // A detached Windows PowerShell host can exit before running its command.
  // Let cmd provide its console. Only the bundled script crosses the shell,
  // with all variable paths passed separately in the environment.
  const cmd=path.join(process.env.SystemRoot,'System32','cmd.exe')
  const script=Buffer.from(fs.readFileSync(path.join(__dirname,'swap.ps1'),'utf8'),'utf16le').toString('base64')
  const args=['/d','/c',ps(),'-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-EncodedCommand',script]
  if(script.length>7800)throw Error('更新助手超出系统命令长度限制')
  const child=spawn(cmd,args,{cwd:stage,env,detached:true,windowsHide:true,stdio:'ignore'})
  let failed=false
  child.on('error',()=>{failed=true})
  child.unref()
  for(let i=0;i<150;i++){
    if(failed||child.exitCode!==null)break
    if(fs.existsSync(path.join(stage,'waiting')))return
    await delay(100)
  }
  throw Error('更新助手未能启动，当前版本已保留')
}
async function install(release,profile,signal,notify){
  if(!release?.artifact||compare(release.remote,pkg.version)<=0)throw Error('请重新检查更新')
  const home=path.dirname(process.execPath)
  verifyHome(home)
  const parent=path.dirname(home)
  const stage=await fsp.mkdtemp(path.join(parent,'.jike-update-'))
  try{
    const expected=await download(release.artifact,stage,AbortSignal.any([signal,AbortSignal.timeout(15*60*1000)]),notify)
    signal.throwIfAborted()
    notify('extract')
    await extract(stage,expected,release)
    signal.throwIfAborted()
    notify('restart')
    await handoff(home,stage,profile)
  }catch(err){
    if(path.dirname(stage)===parent&&/^\.jike-update-[a-zA-Z0-9]{6}$/.test(path.basename(stage))&&
      await fsp.realpath(stage).catch(()=>null)===stage){
      await fsp.rm(stage,{recursive:true,force:true,maxRetries:3}).catch(()=>{})
    }
    throw err
  }
}
function errorText(err){
  if(['TimeoutError','AbortError'].includes(err.name)||err.message==='fetch failed')return '无法连接 GitHub 或请求超时，请检查网络后重试'
  if(['EPERM','EACCES','EROFS'].includes(err.code))return '更新目录不可写，请将吉课移到可写目录'
  if(err.code==='ENOSPC')return '磁盘空间不足'
  return /[\u4e00-\u9fa5]/.test(err.message)&&!/[\\/]/.test(err.message)?err.message:'更新操作失败，请稍后重试'
}
module.exports={latest,releases,compare,parseRelease,checksum,checkLatest,download,extract,install,errorText}
