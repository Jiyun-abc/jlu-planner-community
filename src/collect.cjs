const {cleanURL,origin}=require('./school.cjs')

// Runs only in the school's course listing. Read the same model the Element table renders.
async function listing(action, label, page) {
  const visible=selector=>[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length)
  const menus=visible('.el-menu-item')
  const name=el=>el.textContent.replace(/\s/g,'')
  if(action==='menus')return menus.map(name)
  const target=menus.find(el=>name(el)===label)
  if(!target)throw Error('未找到分类，请重新登录并进入选课列表')
  const table=()=>visible('.el-table.pc-course-jxb, .el-table.pc-single-jxb')[0]
  const rows=()=>table()?.__vue__?.data
  const pager=()=>visible('.el-pagination')[0]
  const prev=rows(), first=prev?.[0]
  const selected=()=>target.classList.contains('is-active')
  const current=()=>Number(pager()?.querySelector('.el-pager .active')?.textContent||pager()?.__vue__?.currentPage||1)
  const change=!selected()||current()!==page
  if(!selected())target.click()
  else if(change){
    const button=page===1?pager()?.querySelector('.el-pager .number'):pager()?.querySelector('button.btn-next')
    if(!button||button.disabled||page!==1&&current()!==page-1)throw Error('页码不连续，请重新开始采集')
    button.click()
  }
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  let last='',stable=0
  const deadline=Date.now()+18000
  while(Date.now()<deadline){
    await sleep(160)
    const data=rows(), pg=pager()?.__vue__
    if(!selected()||!data||!pg||current()!==page||visible('.el-loading-mask').length)continue
    if(change&&prev===data&&first===data[0])continue
    const size=Number(pg.pageSize),total=Number(pg.total)
    if(!Number.isInteger(total)||total<0||!size||data.length!==Math.min(size,total-(page-1)*size))continue
    const signature=JSON.stringify([total,page,...data.map(c=>[c.KCH,c.tcList?.length])])
    if(signature!==last){last=signature;stable=0;continue}
    if(++stable<3)continue
    const rendered=table().querySelectorAll('.el-table__body-wrapper > table > tbody > tr.el-table__row')
    const printed=Number(pager().querySelector('.el-pagination__total')?.innerText.match(/\d+/)?.[0])
    if(printed!==total||rendered.length!==data.length||data.some((c,i)=>!rendered[i].textContent.includes(c.KCH)))continue
    const query=document.querySelector('#xsxkapp')?.__vue__?.searchParam?.searchResult
    if(query && Object.values(query).some(v=>v!=null&&String(v).trim()))throw Error('请先清除学校页面的筛选条件')
    const classes=[]
    for(const row of data){
      const children=row.tcList??[row]
      if(!children.length||row.tcList&&Number(row.BJS)!==children.length)throw Error('教学班数量与列表不符')
      for(const item of children){
        const str=x=>String(x??'').trim()
        const list=Array.isArray(item.SKSJ)?item.SKSJ:[]
        classes.push({
          id:str(item.JXBID), name:str(item.KCM||row.KCM),code:str(item.KCH||row.KCH),
          section:str(item.KXH),teacher:str(item.SKJS), credit:str(item.XF??row.XF),
          campus:str(item.XQ||item.teachCampus),term:str(item.schoolTerm),raw:str(item.YPSJDD||item.teachingPlace),
          times:list.map(s=>({bits:str(s.SKZC),text:str(s.SKZCMC),day:+s.SKXQ,start:+s.KSJC,end:+s.JSJC,
            room:str(s.YPSJDD||s.JXLDM_DISPLAY||s.JASMC||s.SKDD)}))
        })
      }
    }
    return {total,size,classes,visibleCount:rendered.length,keys:data.map(c=>String(c.JXBID||c.KCH))}
  }
  throw Error('页面未能加载完整，请检查登录、网络和当前列表')
}

function resolveMenus(names){
  const aliases=[['推荐课程'],['通识教育核心课','通识教育核心课程'],['通识教育基础课','通识教育基础课程','通识教育非核心课','通识教育非核心课程'],['美育类课程','美育课程'],['思政选择性必修课','思政选择性必修','思政选择性必修课程']]
  return aliases.map(options=>{
    const label=options.find(n=>names.includes(n))
    if(!label)throw Error('缺少分类「'+options[0]+'」，请进入正确批次的选课列表')
    return label
  })
}
async function collect(win,progress=()=>{},signal){
  if(!win||win.isDestroyed())throw Error('请先打开学校窗口并手动登录')
  const wc=win.webContents, address=cleanURL(wc.getURL()),batch=new URL(address).searchParams.get('batchId')
  if(!batch||!address.startsWith(origin+'/'))throw Error('请在学校窗口完成登录并进入选课批次')
  async function read(...args){
    if(signal?.aborted)throw Error('已取消采集')
    if(win.isDestroyed()||cleanURL(wc.getURL())!==address)throw Error('学校页面已关闭或批次发生变化')
    return wc.executeJavaScript('('+listing.toString()+')(...'+JSON.stringify(args)+')')
  }
  const groups=resolveMenus(await read('menus')),stats=[],rows=[]
  for(const group of groups){
    const codes=new Set(),ids=new Set()
    const pageCounts=[]
    let total=0,pages=1
    for(let page=1;page<=pages;page++){
      progress(group+' · 第 '+page+(page>1?' / '+pages:'')+' 页')
      let part
      try{part=await read('read',group,page)}catch(err){throw Error(group+' 第 '+page+' 页 · '+err.message)}
      if(page===1){total=part.total;pages=Math.max(1,Math.ceil(total/part.size))}
      if(part.total!==total)throw Error(group+' · 课程数量发生变化，请重新采集')
      pageCounts.push(part.visibleCount)
      for(const key of part.keys){
        if(!key||codes.has(key))throw Error(group+' · 检测到重复课程页')
        codes.add(key)
      }
      for(const row of part.classes){
        if(!row.id||!row.name||ids.has(row.id))throw Error(group+' · 教学班标识缺失或重复')
        ids.add(row.id)
        rows.push({...row,group})
      }
    }
    if(codes.size!==total)throw Error(group+' · 读取条数不完整')
    stats.push({group,total,pages,pageCounts,count:ids.size})
  }
  if(!rows.length||signal?.aborted)throw Error('没有可保存的数据或已取消')
  return {batch,address,stats,rows,updated:new Date().toISOString()}
}
module.exports={listing,collect,resolveMenus}
