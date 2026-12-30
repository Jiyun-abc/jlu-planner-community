const {app,BrowserWindow,ipcMain,dialog,Menu,shell}=require('electron')
const path=require('node:path')
const {createUpdates}=require('./src/update-service.cjs')
const {planFiles}=require('./src/plan-files.cjs')
const {Store}=require('./src/store.cjs')
const {openSchool}=require('./src/school.cjs')
const {collect}=require('./src/collect.cjs')
const {normalize}=require('./src/normalize.cjs')
const {readSelected}=require('./src/read-selected.cjs')
let ui,school,store,draft,selection,job,quitting=false

if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',()=>{if(ui?.isMinimized())ui.restore();ui?.focus()})
  app.on('before-quit',()=>{quitting=true})
  app.whenReady().then(start).catch(e=>{
    if(!quitting&&!ui?.isDestroyed())dialog.showErrorBox('无法打开课表',e.message)
    app.quit()
  })
}
function start(){
  Menu.setApplicationMenu(null)
  store=new Store(path.join(app.getPath('userData'),'plans.sqlite'))
  ui=new BrowserWindow({width:1470,height:970,minWidth:1080,minHeight:700,show:false,
    icon:path.join(__dirname,'src','mark.png'),backgroundColor:'#F4F6F9',
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,preload:path.join(__dirname,'preload.cjs')}})
  ui.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  ui.webContents.on('will-navigate',e=>e.preventDefault())
  const state=key=>({list:store.list(),plan:store.get(key)})
  const handlers={
    ...createUpdates(app,shell,ui,()=>!job),
    ...planFiles(dialog,ui,store,state),
    state,
    previewWeek:(batch,week)=>store.previewWeek(batch,week),
    setFavorite:(batch,id,enabled)=>store.setFavorite(batch,id,enabled),
    edit:(batch,week,ids)=>store.update(batch,week,ids),
    confirmClass:(batch,input)=>{
      if(job)throw Error('正在采集')
      const {action,plan}=store.confirm(batch,input)
      return {...state(plan.batch),action}
    },
    readSelected:async batch=>{
      if(store.raw(batch)?.imported)throw Error('请切换到我的课表后再读取官网')
      if(job)throw Error('正在采集')
      draft=selection=null
      job=new AbortController()
      try{
        const from=batch&&store.get(batch)?.offline?batch:null
        const meta=await readSelected(school,from?null:batch,job.signal)
        if(job.signal.aborted)throw Error('读取已取消')
        const result=store.previewSelected(meta.batch,meta.courses,meta,from)
        selection={result,meta,from}
        return {items:result.items,changed:result.changed,total:meta.courses.length,link:!!from}
      }finally{job=null}
    },
    applySelected:()=>{
      if(!selection||job)throw Error('请重新读取')
      const {result,meta,from}=selection
      const saved=store.applySelected(result,meta,from)
      selection=null
      school?.close()
      return state(saved.batch)
    },
    open:address=>{
      if(job)throw Error('正在采集')
      draft=selection=null
      if(school&&!school.isDestroyed())school.destroy()
      school=openSchool(address)
      school.on('closed',()=>{school=null})
    },
    focus:()=>{if(school&&!school.isDestroyed())school.focus();else throw Error('请先打开学校窗口')},
    collect:async batch=>{
      if(job)throw Error('正在采集')
      draft=selection=null
      job=new AbortController()
      try{
        const snap=await collect(school,msg=>ui.webContents.send('progress',msg),job.signal)
        if(job.signal.aborted)throw Error('读取已取消')
        const from=batch&&store.get(batch)?.offline?batch:null
        if(store.raw(batch)?.imported&&store.raw(snap.batch))throw Error('此批次已存在，请先切回我的课表再更新')
        const data=normalize(snap)
        draft={data,from}
        return {...store.preview(data,from),link:!!from}
      }finally{job=null}
    },
    cancel:()=>{job?.abort();draft=selection=null},
    apply:label=>{
      if(!draft||job)throw Error('请重新采集')
      const saved=store.save(draft.data,label,draft.from)
      draft=selection=null
      school?.close()
      return state(saved.batch)
    }
  }
  for(const [name,fn] of Object.entries(handlers)){
    ipcMain.handle(name,async(e,...args)=>{
      if(e.sender!==ui.webContents||e.senderFrame!==ui.webContents.mainFrame)throw Error('无权访问')
      try{return {value:await fn(...args)}}catch(err){return {error:err.message}}
    })
  }
  ui.on('close',event=>{if(!event.defaultPrevented)quitting=true})
  ui.on('closed',()=>{job?.abort();school?.destroy();store.db.close();app.quit()})
  ui.once('ready-to-show',()=>ui.show())
  return ui.loadFile('src/index.html')
}
