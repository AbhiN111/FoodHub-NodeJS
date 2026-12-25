'use strict'
// Exercise the same routers as npm start on temporary localhost ports.
// No registration, orders, profile writes or demo resets.
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { createServer } = require('node:http')
const pool = require('../db')
const check = require('../database/check')
const servers = []
let home, admin

async function mount(key,load){
  const server=createServer()
  servers.push(server)
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const port=server.address().port
  process.env[key]=String(port)
  server.on('request',load())
  return 'http://127.0.0.1:'+port
}
before(async()=>{
  home=await mount('PORT',()=>require('../auth/app'))
  admin=await mount('ADMIN_PORT',()=>require('../admin/app').app)
})
after(async()=>{
  for(const server of servers)server.close()
  await pool.end()
})
async function read(path,base=home){
  const response=await fetch(base+path)
  assert.equal(response.status,200,path)
  return response.json()
}
test('Database and required columns',async()=>{
  assert.equal(await check(pool),12)
  assert.equal((await read('/api/health')).database,'connected')
})
test('Public and admin assets load',async()=>{
  for(const path of ['/','/account','/account.js','/fh8/catalog.js','/fh8/basket.js','/fh8/mark.svg']){
    assert.equal((await fetch(home+path)).status,200,path)
  }
  assert.equal((await fetch(admin+'/admin')).status,200)
})
test('Restaurant count and available menu photos match the database',async()=>{
  const rows=await read('/api/restaurants')
  const {rows:[expected]}=await pool.query('SELECT count(*)::int AS total FROM foodhub_demo.restaurants WHERE is_verified AND is_active AND is_approved')
  assert.equal(rows.length,expected.total)
  for(const r of rows){
    assert.equal((await fetch(home+'/images/restaurants/'+encodeURIComponent(r.cover_image),{method:'HEAD'})).status,200)
    const menu=await read('/api/restaurants/'+r.id+'/menu')
    assert.equal(menu.restaurant,r.restaurant_name)
    assert.equal(menu.items.length,r.item_count)
    for(const item of menu.items){
      assert.ok(Number(item.price)>0)
      assert.equal((await fetch(home+'/images/menu/'+encodeURIComponent(item.image),{method:'HEAD'})).status,200)
    }
  }
})
test('City filter and invalid menu ID',async()=>{
  const results=await read('/api/restaurants?city=pune')
  assert.ok(results.every(r=>r.city.toLowerCase()==='pune'))
  assert.equal((await fetch(home+'/api/restaurants/bad/menu')).status,400)
})
test('Dashboards require a signed-in account',async()=>{
  for(const path of ['/customer','/restaurant','/ngo','/order','/donate']){
    const r=await fetch(home+path,{redirect:'manual'})
    assert.equal(r.status,302)
    assert.equal(r.headers.get('location'),'/account')
  }
  for(const path of ['/api/kitchen/purchases','/api/kitchen/dashboard','/api/customer/dashboard','/api/donations/overview']){
    assert.equal((await fetch(home+path)).status,403)
  }
  assert.equal((await fetch(admin+'/api/dashboard')).status,401)
})
test('Existing bill totals match the saved line items',async()=>{
  const result=await pool.query(`
    SELECT count(*)::int AS differences FROM foodhub_demo.orders o
    WHERE final_amount <> total_amount + delivery_fee - discount
       OR total_amount IS DISTINCT FROM
          (SELECT sum(subtotal) FROM foodhub_demo.order_items WHERE order_id=o.id)`)
  assert.equal(result.rows[0].differences,0)
})
