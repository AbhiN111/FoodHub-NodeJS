'use strict'
const fs = require('node:fs')
const path = require('node:path')
const pool = require('../db')
const check = require('./check')
async function setup(){
  const db=await pool.connect()
  try{
    await db.query('BEGIN')
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query('SELECT pg_advisory_xact_lock(482358,9)')
    const {rows:[{present}]}=await db.query("SELECT to_regnamespace('foodhub_demo') IS NOT NULL AS present")
    if(!present)await db.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'))
    const total=await check(db)
    await db.query('COMMIT')
    console.log(present?'Existing schema verified and left untouched.':'Created demo schema and sample catalog.')
    console.log('Tables checked:',total)
  }catch(e){
    await db.query('ROLLBACK').catch(()=>{})
    throw e
  }finally{db.release()}
}
setup().catch(e=>{console.error('Setup stopped.',e.message);process.exitCode=1}).finally(()=>pool.end())
