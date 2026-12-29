const {contextBridge,ipcRenderer}=require('electron')
const api={}
for(const name of ['state','previewWeek','edit','open','focus','collect','cancel','apply']){
  api[name]=async(...args)=>{
    const result=await ipcRenderer.invoke(name,...args)
    if(result.error)throw Error(result.error)
    return result.value
  }
}
api.progress=fn=>ipcRenderer.on('progress',(_,msg)=>fn(msg))
contextBridge.exposeInMainWorld('desktop',api)
