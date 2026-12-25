'use strict'
const express=require('express')
const pool=require('../db')
const {randomUUID}=require('node:crypto')
const fs=require('node:fs')
const path=require('node:path')
const r=express.Router()
module.exports=r
const pictures=new Set(fs.readdirSync(path.resolve(__dirname,'../public/images/menu')).filter(f=>/^[\w-]+\.png$/.test(f)))
const bad=(message,status=400)=>Object.assign(Error(message),{http:status})
const idOf=v=>{
 const n=Number(v)
 if(!Number.isInteger(n)||n<1||n>2147483647)throw bad('Invalid record number.')
 return n
}
const field=(val,max=100,optional=false)=>{
 if(typeof val!=='string'||val.includes('\0')||val.trim().length>max||(!optional&&!val.trim()))throw bad('Check all required fields and their lengths.')
 return val.trim()
}
const amount=n=>(n/100).toFixed(2)
const paise=v=>Math.round(Number(v)*100)
const get=async(c,sql,params=[])=> (await c.query(sql,params)).rows
async function one(c,sql,params){
 const rows=await get(c,sql,params)
 if(!rows.length)throw bad('Record unavailable or already changed. Refresh and try again.',409)
 return rows[0]
}
const protectedRoute=(role,fn)=>async(req,res)=>{
 const user=req.session?.user
 if(!user||user.role!==role)throw bad('Sign in as a '+role+' to continue.',403)
 const c=await pool.connect()
 try{
  await c.query('BEGIN')
  await c.query('SET LOCAL search_path=foodhub_demo')
  await c.query("SET LOCAL lock_timeout='4s'")
  const query=role==='restaurant'?
   'SELECT id,restaurant_name AS name,city,cuisine_type,cover_image FROM restaurants WHERE id=$1 AND is_verified AND is_approved AND is_active FOR SHARE':
   'SELECT id,full_name AS name,address,city FROM customers WHERE id=$1 AND is_verified FOR SHARE'
  const [me]=await get(c,query,[user.id])
  if(!me)throw bad('Sign in again with an approved account.',403)
  const result=await fn(c,me,req.body||{},req)
  await c.query('COMMIT')
  res.json(result)
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}
 finally{c.release()}
}
r.get(['/restaurant','/order'],(req,res)=>{
 const required=req.path==='/restaurant'?'restaurant':'customer'
 if(req.session.user?.role!==required)return res.redirect('/account')
 res.sendFile(__dirname+'/dashboard.html')
})
for(const file of ['style.css','app.js'])r.get('/restaurant/'+file,(req,res)=>res.sendFile(__dirname+'/'+file))
r.get('/images/menu/:image',async(req,res,next)=>{
 if(!/^fh-[a-f0-9-]{36}\.jpg$/.test(req.params.image))return next()
 const [row]=await get(pool,'SELECT photo FROM foodhub_demo.menu_items WHERE image=$1 AND NOT archived',[req.params.image])
 if(!row?.photo)return res.sendStatus(404)
 res.type('jpg').send(row.photo)
})
const api=express.Router()
r.use('/api/kitchen',api)
api.use(express.json({limit:'1600kb'}))
const owner=(url,fn)=>api.post(url,protectedRoute('restaurant',fn))
const buyer=(url,fn)=>api.post(url,protectedRoute('customer',fn))
const orderList=async(c,role,id)=>{
 const own=role==='restaurant'
 return get(c,`SELECT o.id,o.order_number,o.order_status,o.total_amount,o.delivery_fee,o.discount,o.final_amount,
  o.payment_method,o.delivery_address,o.special_instructions,o.created_at,r.restaurant_name,
  cu.full_name,cu.phone, coalesce((SELECT json_agg(json_build_object('name',oi.item_name,'qty',oi.quantity,'subtotal',oi.subtotal) ORDER BY oi.id)
  FROM order_items oi WHERE oi.order_id=o.id),'[]'::json) AS items
  FROM orders o JOIN customers cu ON cu.id=o.customer_id JOIN restaurants r ON r.id=o.restaurant_id
  WHERE o.${own?'restaurant_id':'customer_id'}=$1 ORDER BY (o.order_status IN ('cancelled','delivered')),o.created_at DESC,o.id DESC`,[id])
}
api.get('/dashboard',protectedRoute('restaurant',async(c,me)=>{
 const categories=await get(c,'SELECT id,name,sort_order FROM menu_categories WHERE restaurant_id=$1 AND NOT archived ORDER BY sort_order,id',[me.id])
 const items=await get(c,`SELECT id,name,category_id,description,price,image,is_veg,is_available,prep_time FROM menu_items
  WHERE restaurant_id=$1 AND NOT archived ORDER BY id DESC`,[me.id])
 const [stats]=await get(c,`SELECT count(*) FILTER(WHERE today) AS today,
   count(*) FILTER(WHERE order_status NOT IN ('cancelled','delivered')) AS active,
   coalesce(sum(final_amount) FILTER(WHERE order_status='delivered' AND today),0) AS sales,
   coalesce(sum(final_amount) FILTER(WHERE order_status='delivered'),0) AS lifetime
   FROM (SELECT *, (created_at AT TIME ZONE 'Asia/Kolkata')::date=(now() AT TIME ZONE 'Asia/Kolkata')::date AS today
     FROM orders WHERE restaurant_id=$1) t`,[me.id])
 return {me,categories,items,pictures:[...pictures],stats,orders:await orderList(c,'restaurant',me.id)}
}))
owner('/category',async(c,me,b)=>{
 const id=b.id?idOf(b.id):null
 await c.query('SELECT pg_advisory_xact_lock(49205,$1)',[me.id])
 if(b.remove===true){
  await one(c,'SELECT id FROM menu_categories WHERE id=$1 AND restaurant_id=$2 AND NOT archived FOR UPDATE',[id,me.id])
  if((await get(c,'SELECT 1 FROM menu_items WHERE restaurant_id=$1 AND category_id=$2 AND NOT archived LIMIT 1',[me.id,id])).length)
   throw bad('Move or remove the dishes in this category first.')
  return one(c,'UPDATE menu_categories SET archived=true WHERE id=$1 AND restaurant_id=$2 RETURNING id',[id,me.id])
 }
 const name=field(b.name,60)
 if((await get(c,'SELECT 1 FROM menu_categories WHERE restaurant_id=$1 AND NOT archived AND lower(name)=lower($2) AND id<>$3',[me.id,name,id||0])).length)
  throw bad('You already have this category.')
 if(id)return one(c,'UPDATE menu_categories SET name=$1 WHERE id=$2 AND restaurant_id=$3 AND NOT archived RETURNING id',[name,id,me.id])
 return one(c,'INSERT INTO menu_categories(restaurant_id,name) VALUES ($1,$2) RETURNING id',[me.id,name])
})
owner('/dish',async(c,me,b)=>{
 const name=field(b.name),category=idOf(b.category),description=field(b.description||'',350,true)
 if(!/^\d{1,5}(\.\d{1,2})?$/.test(b.price)||Number(b.price)<=0)throw bad('Set a price from ₹0.01 to ₹99,999.99.')
 const prep=idOf(b.prep)
 if(prep>720||typeof b.veg!=='boolean'||typeof b.available!=='boolean')throw bad('Check preparation time and availability.')
 await one(c,'SELECT id FROM menu_categories WHERE id=$1 AND restaurant_id=$2 AND NOT archived FOR SHARE',[category,me.id])
 const old=b.id?await one(c,'SELECT id,image,photo FROM menu_items WHERE id=$1 AND restaurant_id=$2 AND NOT archived FOR UPDATE',[idOf(b.id),me.id]):null
 let image=b.image,photo=null
 if(image==='keep'&&old){image=old.image;photo=old.photo}
 else if(image==='upload'){
  if(typeof b.upload!=='string'||!b.upload.startsWith('data:image/jpeg;base64,'))throw bad('Select a valid photo.')
  photo=Buffer.from(b.upload.slice(23),'base64')
  if(photo.length>1100000||photo.length<32||photo.readUInt16BE(0)!==0xffd8||photo.readUInt16BE(photo.length-2)!==0xffd9)
   throw bad('Please choose a smaller JPEG or PNG photo.')
  image='fh-'+randomUUID()+'.jpg'
 }else if(!pictures.has(image))throw bad('Select a food photo or upload one.')
 const params=[me.id,category,name,description,b.price,b.veg,b.available,prep,image,photo]
 if(old)return one(c,`UPDATE menu_items SET category_id=$2,name=$3,description=$4,price=$5,is_veg=$6,
   is_available=$7,prep_time=$8,image=$9,photo=$10 WHERE restaurant_id=$1 AND id=$11 RETURNING id`,[...params,old.id])
 return one(c,`INSERT INTO menu_items(restaurant_id,category_id,name,description,price,is_veg,is_available,prep_time,image,photo)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,params)
})
owner('/availability',async(c,me,b)=>{
 if(typeof b.available!=='boolean')throw bad('Choose an availability state.')
 return one(c,'UPDATE menu_items SET is_available=$3 WHERE id=$1 AND restaurant_id=$2 AND NOT archived RETURNING id',[idOf(b.id),me.id,b.available])
})
owner('/remove',async(c,me,b)=>one(c,`UPDATE menu_items SET archived=true,is_available=false WHERE id=$1 AND restaurant_id=$2 AND NOT archived RETURNING id`,[idOf(b.id),me.id]))
const steps={placed:['confirmed','cancelled'],confirmed:['preparing','cancelled'],preparing:['out_for_delivery'],out_for_delivery:['delivered']}
owner('/status',async(c,me,b)=>{
 if(!Object.hasOwn(steps,b.from)||!steps[b.from].includes(b.to))throw bad('Invalid order status.')
 return one(c,'UPDATE orders SET order_status=$1 WHERE id=$2 AND restaurant_id=$3 AND order_status=$4 RETURNING order_status',[b.to,idOf(b.id),me.id,b.from])
})
api.get('/purchases',protectedRoute('customer',async(c,me)=>({me,orders:await orderList(c,'customer',me.id)})))
buyer('/cancel',async(c,me,b)=>one(c,`UPDATE orders SET order_status='cancelled' WHERE id=$1 AND customer_id=$2 AND order_status IN ('placed','confirmed') RETURNING id`,[idOf(b.id),me.id]))
// Calculate in integer paise using the current restaurant menu. Ignore browser prices.
async function quote(c,b){
 const restaurant=idOf(b.restaurant)
 await one(c,'SELECT id FROM restaurants WHERE id=$1 AND is_active AND is_approved AND is_verified FOR SHARE',[restaurant])
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>50)throw bad('Choose 1 to 50 different dishes.')
 const ids=b.items.map(i=>idOf(i.id))
 const rows=await get(c,'SELECT id,name,price FROM menu_items WHERE restaurant_id=$1 AND id=ANY($2::int[]) AND is_available AND NOT archived ORDER BY id FOR SHARE',[restaurant,ids])
 if(rows.length!==ids.length)throw bad('The menu changed. Refresh and check your selections.')
 let total=0,discount=0,coupon=null
 for(const item of rows){
  item.qty=idOf(b.items[ids.indexOf(item.id)].qty)
  if(item.qty>20)throw bad('Choose up to 20 of each dish.')
  total+=paise(item.price)*item.qty
 }
 const code=field(b.code||'',40,true).toUpperCase()
 if(code){
  const [offer]=await get(c,'SELECT * FROM coupons WHERE code=$1 AND is_active AND (expires_at IS NULL OR expires_at>now()) FOR SHARE',[code])
  if(!offer)throw bad('Invalid or expired coupon.')
  if(total<paise(offer.min_order))throw bad('This coupon requires a subtotal of ₹'+offer.min_order+'.')
  coupon=offer.id
  discount=Math.min(total,offer.discount_type==='flat'?paise(offer.discount_value):Math.round(total*paise(offer.discount_value)/10000))
 }
 return {restaurant,rows,total:amount(total),fee:'40.00',coupon,discount:amount(discount),due:amount(total+4000-discount)}
}
buyer('/quote',(c,me,b)=>quote(c,b))
buyer('/place',async(c,me,b)=>{
 const address=field(b.address,400),instructions=field(b.instructions||'',300,true)
 if(!/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(b.request))throw bad('Refresh the checkout page.')
 await c.query('SELECT pg_advisory_xact_lock(49206,$1)',[me.id])
 const [previous]=await get(c,'SELECT order_number FROM orders WHERE customer_id=$1 AND request_id=$2',[me.id,b.request])
 if(previous)return previous
 const q=await quote(c,b)
 if(q.due!==b.due)throw bad('Prices changed. Review your total again.')
 const order=await one(c,`INSERT INTO orders(customer_id,restaurant_id,order_number,total_amount,delivery_fee,coupon_id,discount,delivery_address,special_instructions,request_id)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,order_number`,[me.id,q.restaurant,'FH-'+randomUUID().slice(0,8).toUpperCase(),q.total,q.fee,q.coupon,q.discount,address,instructions,b.request])
 for(const item of q.rows)await c.query(`INSERT INTO order_items(order_id,restaurant_id,menu_item_id,item_name,item_price,quantity) VALUES ($1,$2,$3,$4,$5,$6)`,[order.id,q.restaurant,item.id,item.name,item.price,item.qty])
 return order
})
