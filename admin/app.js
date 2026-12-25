// Local FoodHub administrator. Run from the folder containing db.js and .env.
'use strict'
const pool = require('../db')
const express = require('express')
const session = require('express-session')
const PgStore = require('connect-pg-simple')(session)
const {rateLimit} = require('express-rate-limit')
const {randomBytes,scrypt,timingSafeEqual} = require('node:crypto')
const {promisify} = require('node:util')
const app = express()
const port = Number(process.env.ADMIN_PORT || 3001)
const address = '127.0.0.1:'+port
const cookie = 'fh.admin.local'
const schema = 'foodhub_demo'
const table = {restaurant:'restaurants',ngo:'ngos'}
const decisions = {
  approve: {from:'Pending',to:'Approved'},
  reject: {from:'Pending',to:'Rejected'},
  revoke: {from:'Approved',to:'Revoked'},
  reopen: {from:['Rejected','Revoked'],to:'Pending'}
}
let setupKey,validUntil
const derive = promisify(scrypt)
async function digest(password,salt=randomBytes(16).toString('hex')){
  const key=await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
  return 'scrypt1$'+salt+'$'+key.toString('hex')
}
function match(a,b) {
  const x=Buffer.from(a),y=Buffer.from(b)
  return x.length===y.length && timingSafeEqual(x,y)
}
function error(status,message){return Object.assign(new Error(message),{http:status})}
function input(body,key,max=150) {
  const s=body?.[key]
  if(typeof s!=='string'||!s.trim()||s.length>max||s.includes('\0'))throw error(400,'Check the '+key+' field.')
  return key==='password'?s:s.trim()
}
async function transaction(fn) {
  const c=await pool.connect()
  try {
    await c.query('BEGIN')
    await c.query("SET LOCAL search_path = foodhub_demo")
    await c.query("SET LOCAL lock_timeout = '4s'")
    const result=await fn(c)
    await c.query('COMMIT')
    return result
  } catch(e) {
    await c.query('ROLLBACK').catch(()=>{})
    throw e
  } finally {c.release()}
}
async function hasAdmin(){
  return (await pool.query('SELECT id FROM foodhub_demo.admins LIMIT 1')).rowCount>0
}
async function who(req){
  if(!req.session?.adminId)return null
  return (await pool.query('SELECT id,full_name FROM foodhub_demo.admins WHERE id=$1',[req.session.adminId])).rows[0]||null
}
async function signedIn(req,id){
  await promisify(req.session.regenerate.bind(req.session))()
  req.session.adminId=id
  await promisify(req.session.save.bind(req.session))()
}
app.disable('x-powered-by')
app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"})
  if(req.headers.host!==address)return res.status(403).send('Use http://'+address+'/admin')
  if(req.method==='POST' && (req.headers.origin!=='http://'+address||!req.is('application/json')))
    return res.status(403).json({error:'Reopen the local admin page and retry.'})
  next()
})
app.get('/',(req,res)=>res.redirect('/admin'))
app.get('/admin',(req,res)=>res.sendFile(__dirname+'/index.html'))
for(const file of ['dashboard.js','style.css'])app.get('/'+file,(req,res)=>res.sendFile(__dirname+'/'+file))
app.get('/cover',(req,res)=>res.sendFile(require('node:path').resolve(__dirname,'../public/images/restaurants/rest_1_cover.png')))
app.use('/api',express.json({limit:'8kb'}),session({
  name:cookie,secret:randomBytes(48).toString('hex'),resave:false,saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:'strict',secure:false,maxAge:3600000,path:'/api'},
  store:new PgStore({pool,schemaName:schema,tableName:'web_sessions'})
}))
app.get('/api/state',async(req,res)=>{
  const admin=await who(req)
  res.json({setup:!admin && !(await hasAdmin()),admin})
})
const limit=rateLimit({windowMs:10*60*1000,limit:12,skipSuccessfulRequests:true,message:{error:'Too many attempts. Try again in 10 minutes.'}})
app.post('/api/setup',limit,async(req,res)=>{
  if(!setupKey||Date.now()>validUntil||!match(input(req.body,'code'),setupKey))
    throw error(403,'Invalid or expired setup code. Restart the admin server for a fresh code if needed.')
  const name=input(req.body,'name',100)
  const email=input(req.body,'email',254).toLowerCase()
  const password=input(req.body,'password',128)
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12)
    throw error(400,'Use a valid email and a password of 12 to 128 characters.')
  const hash=await digest(password)
  const id=await transaction(async c=>{
    await c.query('LOCK TABLE admins IN SHARE ROW EXCLUSIVE MODE')
    if((await c.query('SELECT 1 FROM admins LIMIT 1')).rowCount)throw error(409,'Setup is complete. Reload to sign in.')
    return (await c.query("INSERT INTO admins(username,full_name,email,password_hash) VALUES('admin',$1,$2,$3) RETURNING id",[name,email,hash])).rows[0].id
  })
  setupKey=null
  await signedIn(req,id)
  res.json({ok:true})
})
app.post('/api/login',limit,async(req,res)=>{
  const email=input(req.body,'email',254).toLowerCase(),password=input(req.body,'password',128)
  const row=(await pool.query('SELECT id,password_hash FROM foodhub_demo.admins WHERE lower(email)=$1',[email])).rows[0]
  const hash=await digest(password,row?.password_hash?.split('$')[1])
  if(!row||!match(row.password_hash,hash))throw error(401,'Check your admin email and password.')
  await signedIn(req,row.id)
  res.json({ok:true})
})
app.post('/api/logout',async(req,res)=>{
  await promisify(req.session.destroy.bind(req.session))()
  res.clearCookie(cookie,{path:'/api'})
  res.json({ok:true})
})
app.use('/api',async(req,res,next)=>{
  req.admin=await who(req)
  if(!req.admin)throw error(401,'Please sign in again.')
  next()
})
function state(row,last){
  if(!row.email)return 'Sample'
  if(!row.is_verified)return 'Unverified'
  if(row.is_approved)return 'Approved'
  return ['Rejected','Revoked'].includes(last)?last:'Pending'
}
app.get('/api/dashboard',async(req,res)=>{
  const report=await transaction(async c=>{
    const partners=(await c.query(`
      WITH partners AS (
        SELECT 'restaurant' AS role,id,restaurant_name AS name,owner_name AS contact,
          email,city,phone,address,cuisine_type AS detail,created_at,is_verified,is_approved FROM restaurants
        UNION ALL
        SELECT 'ngo',id,ngo_name,contact_person,email,city,phone,address,registration_number,created_at,is_verified,is_approved FROM ngos
      )
      SELECT p.*,r.decision,COALESCE(r.id,0)::text AS revision FROM partners p
      LEFT JOIN LATERAL (SELECT id,decision FROM partner_reviews WHERE role=p.role AND partner_id=p.id ORDER BY id DESC LIMIT 1) r ON true
      ORDER BY p.created_at DESC,p.id DESC`)).rows
    for(const p of partners)p.status=state(p,p.decision)
    const stats=(await c.query(`SELECT (SELECT count(*) FROM customers) AS customers,
      (SELECT count(*) FROM food_donations WHERE status='pending') AS waiting,
      count(*) AS orders,coalesce(sum(final_amount) FILTER(WHERE order_status='delivered'),0) AS sales
      FROM orders WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date`)).rows[0]
    const customers=(await c.query(`SELECT c.full_name,c.email,c.city,c.created_at,count(o.id) AS orders FROM customers c
      LEFT JOIN orders o ON o.customer_id=c.id GROUP BY c.id ORDER BY c.created_at DESC LIMIT 50`)).rows
    const orders=(await c.query(`SELECT order_number,full_name,restaurant_name,final_amount,order_status,o.created_at FROM orders o
      JOIN customers c ON c.id=o.customer_id JOIN restaurants r ON r.id=o.restaurant_id ORDER BY o.created_at DESC LIMIT 50`)).rows
    const donations=(await c.query(`SELECT donor_name,food_type,food_quantity,pickup_city,ngo_name,status,d.created_at FROM food_donations d
      LEFT JOIN ngos n ON n.id=d.ngo_id ORDER BY d.created_at DESC LIMIT 50`)).rows
    const history=(await c.query(`SELECT h.role,h.partner_name,h.decision,a.full_name,h.created_at FROM partner_reviews h
      JOIN admins a ON a.id=h.admin_id ORDER BY h.id DESC LIMIT 50`)).rows
    return {partners,stats,customers,orders,donations,history}
  })
  res.json(report)
})
app.post('/api/decision',async(req,res)=>{
  const {role,id,action,revision}=req.body||{}
  if(typeof role!=='string'||!Object.hasOwn(table,role)||typeof action!=='string'||!Object.hasOwn(decisions,action)||
    !Number.isInteger(id)||id<1||id>2147483647)throw error(400,'Invalid review request.')
  const rules=decisions[action]
  const answer=await transaction(async c=>{
    const name=role==='restaurant'?'restaurant_name':'ngo_name'
    const row=(await c.query('SELECT '+name+' AS name,email,is_verified,is_approved FROM '+table[role]+' WHERE id=$1 FOR UPDATE',[id])).rows[0]
    if(!row||!row.email||!row.is_verified)throw error(400,'Choose a verified application.')
    const last=(await c.query('SELECT id,decision FROM partner_reviews WHERE role=$1 AND partner_id=$2 ORDER BY id DESC LIMIT 1',[role,id])).rows[0]
    if(String(last?.id||0)!==revision||![rules.from].flat().includes(state(row,last?.decision)))
      throw error(409,'The application has changed. Refresh the dashboard and check its status.')
    await c.query('UPDATE '+table[role]+' SET is_approved=$1 WHERE id=$2',[rules.to==='Approved',id])
    if(rules.to!=='Approved')await c.query("DELETE FROM web_sessions WHERE sess->'user'->>'role'=$1 AND sess->'user'->>'id'=$2",[role,String(id)])
    await c.query('INSERT INTO partner_reviews(role,partner_id,partner_name,decision,admin_id) VALUES ($1,$2,$3,$4,$5)',[role,id,row.name,rules.to,req.admin.id])
    return {name:row.name,status:rules.to}
  })
  res.json(answer)
})
app.use((err,req,res,next)=>{
  if(err.http)return res.status(err.http).json({error:err.message})
  console.error('Admin request failed',err.code||err.name)
  res.status(500).json({error:'Unable to process the request. Check the admin terminal.'})
})
async function prepareAdmin(){
  if(!await hasAdmin()){
    setupKey=randomBytes(12).toString('hex')
    validUntil=Date.now()+600000
  }
}
function announceAdmin(){
  if(setupKey)console.log('Private setup code (10 minutes): '+setupKey)
  else console.log('Sign in with your existing admin email and password.')
}
module.exports={app,prepareAdmin,announceAdmin}
