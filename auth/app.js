'use strict'
const express = require('express')
const session = require('express-session')
const Store = require('connect-pg-simple')(session)
const { rateLimit } = require('express-rate-limit')
const { randomBytes, randomInt, timingSafeEqual, scrypt } = require('node:crypto')
const { promisify } = require('node:util')
const pool = require('../db')
const catalog = require('../catalog')
const port = Number(process.env.PORT || 3000)
const host = '127.0.0.1'
const origin = 'http://' + host + ':' + port
const app = express()
app.disable('x-powered-by')

const mailMode = process.env.FOODHUB_MAIL || 'terminal'
if (!['terminal','smtp'].includes(mailMode) || (mailMode === 'terminal' && process.env.NODE_ENV === 'production')) {
  throw Error('Use terminal mode only on a local development computer.')
}
const smtp = mailMode === 'smtp'
if (smtp && !(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)) {
  throw Error('SMTP mode needs SMTP_HOST, SMTP_USER and SMTP_PASS in .env.')
}
const mailer = smtp && require('nodemailer').createTransport({
  host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587),
  secure: Number(process.env.SMTP_PORT) === 465, requireTLS: true,
  auth: {user:process.env.SMTP_USER, pass:process.env.SMTP_PASS},
  connectionTimeout: 12000, greetingTimeout: 12000, socketTimeout: 20000
})
const types = {
  customer: {table:'customers',name:'full_name'},
  restaurant: {table:'restaurants',name:'restaurant_name'},
  ngo: {table:'ngos',name:'ngo_name'}
}
const schema = 'foodhub_demo.'
const cookie = 'foodhub.local'
const secret = process.env.FOODHUB_SESSION_SECRET || randomBytes(48).toString('hex')
if (secret.length < 32) throw Error('Use at least 32 characters for FOODHUB_SESSION_SECRET or omit it locally.')
const pending = new Map()
const expiry = 10 * 60 * 1000
setInterval(() => {
  for (const [id, item] of pending) if (item.until < Date.now()) pending.delete(id)
},60000).unref()
const derive = promisify(scrypt)
async function hashPassword(password,salt=randomBytes(16).toString('hex')) {
  const hash = await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
  return 'scrypt1$' + salt + '$' + hash.toString('hex')
}
async function passwordMatches(password,stored) {
  const [version,salt] = (stored || '').split('$')
  const result = await hashPassword(password,salt)
  return version === 'scrypt1' && result.length === stored.length &&
    timingSafeEqual(Buffer.from(result),Buffer.from(stored))
}
function field(body,key,max=150) {
  const v=body[key]
  if (typeof v !== 'string' || !v.trim() || v.length>max || v.includes('\0')) {
    throw bad('Check ' + key.replaceAll('_',' ') + '.')
  }
  return v.trim()
}
function bad(message,status=400) { return Object.assign(Error(message),{http:status}) }
function identity(body) {
  const role=field(body,'role')
  const email=field(body,'email',254).toLowerCase()
  if (!Object.hasOwn(types,role) || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) {
    throw bad('Enter a valid role and email address.')
  }
  return {role,email}
}
function newPassword(body) {
  if (typeof body.password !== 'string' || body.password.length<8 || body.password.length>128)
    throw bad('Use a password with 8 to 128 characters.')
  if (body.confirm !== body.password) throw bad('The two passwords do not match.')
  return body.password
}
// Table and column identifiers come exclusively from the allowlist above.
async function lookup(role,email) {
  const {table}=types[role]
  return (await pool.query('SELECT * FROM '+schema+table+' WHERE lower(email)=$1',[email])).rows[0]
}
function allowed(role,row) {
  return !!row?.is_verified && (role === 'customer' ||
    (row.is_approved && (role !== 'restaurant' || row.is_active)))
}
async function current(req) {
  const user=req.session.user
  if (!user || !Object.hasOwn(types,user.role)) return null
  const meta=types[user.role]
  const row=(await pool.query('SELECT * FROM '+schema+meta.table+' WHERE id=$1',[user.id])).rows[0]
  if (!allowed(user.role,row)) return null
  return {name:row[meta.name],email:row.email,role:user.role,id:row.id}
}
async function signIn(req,role,row) {
  pending.delete(req.sessionID)
  await promisify(req.session.regenerate.bind(req.session))()
  req.session.user={role,id:row.id}
  await promisify(req.session.save.bind(req.session))()
}
async function issue(req,data) {
  const code=String(randomInt(100000,1000000))
  const topic=data.kind==='register'?'registration':'password reset'
  if (!data.dummy) {
    if (smtp) {
      try {
        await mailer.sendMail({from:process.env.SMTP_USER,to:data.email,
          subject:'FoodHub '+topic, text:'Your FoodHub '+topic+' code is '+code+'. It expires in 10 minutes.'})
      } catch { throw bad('Email delivery failed. Check your SMTP settings.',503) }
    } else console.log('[Local FoodHub] '+data.role+' '+topic+' OTP: '+code+' (10 minutes)')
  }
  req.session.pending=true
  pending.set(req.sessionID,{...data,code,until:Date.now()+expiry,tries:5,sent:Date.now()})
  await promisify(req.session.save.bind(req.session))()
}
function challenge(req,kind) {
  const data=pending.get(req.sessionID)
  if (!data || data.kind!==kind || data.until<Date.now())
    throw bad('This code expired or the server restarted. Start again.')
  return data
}
function consume(req,kind) {
  const data=challenge(req,kind)
  if (data.dummy || data.code !== req.body.code) {
    if (--data.tries<=0) {
      pending.delete(req.sessionID)
      throw bad('Too many attempts. Start again.')
    }
    throw bad('Incorrect code. Check the latest OTP.')
  }
  pending.delete(req.sessionID)
  return data
}
async function register(data) {
  const {role,email,name,phone,city,hash,address,organization,cuisine,registration}=data
  let query,values
  if (role==='customer') {
    query='INSERT INTO foodhub_demo.customers(full_name,email,phone,city,password_hash,is_verified) VALUES ($1,$2,$3,$4,$5,true)'
    values=[name,email,phone,city,hash]
  } else if (role==='restaurant') {
    query=`INSERT INTO foodhub_demo.restaurants
      (owner_name,email,phone,city,password_hash,address,restaurant_name,cuisine_type,cover_image,is_verified)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'rest_1_cover.png',true)`
    values=[name,email,phone,city,hash,address,organization,cuisine]
  } else {
    query=`INSERT INTO foodhub_demo.ngos
      (contact_person,email,phone,city,password_hash,address,ngo_name,registration_number,is_verified)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)`
    values=[name,email,phone,city,hash,address,organization,registration]
  }
  return (await pool.query(query+' RETURNING id',values)).rows[0]
}

