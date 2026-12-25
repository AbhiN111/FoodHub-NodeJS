'use strict'
const express = require('express')
const pool = require('../db')
const router = express.Router()
module.exports = router

const types=['Indian Food','Pizza/Italian','Packed Meals','Rice/Biryani','Salads/Veg','Sweets/Desserts','Sandwiches','Curries/Gravies','Other']
const queries={
  customer:'SELECT id, full_name AS name, phone, email, city, address FROM customers WHERE id=$1 AND is_verified',
  restaurant:'SELECT id, restaurant_name AS name, phone, email, city, address FROM restaurants WHERE id=$1 AND is_verified AND is_approved AND is_active',
  ngo:'SELECT id, ngo_name AS name, phone, email, city FROM ngos WHERE id=$1 AND is_verified AND is_approved'
}
const keyColumns={customer:'customer_id',restaurant:'restaurant_id',ngo:'ngo_id'}
const fail=(message,http=400)=>Object.assign(Error(message),{http})
function text(value,max,optional=false){
  if(typeof value!=='string'||value.includes('\0')||value.length>max||(!optional&&!value.trim()))
    throw fail('Check the required fields and text lengths.')
  return value.trim()
}
function checked(fn){
  return async(req,res)=>{
    const user=req.session?.user
    if(!user||!Object.hasOwn(queries,user.role))throw fail('Sign in again to continue.',403)
    const c=await pool.connect()
    try{
      await c.query('BEGIN')
      await c.query('SET LOCAL search_path=foodhub_demo')
      await c.query("SET LOCAL lock_timeout='4s'")
      const me=(await c.query(queries[user.role]+' FOR SHARE',[user.id])).rows[0]
      if(!me)throw fail('Your account is unavailable or needs approval.',403)
      me.role=user.role
      const result=await fn(c,me,req.body||{})
      await c.query('COMMIT')
      res.json(result)
    }catch(e){
      await c.query('ROLLBACK').catch(()=>{})
      throw e
    }finally{ c.release() }
  }
}
router.get(['/donate','/ngo'],(req,res)=>{
  const role=req.session?.user?.role
  if(!role)return res.redirect('/account')
  if(role==='ngo'&&req.path==='/donate')return res.redirect('/ngo')
  if(role!=='ngo'&&req.path==='/ngo')return res.redirect('/account')
  res.sendFile(__dirname+'/index.html')
})
for(const file of ['app.js','style.css'])router.get('/donation/'+file,(req,res)=>res.sendFile(__dirname+'/'+file))
const api=express.Router()
router.use('/api/donations',api)
api.use(express.json({limit:'12kb'}))
api.get('/overview',checked(async(c,me)=>{
  const rows=(await c.query(`
    SELECT d.id,d.status,d.donor_name,d.donor_phone,d.food_type,d.food_quantity,d.serves_people,
      d.food_description,d.pickup_city,d.pickup_address,d.created_at,d.accepted_at,d.picked_up_at,d.completed_at,
      d.cancelled_by,n.ngo_name,n.is_approved AND n.is_verified AS ngo_active,
      (d.pickup_date+d.pickup_time) AT TIME ZONE 'Asia/Kolkata' AS pickup
    FROM food_donations d LEFT JOIN ngos n ON n.id=d.ngo_id
    WHERE d.${keyColumns[me.role]}=$1
    ORDER BY (d.status IN ('completed','cancelled')),
      CASE WHEN d.status NOT IN ('completed','cancelled') THEN d.pickup_date+d.pickup_time END, d.created_at DESC,d.id DESC`,[me.id])).rows
  const ngos=me.role==='ngo'?[]:(await c.query('SELECT id,ngo_name,city FROM ngos WHERE is_approved AND is_verified ORDER BY ngo_name,id')).rows
  return {me,rows,ngos,types}
}))
api.post('/create',checked(async(c,me,b)=>{
  if(me.role==='ngo')throw fail('Sign in with a donor account.',403)
  const key=text(b.key,36)
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))throw fail('Reload the donation form.')
  await c.query('SELECT pg_advisory_xact_lock(49208,$1)',[me.id])
  const previous=(await c.query(`SELECT d.id,n.ngo_name FROM food_donations d JOIN ngos n ON n.id=d.ngo_id
      WHERE d.donation_key=$1 AND d.${keyColumns[me.role]}=$2`,[key,me.id])).rows[0]
  if(previous)return previous
  const city=text(b.city,100), address=text(b.address,400), food=text(b.food,64)
  const quantity=text(b.quantity,80),notes=text(b.notes||'',600,true)
  if(!types.includes(food)||!/^\d{1,6}$/.test(b.people)||Number(b.people)<1)
    throw fail('Choose the type of food and enter the estimated number of servings.')
  if(!/^\d{4}-\d\d-\d\d$/.test(b.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.time))throw fail('Check pickup date and time.')
  const date=new Date(b.date+'T'+b.time+':00+05:30')
  if(!Number.isFinite(+date)||new Date(+date+19800000).toISOString().slice(0,10)!==b.date||date<=new Date())
    throw fail('Choose a valid future pickup time in India.')
  const auto=b.ngo==='auto'
  if(!auto&&(!/^[1-9]\d{0,9}$/.test(b.ngo)||Number(b.ngo)>2147483647))throw fail('Select an approved NGO.')
  if(auto)await c.query('SELECT pg_advisory_xact_lock(49209,hashtext(lower($1)))',[city])
  const ngo=(await c.query(`SELECT n.id,n.ngo_name FROM ngos n
    WHERE n.is_approved AND n.is_verified AND lower(trim(n.city))=lower($1)
    AND ($2::integer IS NULL OR n.id=$2)
    ORDER BY (SELECT count(*) FROM food_donations d WHERE d.ngo_id=n.id AND d.status NOT IN ('completed','cancelled')),n.id
    LIMIT 1 FOR SHARE OF n`,[city,auto?null:Number(b.ngo)])).rows[0]
  if(!ngo)throw fail('No approved NGO matches this pickup city and selection. Check the city or reload the page.',409)
  const row=(await c.query(`INSERT INTO food_donations
    (ngo_id,customer_id,restaurant_id,donor_name,donor_phone,donor_email,food_type,food_quantity,
     serves_people,food_description,pickup_city,pickup_address,pickup_date,pickup_time,donation_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
    [ngo.id,me.role==='customer'?me.id:null,me.role==='restaurant'?me.id:null,me.name,me.phone,me.email,food,
     quantity,Number(b.people),notes,city,address,b.date,b.time,key])).rows[0]
  return {...row,ngo_name:ngo.ngo_name}
}))
api.post('/status',checked(async(c,me,b)=>{
  if(!/^[1-9]\d{0,17}$/.test(b.id))throw fail('Invalid donation number.')
  const ngo=me.role==='ngo'
  const allowed=ngo?{pending:['accepted','cancelled'],accepted:['picked_up','cancelled'],picked_up:['completed']}:
    {pending:['cancelled'],accepted:['cancelled']}
  if(!Object.hasOwn(allowed,b.from)||!allowed[b.from].includes(b.to))throw fail('That status change is unavailable.',403)
  const result=await c.query(`UPDATE food_donations SET status=$1,
    accepted_at=CASE WHEN $1='accepted' THEN now() ELSE accepted_at END,
    picked_up_at=CASE WHEN $1='picked_up' THEN now() ELSE picked_up_at END,
    completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END,
    cancelled_by=CASE WHEN $1='cancelled' THEN $2 ELSE NULL END
    WHERE id=$3 AND ${keyColumns[me.role]}=$4 AND status=$5 RETURNING id,status`,
    [b.to,ngo?'NGO':'donor',b.id,me.id,b.from])
  if(!result.rowCount)throw fail('This request has changed or is unavailable. Refresh the list.',409)
  return result.rows[0]
}))
