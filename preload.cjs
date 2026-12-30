const {contextBridge,ipcRenderer}=require('electron')
const api={}
for(const name of ['updateInfo','checkUpdates','muteUpdates','installUpdate','cancelUpdate','releasePage',
  'renamePlan','exportPlan','previewImport','cancelImport','importPlan','state','previewWeek','setFavorite','edit','confirmClass','readSelected','applySelected','open','focus','collect','cancel','apply']){
  api[name]=async(...args)=>{
    const result=await ipcRenderer.invoke(name,...args)
    if(result.error)throw Error(result.error)
    return result.value
  }
}
api.progress=fn=>ipcRenderer.on('progress',(_,msg)=>fn(msg))
api.updateProgress=fn=>ipcRenderer.on('update-progress',(_,step)=>fn(step))
contextBridge.exposeInMainWorld('desktop',api)
