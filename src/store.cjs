const {DatabaseSync}=require('node:sqlite')
const {reconcile,reason,weekCount}=require('./core.js')
const validWeek=w=>Number.isInteger(w)&&w>=1&&w<=weekCount
class Store {
  constructor(file){
    this.db=new DatabaseSync(file)
    this.db.exec(`CREATE TABLE IF NOT EXISTS plans(
      batch TEXT PRIMARY KEY, label TEXT, snapshot TEXT, ids TEXT, week INTEGER, touched INTEGER);
      CREATE TABLE IF NOT EXISTS history AS SELECT * FROM plans WHERE 0;`)
  }
  list(){
    return this.db.prepare('SELECT batch,label FROM plans ORDER BY touched DESC,rowid DESC').all()
  }
  get(key=this.list()[0]?.batch){
    if(!key)return null
    const row=this.db.prepare('SELECT * FROM plans WHERE batch=?').get(key)
    if(!row)return null
    return {...JSON.parse(row.snapshot),label:row.label,ids:JSON.parse(row.ids),week:row.week}
  }
  preview(snapshot){
    const old=this.get(snapshot.batch)
    const previous=new Set(old?.courses.map(c=>c.id))
    const added=snapshot.courses.filter(c=>!previous.has(c.id)).length
    return {existing:!!old,...reconcile(old,snapshot.courses),added,removed:previous.size+added-snapshot.courses.length,
      missing:snapshot.courses.filter(c=>c.issue).length,total:snapshot.courses.length,
      label:old?.label||[snapshot.term||'新学期',snapshot.batch.slice(0,6)].join(' · '),stats:snapshot.stats}
  }
  save(snapshot,label){
    const {batch}=snapshot,old=this.get(batch),preview=this.preview(snapshot)
    this.db.exec('BEGIN IMMEDIATE')
    try{
      if(old)this.db.prepare('INSERT INTO history SELECT * FROM plans WHERE batch=?').run(batch)
      this.db.prepare('INSERT OR REPLACE INTO plans VALUES(?,?,?,?,?,?)').run(
        batch,label.trim().slice(0,60)||preview.label,JSON.stringify(snapshot),JSON.stringify(preview.ids),old?.week||1,Date.now())
      this.db.exec('COMMIT')
    } catch(err){this.db.exec('ROLLBACK');throw err}
    return this.get(batch)
  }
  previewWeek(batch,week){
    if(!validWeek(week))throw Error('周次无效')
    const res=this.db.prepare('UPDATE plans SET week=?,touched=? WHERE batch=?').run(week,Date.now(),batch)
    if(!res.changes)throw Error('未找到该批次')
  }
  update(batch,week,ids){
    const plan=this.get(batch)
    if(!plan||!validWeek(week)||new Set(ids).size!==ids.length)throw Error('课表参数无效')
    const selected=[]
    for(const id of ids){
      const c=plan.courses.find(c=>c.id===id)
      if(!c)throw Error('该教学班已不存在')
      const warning=reason(c,selected)
      if(warning)throw Error(warning)
      selected.push(c)
    }
    this.db.prepare('UPDATE plans SET ids=?,week=?,touched=? WHERE batch=?').run(JSON.stringify(ids),week,Date.now(),batch)
  }
}
module.exports={Store}
