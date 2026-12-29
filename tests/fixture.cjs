function page(rows){
  const groups=[...new Set(rows.map(x=>x.group))]
  const menu=document.querySelector('#menu'),table=document.querySelector('.el-table'),pg=document.querySelector('.el-pagination')
  function show(group,page){
    const records=rows.filter(r=>r.group===group)
    const data=records.slice((page-1)*10,page*10).map(r=>{
      const c={KCH:r.code,KCM:r.name,JXBID:r.id,KXH:r.section,SKJS:r.teacher,XF:r.credit,XQ:r.campus,
        YPSJDD:r.raw,schoolTerm:r.term,SKSJ:r.times.map(t=>({SKZC:t.bits,SKZCMC:t.text,SKXQ:t.day,KSJC:t.start,JSJC:t.end,YPSJDD:t.room}))}
      return group===groups[0]?{KCH:c.KCH,KCM:c.KCM,BJS:1,tcList:[c]}:c
    })
    table.className='el-table '+(group===groups[0]?'pc-course-jxb':'pc-single-jxb')
    table.__vue__={data}
    document.querySelector('tbody').replaceChildren(...data.map(row=>{
      const tr=document.createElement('tr')
      tr.className='el-table__row'
      tr.insertCell().textContent=row.KCH
      return tr
    }))
    pg.__vue__={pageSize:10,total:records.length,currentPage:page}
    pg.querySelector('span').textContent='共 '+records.length+' 条'
    pg.querySelector('.active').textContent=page
    pg.querySelector('button').onclick=()=>show(group,page+1)
    for(const el of menu.children)el.classList.toggle('is-active',el.innerText===group)
  }
  for(const group of groups){
    const el=document.createElement('button')
    el.className='el-menu-item';el.textContent=group;el.onclick=()=>show(group,1);menu.append(el)
  }
  show(groups[0],1)
}
function fixture(rows){
  return '<!doctype html><meta charset="utf-8"><div id="menu"></div><div class="el-table"><div class="el-table__body-wrapper"><table><tbody></tbody></table></div></div><div class="el-pagination"><span class="el-pagination__total"></span><div class="el-pager"><b class="number active"></b></div><button class="btn-next">下一页</button></div><script>('+page.toString()+')('+JSON.stringify(rows).replaceAll('<','\\u003c')+')</script>'
}
const names=['推荐课程','通识教育核心课','通识教育基础课','美育类课程','思政选择性必修课']
const time=(bits,day=1,start=1,end=2)=>({bits,day,start,end,room:'测试地点'})
const data=[
  [time('10'.repeat(9)+'1')],
  [time('01'.repeat(9))],
  [time('1',4),time('0'.repeat(18)+'1',1,2,3)],
  [time('1',2)],
  []
].map((times,i)=>({name:'样例'+i,code:'D0'+i,section:'01',teacher:'测试',campus:'示例校区',credit:2,term:'测试批次',times,id:'demo'+i,group:names[i]}))
// 多页样本覆盖菜单别名、跨周变时、同一时段冲突、未排时间。
function catalog(){
  const names=['推荐课程','通识教育核心课','通识教育非核心课','美育类课程','思政选择性必修课']
  const full='1'.repeat(19)
  const list=[]
  for(const [g,size] of [11,23,7,4,3].entries()){
    for(let i=0;i<size;i++){
      const k=list.length
      const start=1+2*(k%6)
      const bits=Array.from(full,(_,j)=>(k+j)%3?'1':'0').join('')
      const times=[time(bits,1+(k%7),start,start+1)]
      list.push({...data[0],group:names[g],code:'MOCK-'+k,id:'mock-'+k,name:'演示课程 '+k,times})
    }
  }
  list[0].name='分段课甲'
  list[0].times=[time(full,5,5,6),time('0000000001',2,3,4)]
  list[1].name='实验课乙'
  list[1].times=[time(full,3,5,6)]
  list[2].name='实验课丙'
  list[2].times=[time(full,3,6,7)]
  list.at(-1).times=[]
  for(const row of list)for(const t of row.times){
    t.text=[...t.bits].flatMap((b,i)=>b==='1'?[i+1+'周']:[]).join(',')
  }
  return list
}
module.exports={fixture,data,catalog}
