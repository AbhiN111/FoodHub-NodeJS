'use strict'
const express = require('express')
const pool = require('./db')
const app = express()
app.disable('x-powered-by')
app.use(express.static(__dirname + '/public'))

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1 FROM foodhub_demo.restaurants LIMIT 1')
  res.json({ status: 'ok', database: 'connected' })
})

app.get('/api/restaurants', async (req, res) => {
  const search = String(req.query.q || '').trim().slice(0, 100)
  const city = String(req.query.city || '').trim().slice(0, 100)
  const cuisine = String(req.query.cuisine || '').trim().slice(0, 100)
  const result = await pool.query(`
    SELECT r.id, r.restaurant_name, r.city, r.cuisine_type, r.cover_image,
           count(i.id)::int AS item_count
    FROM foodhub_demo.restaurants r
    LEFT JOIN foodhub_demo.menu_items i ON i.restaurant_id=r.id AND i.is_available AND NOT i.archived
    WHERE r.is_approved AND r.is_verified AND r.is_active
      AND (r.restaurant_name ILIKE $1 OR r.cuisine_type ILIKE $1)
      AND ($2 = '' OR lower(r.city) = lower($2)) AND r.cuisine_type ILIKE $3
    GROUP BY r.id ORDER BY r.id`, ['%' + search + '%', city, '%' + cuisine + '%'])
  res.json(result.rows)
})

app.get('/api/restaurants/:id/menu', async (req, res) => {
  const id = req.params.id
  if (!/^[1-9][0-9]{0,9}$/.test(id) || Number(id) > 2147483647) {
    return res.status(400).json({ error: 'Invalid restaurant ID' })
  }
  const result = await pool.query(`
    SELECT r.restaurant_name, i.id, i.name, i.price, i.is_veg, i.image, c.name AS category
    FROM foodhub_demo.restaurants r
    LEFT JOIN foodhub_demo.menu_items i ON i.restaurant_id=r.id AND i.is_available AND NOT i.archived
    LEFT JOIN foodhub_demo.menu_categories c ON c.id=i.category_id
    WHERE r.id=$1 AND r.is_verified AND r.is_approved AND r.is_active
    ORDER BY c.sort_order, i.id`, [id])
  if (!result.rowCount) return res.status(404).json({ error: 'Restaurant unavailable' })
  const items = result.rows.filter(row => row.id).map(({restaurant_name, ...item}) => item)
  res.json({ restaurant: result.rows[0].restaurant_name, items })
})

app.use((err, req, res, next) => {
  console.error('Request failed', err.code)
  res.status(503).json({ error: 'Check PostgreSQL, .env and npm run db:setup.' })
})

module.exports = app
