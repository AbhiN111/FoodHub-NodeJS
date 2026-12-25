'use strict'
const $ = id => document.getElementById(id)
const form = $('profile')
const editor = $('editor')
const states = {placed:'New', confirmed:'Confirmed', preparing:'Preparing', out_for_delivery:'Out for delivery',
  delivered:'Delivered', cancelled:'Cancelled', pending:'Pending', accepted:'Accepted', picked_up:'Picked up', completed:'Completed'}
const date = new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})
const money = amount => '₹'+Number(amount).toLocaleString('en-IN',{maximumFractionDigits:2})
let info, saving=false

async function api(path,body) {
  const response = await fetch('/api/customer/'+path, body ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  } : {})
  if(response.status===403)location.replace('/account')
  const data=await response.json()
  if(!response.ok)throw Error(data.error || 'FoodHub could not complete your request.')
  return data
}
function element(tag,text,cls='') {
  const el=document.createElement(tag)
  el.textContent=text
  el.className=cls
  return el
}
function entry(title,line,meta,status,total) {
  const row=element('div','','entry')
  const left=element('div','')
  left.append(element('h3',title),element('p',line),element('p',meta,'meta'))
  const right=element('div','','right')
  const color=['completed','delivered'].includes(status)?'green':status==='cancelled'?'grey':''
  right.append(element('span',states[status]||status,'pill '+color))
  if(total)right.append(element('strong',total))
  row.append(left,right)
  return row
}
function empty(message,label,url) {
  const el=element('div','','empty')
  const link=element('a',label)
  link.href=url
  el.append(element('p',message),link)
  return el
}
function showProfile() {
  $('greeting').textContent='Hello, '+info.name.split(/\s+/)[0]
  for(const field of ['name','email','phone'])$(field).textContent=info[field]
  const address=(info.address||'').trim()
  const city=(info.city||'').trim()
  const parts=address.toLowerCase().split(/[,\n]/).map(s=>s.trim())
  $('address').textContent=address ?
    [address,city&&!parts.includes(city.toLowerCase())?city:''].filter(Boolean).join('\n') :
    [city,'Add an address to prefill checkout.'].filter(Boolean).join('\n')
}
function render() {
  showProfile()
  $('active').textContent=info.stats.active
  $('delivered').textContent=info.stats.delivered
  $('spent').textContent=money(info.stats.spent)
  $('completed').textContent=info.completed
  const orders=info.orders.map(r=>entry(r.restaurant_name,r.items||'Order details',
    r.order_number+' · '+date.format(new Date(r.created_at))+' IST',r.order_status,money(r.final_amount)))
  const donations=info.donations.map(d=>entry(d.food_type,d.ngo_name||'Unassigned',
    '#'+d.id+' · '+d.food_quantity,d.status))
  $('orders').replaceChildren(...orders.length?orders:[empty('Your first order will appear here.','Browse menus →','/')])
  $('donations').replaceChildren(...donations.length?donations:[empty('No donations from this customer account yet.','Donate food →','/donate')])
  $('dashboard').hidden=false
}
function message(text,isError=false){
  $('notice').className=isError?'err':''
  $('notice').textContent=text
}
async function load(){
  $('refresh').disabled=$('edit').disabled=true
  try{
    info=await api('dashboard')
    render()
    message('')
  }catch(e){message(e.message,true)}
  finally{$('refresh').disabled=$('edit').disabled=false}
}
$('refresh').onclick=load
$('edit').onclick=()=>{
  $('formError').textContent=''
  $('verified').value=info.email
  for(const key of ['name','phone','city','address'])form.elements.namedItem(key).value=info[key]||''
  editor.showModal()
}
$('close').onclick=$('cancel').onclick=()=>{if(!saving)editor.close()}
editor.oncancel=e=>{if(saving)e.preventDefault()}
form.onsubmit=async e=>{
  e.preventDefault()
  if(saving)return
  saving=$('save').disabled=true
  $('formError').textContent=''
  try{
    const body=Object.fromEntries(new FormData(form))
    body.version=info.version
    Object.assign(info,await api('profile',body))
    showProfile()
    editor.close()
    message('Profile saved.')
  }catch(error){$('formError').textContent=error.message}
  finally{saving=$('save').disabled=false}
}
load()
