const fs=require('node:fs')
const path=require('node:path')
const rcedit=require('rcedit')
const {version}=require('./package.json')
const source=__dirname
const runtime=path.dirname(require('electron'))
const dist=path.join(source,'dist')
const root=path.join(dist,'吉课')
const appFiles=[
  'main.cjs','preload.cjs','package.json','CHANGELOG.md',
  'src/transfer.cjs','src/plan-files.cjs','src/updates.cjs','src/update-service.cjs','src/update-ui.js','src/extract.ps1','src/swap.ps1',
  'src/collect.cjs','src/enrolled.cjs','src/read-selected.cjs','src/core.js','src/index.html','src/mark.png',
  'src/normalize.cjs','src/school.cjs','src/store.cjs','src/style.css','src/ui.js'
]
const runtimeFiles=[
  'chrome_100_percent.pak','chrome_200_percent.pak','d3dcompiler_47.dll','dxcompiler.dll',
  'dxil.dll','ffmpeg.dll','icudtl.dat','libEGL.dll','libGLESv2.dll','LICENSE',
  'LICENSES.chromium.html','resources.pak','snapshot_blob.bin','v8_context_snapshot.bin',
  'version','vk_swiftshader_icd.json','vk_swiftshader.dll','vulkan-1.dll'
]
function copy(base,name,target=name){
  const src=path.join(base,name),dest=path.join(root,target)
  if(!fs.lstatSync(src).isFile()||fs.realpathSync(src)!==src)throw Error('需要普通文件 '+name)
  fs.mkdirSync(path.dirname(dest),{recursive:true})
  fs.copyFileSync(src,dest,fs.constants.COPYFILE_EXCL)
}
async function build(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('需要 Windows x64 环境')
  fs.mkdirSync(dist,{recursive:true})
  if(!fs.lstatSync(dist).isDirectory())throw Error('dist 必须是普通目录')
  if(fs.existsSync(root))throw Error('为防止混入旧文件，请先移走 dist/吉课 再构建')
  fs.mkdirSync(root)
  for(const file of runtimeFiles)copy(runtime,file)
  for(const file of fs.readdirSync(path.join(runtime,'locales'))){
    if(/^[a-z]{2,3}(-[A-Z]{2}|-\d{3})?\.pak$/.test(file))copy(runtime,'locales/'+file)
  }
  for(const file of appFiles)copy(source,file,'resources/app/'+file)
  copy(source,'使用说明.md')
  copy(source,'LICENSE','LICENSE-app.txt')
  copy(runtime,'electron.exe','吉课.exe')
  await rcedit(path.join(root,'吉课.exe'),{
    icon:path.join(source,'mark.ico'),
    'version-string':{ProductName:'吉课',FileDescription:'吉课 · 虚拟排课',CompanyName:'',OriginalFilename:'吉课.exe'},
    'file-version':version,'product-version':version
  })
  console.log('构建完成 dist/吉课')
}
build().catch(err=>{console.error(err.message);process.exitCode=1})
