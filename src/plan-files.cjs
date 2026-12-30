const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {maxBytes}=require('./transfer.cjs')
const filters=[{name:'吉课课表',extensions:['jike']}]
async function readPlan(file){
  if(path.extname(file).toLowerCase()!=='.jike')throw Error('请选择 .jike 课表文件')
  const handle=await fs.open(file,'r')
  try{
    const stat=await handle.stat()
    if(!stat.isFile()||stat.size>maxBytes)throw Error('请选择不超过 8 MB 的课表文件')
    const buffer=Buffer.alloc(stat.size)
    let offset=0
    while(offset<stat.size){
      const {bytesRead}=await handle.read(buffer,offset,stat.size-offset,offset)
      if(!bytesRead)throw Error('文件读取不完整，请重试')
      offset+=bytesRead
    }
    return new TextDecoder('utf-8',{fatal:true}).decode(buffer)
  }finally{await handle.close()}
}
async function savePlan(file,content){
  if(path.extname(file).toLowerCase()!=='.jike')throw Error('请使用 .jike 文件扩展名')
  const tmp=path.join(path.dirname(file),'.'+randomUUID()+'.tmp')
  const handle=await fs.open(tmp,'wx',0o600)
  try{
    try{await handle.writeFile(content)}finally{await handle.close()}
    await fs.rename(tmp,file)
  }catch(err){
    await fs.unlink(tmp).catch(()=>{})
    throw err
  }
}
function planFiles(dialog,ui,store,state){
  let pending=null
  return {
    renamePlan(batch,label){
      store.rename(batch,label)
      return state(batch)
    },
    async exportPlan(batch){
      const content=store.exportPlan(batch)
      const {filePath,canceled}=await dialog.showSaveDialog(ui,{title:'导出当前课表',filters,
        defaultPath:'吉课课表-'+new Date().toISOString().slice(0,10)+'.jike'})
      if(canceled||!filePath)return false
      try{await savePlan(filePath,content)}catch(err){
        if(!err.code)throw err
        throw Error('无法导出，请检查目录权限和磁盘空间')
      }
      return true
    },
    async previewImport(){
      pending=null
      const {filePaths,canceled}=await dialog.showOpenDialog(ui,{title:'导入课表',filters,properties:['openFile']})
      if(canceled||!filePaths.length)return null
      try{
        pending=store.previewImport(await readPlan(filePaths[0]))
        return pending.summary
      }catch(err){
        if(err instanceof TypeError||err.code)throw Error('文件无法读取或格式有误，请重新选择吉课课表')
        throw err
      }
    },
    cancelImport(){pending=null},
    importPlan(batch,label){
      if(!pending||batch!==pending.raw.batch)throw Error('请重新预览课表')
      const saved=store.importPlan(pending.raw,label)
      pending=null
      return state(saved.batch)
    }
  }
}
module.exports={planFiles}