app.use((req,res,next)=>{
  if (req.headers.host!==host+':'+port && req.headers.host!=='localhost:'+port) return res.sendStatus(403)
  res.set('X-Content-Type-Options','nosniff')
  res.set('X-Frame-Options','DENY')
  res.set('Referrer-Policy','no-referrer')
  res.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
  if (req.method==='POST' && (req.headers.origin!=='http://'+req.headers.host || !req.is('application/json')))
    return res.status(403).json({error:'Open the FoodHub page and try again.'})
  next()
})
app.use(session({
  name:cookie,secret,resave:false,saveUninitialized:false,
  store:new Store({pool,schemaName:'foodhub_demo',tableName:'web_sessions'}),
  cookie:{httpOnly:true,sameSite:'lax',secure:false,maxAge:3600000}
}))
app.use((req,res,next)=>{res.set('Cache-Control','no-store'); next()})
app.get('/account',(req,res)=>res.sendFile(__dirname+'/account.html'))
const api=express.Router()
app.use('/api/auth',api)
api.use(express.json({limit:'12kb'}))
api.get('/me',async (req,res)=>res.json({user:await current(req),delivery:mailMode}))
api.post('/logout',async (req,res)=>{
  pending.delete(req.sessionID)
  await promisify(req.session.destroy.bind(req.session))()
  res.clearCookie(cookie)
  res.json({ok:true})
})
api.use(rateLimit({windowMs:10*60000,limit:65,message:{error:'Take a short break and try again in 10 minutes.'}}))
const throttle = rateLimit({windowMs:10*60000,limit:12,message:{error:'Please wait before requesting more codes.'}})
api.post('/register',throttle,async(req,res)=>{
  const b=req.body
  const data=identity(b)
  data.kind='register'
  data.name=field(b,'name')
  data.phone=field(b,'phone',20)
  if (!/^\+?[0-9][0-9 -]{7,18}$/.test(data.phone)) throw bad('Enter a valid phone number.')
  data.city=field(b,'city')
  if (data.role!=='customer') {
    data.organization=field(b,'organization')
    data.address=field(b,'address',500)
    if(data.role==='restaurant') data.cuisine=field(b,'cuisine')
    else data.registration=b.registration ? field(b,'registration') : null
  }
  const password=newPassword(b)
  if (await lookup(data.role,data.email)) throw bad('This email is registered for that role. Sign in instead.',409)
  data.hash=await hashPassword(password)
  await issue(req,data)
  res.json({ok:true})
})
api.post('/verify',async(req,res)=>{
  const data=consume(req,'register')
  const row=await register(data)
  if (data.role==='customer') await signIn(req,data.role,row)
  res.json({pending:data.role!=='customer'})
})
api.post('/resend',throttle,async(req,res)=>{
  const data=challenge(req,req.body.kind)
  if (Date.now()-data.sent<30000) throw bad('Wait 30 seconds before requesting another code.')
  await issue(req,data)
  res.json({ok:true})
})
api.post('/login',async(req,res)=>{
  const {role,email}=identity(req.body)
  const password=req.body.password
  if (typeof password!=='string' || password.length>128) throw bad('Check your password.')
  const row=await lookup(role,email)
  if (!await passwordMatches(password,row?.password_hash)) throw bad('Check your role, email and password.',401)
  if (!allowed(role,row)) throw bad('This account needs approval or is inactive.',403)
  await signIn(req,role,row)
  res.json({ok:true})
})
api.post('/forgot',throttle,async(req,res)=>{
  const {role,email}=identity(req.body)
  const row=await lookup(role,email)
  await issue(req,{role,email,kind:'reset',dummy:!row?.is_verified,id:row?.id,previous:row?.password_hash})
  res.json({ok:true})
})
api.post('/reset',async(req,res)=>{
  const password=newPassword(req.body)
  const data=consume(req,'reset')
  const hash=await hashPassword(password)
  const client=await pool.connect()
  try {
    await client.query('BEGIN')
    const result=await client.query('UPDATE '+schema+types[data.role].table+' SET password_hash=$1 WHERE id=$2 AND password_hash=$3',[hash,data.id,data.previous])
    if (!result.rowCount) throw bad('Password already changed. Start again.')
    await client.query(`DELETE FROM foodhub_demo.web_sessions
      WHERE sess->'user'->>'role'=$1 AND sess->'user'->>'id'=$2`,[data.role,String(data.id)])
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {client.release()}
  res.json({ok:true})
})
app.use(require('../customer/routes'))
app.use(require('../donation/routes'))
app.use(require('../restaurant/routes'))
app.use(catalog)
app.use((err,req,res,next)=>{
  if (err.type==='entity.parse.failed' || err.type==='entity.too.large') return res.status(err.status).json({error:'Invalid or oversized form.'})
  if (err.code==='23505') return res.status(409).json({error:'Account already exists.'})
  if (err.http) return res.status(err.http).json({error:err.message})
  console.error('Request error',err.code || err.name)
  res.status(500).json({error:'Request failed. Check the server terminal.'})
})
module.exports = app
