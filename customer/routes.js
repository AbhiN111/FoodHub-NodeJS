'use strict'
const express = require('express')
const pool = require('../db')
const router = express.Router()
module.exports = router

const error = (message, http = 400) => Object.assign(new Error(message), {http})
const customer = req => req.session?.user?.role === 'customer' && req.session.user.id
router.get('/customer', (req,res) => {
  if (!customer(req)) return res.redirect('/account')
  res.sendFile(__dirname + '/index.html')
})
for (const file of ['app.js','style.css']) {
  router.get('/customer/' + file, (req,res) => res.sendFile(__dirname + '/' + file))
}

// The existing auth server checks the request origin and sets the session cookie.
router.use('/api/customer', (req,res,next) => {
  if (!customer(req)) throw error('Sign in as a customer to continue.',403)
  next()
}, express.json({limit:'12kb'}))

const profile = 'full_name AS name, email, phone, city, address, xmin::text AS version'
router.get('/api/customer/dashboard', async (req,res) => {
  const id = customer(req)
  // One statement keeps profile, counters and lists on the same database snapshot.
  const {rows} = await pool.query(`
    SELECT ${profile},
      (SELECT json_build_object(
          'active', count(*) FILTER(WHERE order_status NOT IN ('delivered','cancelled')),
          'delivered', count(*) FILTER(WHERE order_status='delivered'),
          'spent', coalesce(sum(final_amount) FILTER(WHERE order_status='delivered'),0))
        FROM foodhub_demo.orders WHERE customer_id=c.id) AS stats,
      (SELECT count(*) FROM foodhub_demo.food_donations
        WHERE customer_id=c.id AND status='completed') AS completed,
      ARRAY(SELECT row_to_json(o) FROM (
          SELECT a.order_number, a.order_status, a.created_at, a.final_amount, r.restaurant_name,
            (SELECT string_agg(i.quantity || ' × ' || i.item_name, ', ' ORDER BY i.id)
             FROM foodhub_demo.order_items i WHERE i.order_id=a.id) AS items
          FROM foodhub_demo.orders a JOIN foodhub_demo.restaurants r ON r.id=a.restaurant_id
          WHERE a.customer_id=c.id ORDER BY a.created_at DESC, a.id DESC LIMIT 5
      ) o) AS orders,
      ARRAY(SELECT row_to_json(d) FROM (
          SELECT f.id::text, f.food_type, f.food_quantity, f.status, n.ngo_name
          FROM foodhub_demo.food_donations f LEFT JOIN foodhub_demo.ngos n ON n.id=f.ngo_id
          WHERE f.customer_id=c.id ORDER BY f.created_at DESC, f.id DESC LIMIT 3
      ) d) AS donations
    FROM foodhub_demo.customers c WHERE c.id=$1 AND c.is_verified`,[id])
  if (!rows.length) throw error('Please sign in again.',403)
  res.json(rows[0])
})

function field(body,key,label,max,optional=false) {
  const value = body[key]
  if (typeof value !== 'string' || value.includes('\0') || value.length > max || (!optional && !value.trim())) {
    throw error('Check the ' + label + ' field.')
  }
  return value.trim()
}
router.post('/api/customer/profile', async (req,res) => {
  const b = req.body || {}
  if (Object.keys(b).some(key => !['name','phone','address','city','version'].includes(key))) {
    throw error('This form only updates your name, phone, city and address.')
  }
  const name = field(b,'name','full name',150)
  const phone = field(b,'phone','phone',20)
  const city = field(b,'city','city',100)
  const address = field(b,'address','address',400,true)
  const version = field(b,'version','profile version',12)
  if (!/^\+?[0-9][0-9 -]{7,18}$/.test(phone) || !/^\d{8,15}$/.test(phone.replace(/\D/g,''))) {
    throw error('Enter a phone number with 8 to 15 digits. Spaces, hyphens and a leading + are allowed.')
  }
  // Refuse a stale form so an edit in another tab cannot be silently overwritten.
  const {rows} = await pool.query(`
    UPDATE foodhub_demo.customers
    SET full_name=$1,phone=$2,city=$3,address=$4
    WHERE id=$5 AND is_verified AND xmin::text=$6
    RETURNING ${profile}`,[name,phone,city,address || null,customer(req),version])
  if (!rows.length) throw error('Your profile changed. Close the form and refresh before editing again.',409)
  res.json(rows[0])
})
