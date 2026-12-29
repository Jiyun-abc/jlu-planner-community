const { BrowserWindow } = require('electron')
const origin = 'https://icourses.jlu.edu.cn'
function cleanURL(value) {
  const url = new URL(value || origin)
  if (url.origin !== origin || url.username || url.password) throw Error('请使用吉大选课系统的 HTTPS 地址')
  const batch = url.searchParams.get('batchId')
  url.search = ''
  url.hash = ''
  if(batch) url.searchParams.set('batchId',batch)
  return url.href
}
function openSchool(address) {
  const url = cleanURL(address)
  const win = new BrowserWindow({width:1350,height:900,autoHideMenuBar:true,
    webPreferences:{partition:'school',contextIsolation:true,sandbox:true,nodeIntegration:false,devTools:false,backgroundThrottling:false}})
  const wc = win.webContents
  wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false))
  wc.setWindowOpenHandler(({url})=>{
    if(url.startsWith(origin+'/')) setImmediate(()=>win.loadURL(cleanURL(url)).catch(()=>{}))
    return {action:'deny'}
  })
  wc.on('will-navigate',(e,url)=>{if(!url.startsWith('https://'))e.preventDefault()})
  win.loadURL(url).catch(()=>{})
  return win
}
module.exports={openSchool,cleanURL,origin}
