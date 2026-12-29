const {cleanURL}=require('./school.cjs')
const {decode}=require('./normalize.cjs')

function parseTimes(raw){
  // Only accept complete meeting segments. A malformed suffix must not become a room.
  const text=raw.normalize('NFKC').trim()
  if(!text)return []
  const times=[]
  for(const part of text.split(/(?<=节[^,;、\n]*)[,;、\n]+(?=\s*(?:第?\d+[^\s]*周|星期|周[一二三四五六日天]))/)){
    const m=/^\s*([第\d周单双()、,至~–\s-]+?周(?:\s*\([单双]\))?)\s*(?:星期|周)([一二三四五六日天])\s*第?(\d+)\s*节?\s*[-~至–]\s*第?(\d+)\s*节\s*(.*)$/u.exec(part.trim())
    if(!m||/星期|周[一二三四五六日天]|第?\d+节|[,;、\n]/.test(m[5])||+m[4]>12)return []
    times.push({bits:'',text:m[1],day:m[2]==='天'?7:' 一二三四五六日'.indexOf(m[2]),start:+m[3],end:+m[4],room:m[5].trim()})
  }
  return times
}

// This function runs in the school window. Never inspect or click the actions column.
async function readPage(page){
  const visible=s=>[...document.querySelectorAll(s)].filter(el=>el.getClientRects().length)
  const menu=visible('.el-menu-item').find(el=>el.textContent.trim()==='已选课程')
  if(!menu)throw Error('请先登录并进入选课批次')
  if(!menu.classList.contains('is-active'))menu.click()
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  let last='',stable=0,clicked=false
  for(let i=0;i<75;i++){
    await delay(160)
    if(visible('.el-loading-mask').length||!menu.classList.contains('is-active'))continue
    const table=visible('.el-table').find(t=>{
      const heads=[...t.querySelectorAll('th')].map(h=>h.innerText.replace(/\s/g,''))
      return heads.includes('课程号/课程名')&&heads.includes('时间地点')&&heads.includes('是否冲突')
    })
    const rows=table?.__vue__?.data
    if(!Array.isArray(rows))continue
    const pager=visible('.el-pagination')[0],pg=pager?.__vue__
    if(pager&&!pg)continue
    const current=Number(pg?.currentPage??1)
    if(current!==page){
      if(clicked)continue
      const next=page===1?pager?.querySelector('.el-pager .number'):pager?.querySelector('button.btn-next')
      if(!next||next.disabled||page!==1&&current!==page-1)throw Error('请回到已选课程第 1 页重试')
      next.click()
      clicked=true
      continue
    }
    const total=Number(pg?.total??rows.length),size=Number(pg?.pageSize??Math.max(total,1))
    const rendered=table.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row')
    if(!Number.isInteger(total)||!Number.isInteger(size)||size<=0||rows.length!==Math.min(size,total-size*(page-1))||rendered.length!==rows.length)continue
    const str=x=>String(x??'').trim()
    if(rows.some((r,j)=>!rendered[j].textContent.includes(str(r.KCH))))continue
    const data=rows.map(r=>({
      id:str(r.JXBID),code:str(r.KCH),name:str(r.KCM),section:str(r.KXH),
      teacher:str(r.SKJS),campus:str(r.XQ),credit:str(r.XF),category:str(r.KCLB),
      term:str(r.schoolTerm),raw:str(r.YPSJDD)
    }))
    const signature=JSON.stringify([total,size,data])
    if(last!==signature){last=signature;stable=0;continue}
    if(++stable>=4)return {total,size,data}
  }
  throw Error('未能核对已选课程表格，请进入“已选课程”页后重试')
}
async function readSelected(win,batch,signal){
  if(!win||win.isDestroyed())throw Error('请先打开学校窗口并登录')
  const wc=win.webContents,address=cleanURL(wc.getURL())
  const actual=new URL(address).searchParams.get('batchId')
  if(!actual||batch&&actual!==batch)throw Error('请进入当前课表对应的选课批次')
  function check(){
    if(signal?.aborted||win.isDestroyed()||cleanURL(wc.getURL())!==address)throw Error('读取已取消或选课批次发生变化')
  }
  let total,pages=1
  const records=new Map()
  for(let page=1;page<=pages;page++){
    check()
    const part=await wc.executeJavaScript('('+readPage.toString()+')('+page+')')
    check()
    if(page===1){total=part.total;pages=Math.ceil(total/part.size)}
    if(total!==part.total)throw Error('已选条数发生变化，请重试')
    for(const row of part.data){
      if(!row.name||!row.code||(!row.id&&!row.section))throw Error('已选课程信息不完整，请手动补录')
      row.id||='section:'+JSON.stringify([row.code,row.section])
      if(records.has(row.id))throw Error('已选课程重复或翻页异常，请核对')
      const c=decode({...row,group:'已选课程',times:parseTimes(row.raw)})
      if(c.issue)c.issue='上课时间不完整或无法识别，请手动核对补录'
      records.set(row.id,c)
    }
  }
  if(records.size!==total)throw Error('已选课程条数不完整')
  const courses=[...records.values()]
  const terms=new Set(courses.map(c=>c.term).filter(Boolean))
  if(terms.size>1)throw Error('存在不同学期的课程，请核对')
  return {batch:actual,address,courses,term:[...terms][0]||''}
}
module.exports={readSelected,parseTimes}