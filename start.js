'use strict'
const pool = require('./db')
const check = require('./database/check')
const site = require('./auth/app')
const admin = require('./admin/app')
const {once} = require('node:events')
const servers = []
async function listen(app,port) {
  const server=app.listen(port,'127.0.0.1')
  servers.push(server)
  await once(server,'listening')
}
async function start(){
  const sitePort=Number(process.env.PORT||3000)
  const adminPort=Number(process.env.ADMIN_PORT||3001)
  if(sitePort===adminPort)throw Error('Choose different ports for the site and admin.')
  await check(pool)
  await admin.prepareAdmin()
  await listen(site,sitePort)
  await listen(admin.app,adminPort)
  console.log('FoodHub   http://127.0.0.1:'+sitePort+'/')
  console.log('Admin     http://127.0.0.1:'+adminPort+'/admin')
  console.log(process.env.FOODHUB_MAIL==='smtp'?'OTP delivery by email.':'Local demo. Verification codes appear in this terminal.')
  admin.announceAdmin()
}
start().catch(e=>{
  console.error('Startup stopped.',e.code==='EADDRINUSE'?'Port '+e.port+' is busy. Stop the old server with Ctrl+C.':e.message)
  for(const server of servers)if(server.listening)server.close()
  pool.end().finally(()=>process.exit(1))
})
