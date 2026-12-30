const {DatabaseSync}=require('node:sqlite')
const {reconcile,reason,weekCount,key,sameCode}=require('./core.js')
const {view,put,manual,syncSchool,rebase}=require('./enrolled.cjs')
const {describe,nameOf,encode,parse,summary}=require('./transfer.cjs')
const validWeek=w=>Number.isInteger(w)&&w>=1&&w<=weekCount
function empty(batch,meta={}){
  return {batch,label:meta.term||'本地课表',term:meta.term||'',address:meta.address||'',stats:[],
    courses:[],ids:[],confirmed:[],week:1}
}
function validate(plan,ids){
  if(!Array.isArray(ids)||new Set(ids).size!==ids.length)throw Error('课表参数无效')
  if(plan.courses.some(c=>c.source&&!ids.includes(c.id)))throw Error('请单独确认移出已选课程')
  const selected=[]
  for(const id of ids){
    const c=plan.courses.find(c=>c.id===id)
    if(!c)throw Error('该教学班已不存在')
    const warning=reason(c,selected)
    if(warning)throw Error(warning)
    selected.push(c)
  }
}
// Match only the same teaching section. A name alone is not a stable identity.
function refreshFavorites(old,courses,linked){
  const kept=new Set(),lost=[]
  for(const id of old?.favorites||[]){
    const before=old.courses.find(c=>c.id===id)
    if(!before)continue
    if(linked.has(id)){kept.add(linked.get(id));continue}
    const matches=courses.filter(c=>key(c.name)===key(before.name)&&
      key(c.code)===key(before.code)&&key(c.section)===key(before.section))
    const match=matches.find(c=>c.id===id)||
      (matches.length===1&&key(before.section)&&sameCode(before,matches[0])?matches[0]:null)
    if(match)kept.add(match.id)
    else lost.push([before.name,before.section&&before.section+'班'].filter(Boolean).join(' · '))
  }
  return {favorites:[...kept],lost}
}
class Store {
  constructor(file){
    this.db=new DatabaseSync(file)
    this.db.exec('CREATE TABLE IF NOT EXISTS plans(batch TEXT PRIMARY KEY,label TEXT,snapshot TEXT,ids TEXT,week INTEGER,touched INTEGER); CREATE TABLE IF NOT EXISTS history AS SELECT * FROM plans WHERE 0;')
  }
  list(){
    return this.db.prepare(`SELECT batch,label,json_extract(snapshot,'$.term') AS term,
      json_extract(snapshot,'$.imported') AS imported,json_extract(snapshot,'$.offline') AS offline,
      json_extract(snapshot,'$.named') AS named FROM plans ORDER BY touched DESC,rowid DESC`).all().map(describe)
  }
  raw(key){
    if(!key)return null
    const row=this.db.prepare('SELECT * FROM plans WHERE batch=?').get(key)
    return row?{favorites:[],...JSON.parse(row.snapshot),label:row.label,ids:JSON.parse(row.ids),week:row.week}:null
  }
  get(key=this.list()[0]?.batch){
    const raw=this.raw(key)
    return raw&&view(raw)
  }
  rename(batch,value){
    const raw=this.raw(batch)
    if(!raw)throw Error('请选择课表')
    return this.write({...raw,named:true,label:nameOf(value)})
  }
  previewImport(content){
    const raw=parse(content)
    validate(view(raw),raw.ids)
    return {raw,summary:summary(raw)}
  }
  exportPlan(batch){
    const content=encode(this.raw(batch))
    this.previewImport(content)
    return content
  }
  importPlan(raw,label){
    if(!raw?.imported||!raw.batch.startsWith('import:')||this.raw(raw.batch))throw Error('请重新选择文件')
    return this.write({...raw,label:nameOf(label)})
  }
  target(batch,from,meta){
    if(batch.startsWith('import:'))throw Error('导入课表不能与学校批次关联')
    const current=this.raw(batch)
    if(!from)return current
    if(current)throw Error('该批次已存在，请切换到对应课表')
    const local=this.raw(from)
    if(!local?.offline)throw Error('本地课表已关联，请刷新')
    return {...local,batch,offline:false,address:meta.address,term:meta.term,label:describe(local).name,named:true}
  }
  prepare(snapshot,from){
    const raw=this.target(snapshot.batch,from,snapshot),old=raw&&view(raw)
    const confirmed=rebase(raw,snapshot.courses)
    const next={...snapshot,confirmed}
    const courses=view(next).courses
    // rebase preserves confirmed records in order, even when linking a manual entry to a new ID.
    const linked=new Map(confirmed.map((c,i)=>[raw.confirmed[i].id,c.id]))
    const {favorites,lost}=refreshFavorites(old,courses,linked)
    next.favorites=favorites
    const previous=new Set(raw?.courses.map(c=>c.id))
    const added=snapshot.courses.filter(c=>!previous.has(c.id)).length
    const preview={existing:!!old,...reconcile(old,courses,confirmed),favoriteCount:favorites.length,lostFavorites:lost,added,removed:previous.size+added-snapshot.courses.length,
      missing:snapshot.courses.filter(c=>c.issue).length,total:snapshot.courses.length,
      label:old?describe(old).name:'',code:describe(snapshot).code,stats:snapshot.stats,
      fixed:confirmed.length,review:confirmed.filter(c=>c.catalogReview).map(c=>c.name)}
    return {preview,next:{...next,label:preview.label,week:old?.week||1,ids:preview.ids}}
  }
  preview(snapshot,from){return this.prepare(snapshot,from).preview}
  save(snapshot,label,from){
    const {next}=this.prepare(snapshot,from)
    next.label=nameOf(label)
    next.named=true
    return this.write(next,from)
  }
  write(raw,from){
    const {batch,label,ids,week,...fields}=raw
    validate(view(raw),ids)
    this.db.exec('BEGIN IMMEDIATE')
    try{
      this.db.prepare('INSERT INTO history SELECT * FROM plans WHERE batch=?').run(from||batch)
      if(from)this.db.prepare('DELETE FROM plans WHERE batch=?').run(from)
      this.db.prepare('INSERT OR REPLACE INTO plans VALUES(?,?,?,?,?,?)').run(
        batch,label,JSON.stringify({batch,...fields}),JSON.stringify(ids),week,Date.now())
      this.db.exec('COMMIT')
    }catch(err){this.db.exec('ROLLBACK');throw err}
    return this.get(batch)
  }
  confirm(batch,input){
    const raw=batch?this.raw(batch):empty('local:'+require('node:crypto').randomUUID())
    if(!raw)throw Error('未找到课表')
    if(!batch)raw.offline=true
    if(input.kind==='remove'){
      if(!raw.confirmed?.some(c=>c.id===input.id))throw Error('没有这门已选课程')
      if(!raw.courses.some(c=>c.id===input.id))raw.favorites=raw.favorites.filter(id=>id!==input.id)
      raw.confirmed=raw.confirmed.filter(c=>c.id!==input.id)
      raw.ids=raw.ids.filter(id=>id!==input.id)
      return {plan:this.write(raw),action:'已从本地课表移出'}
    }
    const fromCatalog=input.kind==='catalog'
    const c=fromCatalog?raw.courses.find(x=>x.id===input.id):manual(input)
    if(!c)throw Error('未找到该教学班')
    const action=put(raw,c,fromCatalog?'catalog':'manual',fromCatalog?null:input.editId)
    return {plan:this.write(raw),action}
  }
  previewSelected(batch,courses,meta={},from){
    const raw=this.target(batch,from,meta)||empty(batch,meta)
    if(meta.term&&raw.term&&raw.term!==meta.term)throw Error('学期不同，请核对学校批次')
    const before=JSON.stringify(raw)
    const items=syncSchool(raw,courses)
    validate(view(raw),raw.ids)
    return {items,raw,before,changed:items.some(i=>!['已添加，无变化','跳过'].includes(i.action))}
  }
  applySelected(draft,meta,from){
    const current=this.target(draft.raw.batch,from,meta)||empty(draft.raw.batch,meta)
    if(!draft.changed||JSON.stringify(current)!==draft.before)throw Error('课表已变化或无可保存的更新，请重新读取')
    return this.write(draft.raw,from)
  }
  setFavorite(batch,id,enabled){
    const plan=this.get(batch)
    if(typeof enabled!=='boolean'||!plan?.courses.some(c=>c.id===id))throw Error('教学班不存在或收藏参数无效')
    const favorites=new Set(plan.favorites)
    if(enabled)favorites.add(id)
    else favorites.delete(id)
    const result=[...favorites]
    if(plan.favorites.includes(id)!==enabled){
      this.db.prepare("UPDATE plans SET snapshot=json_set(snapshot,'$.favorites',json(?)),touched=? WHERE batch=?")
        .run(JSON.stringify(result),Date.now(),batch)
    }
    return result
  }
  previewWeek(batch,week){
    if(!validWeek(week))throw Error('周次无效')
    const res=this.db.prepare('UPDATE plans SET week=?,touched=? WHERE batch=?').run(week,Date.now(),batch)
    if(!res.changes)throw Error('未找到该批次')
  }
  update(batch,week,ids){
    const plan=this.get(batch)
    if(!plan||!validWeek(week))throw Error('课表参数无效')
    validate(plan,ids)
    this.db.prepare('UPDATE plans SET ids=?,week=?,touched=? WHERE batch=?').run(JSON.stringify(ids),week,Date.now(),batch)
  }
}
module.exports={Store}
