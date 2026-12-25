'use strict'
const { Pool } = require('pg')
const config = process.env
if (!['localhost','127.0.0.1','::1'].includes(config.PGHOST) ||
    config.PGDATABASE !== 'foodhub_step1' || config.PGUSER !== 'foodhub_app' ||
    !config.PGPASSWORD || config.PGPASSWORD === 'replace_with_your_local_password') {
  throw Error('Check the local foodhub_app connection in .env. See README.md.')
}
const pool = new Pool({ connectionTimeoutMillis: 5000 })
pool.on('error', err => console.error('Database connection lost', err.code))
module.exports = pool
