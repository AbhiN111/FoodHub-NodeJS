'use strict'
const $=id=>document.getElementById(id)
const form=$('offer'), fields=form.elements
const states={pending:'Pending',accepted:'Accepted',picked_up:'Picked up',completed:'Completed',cancelled:'Cancelled',all:'All statuses'}
const dateFormat=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})
const when=t=>dateFormat.format(new Date(t))+' IST'
const day=offset=>new Date(Date.now()+19800000+offset*86400000).toISOString().slice(0,10)
let data,ngoMode,busy=false,key=crypto.randomUUID(),view='new'
const node=(tag,txt='',css='')=>{
  const e=document.createElement(tag)
  e.textContent=txt
  e.className=css
  return e
}
async function request(path,body){
  const response=await fetch('/api/donations/'+path,body?{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Please sign in and try again.')
  return result
}
function notice(msg='',error=false){
  $('notice').className=error?'err':''
  $('notice').textContent=msg
  if(msg)window.scrollTo(0,0)
}
async function run(task,formAction=false){
  if(busy)return
  busy=true
  $('formError').textContent=''
  notice()
  const lock=[...document.querySelectorAll('main button:not(:disabled),main input,main textarea,main select:not(:disabled)')]
  lock.forEach(x=>x.disabled=true)
  try{await task()}
  catch(e){
    if(formAction&&!form.hidden)$('formError').textContent=e.message
    else notice(e.message,true)
  }finally{
    lock.forEach(x=>x.disabled=false)
    busy=false
    if(data&&!ngoMode)matchCity()
  }
}
function matchCity(){
  const city=fields.city.value.trim().toLowerCase()
  const choices=data.ngos.filter(n=>n.city.trim().toLowerCase()===city)
  const select=fields.ngo,previous=select.value
  select.replaceChildren(new Option('Automatic assignment','auto'))
  choices.forEach(n=>select.add(new Option(n.ngo_name,n.id)))
  if(choices.some(n=>String(n.id)===previous))select.value=previous
  select.disabled=$('create').disabled=!choices.length
  $('hint').textContent=!choices.length?'Enter a city with an approved NGO. Check the spelling or refresh after approval.':
    select.value==='auto'?'FoodHub will choose an approved NGO in this city with the fewest open requests.':
    'This NGO will see the request in its FoodHub dashboard.'
}
function prepare(){
  const m=data.me
  fields.food.replaceChildren(...data.types.map(t=>new Option(t,t)))
  fields.city.value=m.city||''
  fields.address.value=m.address||''
  fields.date.min=day(0)
  fields.date.value=day(1)
  fields.time.value=''
  $('donor').textContent=m.name
  $('contact').textContent=m.phone+' · '+m.email
  matchCity()
}
function setView(next){
  view=next
  if(!ngoMode)history.replaceState(null,'',view==='history'?'/donate?view=history':'/donate')
  $('history').hidden=view!=='history'
  form.hidden=view!=='new'
  for(const button of $('tabs').children)button.setAttribute('aria-pressed',String(button.dataset.view===next))
  render()
}
function init(){
  const m=data.me
  ngoMode=m.role==='ngo'
  $('title').textContent=ngoMode?m.name:'Donate food'
  $('subtitle').textContent=ngoMode?'NGO dashboard · '+m.city+' · Pickup times in IST':m.name+' · Offer surplus food to an approved local NGO.'
  $('listTitle').textContent=ngoMode?'Pickup requests':'My donations'
  $('stats').hidden=!ngoMode
  $('tabs').hidden=ngoMode
  $('filter').replaceChildren(...Object.entries(states).map(([k,v])=>new Option(v,k)))
  $('filter').value=ngoMode?'pending':'all'
  if(!ngoMode){
    if(m.role==='restaurant'){
      $('home').textContent='Restaurant dashboard'
      $('home').href='/restaurant'
    }
    prepare()
    for(const [id,text] of [['new','New donation'],['history','My donations']]){
      const btn=node('button',text)
      btn.dataset.view=id
      btn.onclick=()=>{notice();setView(id)}
      $('tabs').append(btn)
    }
  }
  setView(ngoMode||new URLSearchParams(location.search).get('view')==='history'?'history':'new')
}
async function refresh(){
  const next=await request('overview')
  if(data&&(data.me.role!==next.me.role||data.me.id!==next.me.id))return location.reload()
  const first=!data
  data=next
  if(first)init()
  else render()
}
function render(){
  if(view!=='history')return
  const rows=data.rows
  if(ngoMode){
    const count=s=>rows.filter(r=>r.status===s).length
    const stats=[['Pending',count('pending')],['Active pickups',count('accepted')+count('picked_up')],
      ['Completed',count('completed')],['Servings completed (est.)',rows.reduce((n,r)=>n+(r.status==='completed'?Number(r.serves_people):0),0)]]
    $('stats').replaceChildren(...stats.map(([label,value])=>{
      const box=node('div',label,'stat')
      box.append(node('b',value))
      return box
    }))
  }
  const list=rows.filter(r=>$('filter').value==='all'||$('filter').value===r.status)
  $('cards').replaceChildren(...list.map(card))
  if(!list.length){
    const empty=node('div','','panel empty')
    empty.append(node('h3',rows.length?'No requests with this status':ngoMode?'No pickup requests yet':'No donations yet'),
      node('p',rows.length?'Choose All statuses to see the other requests.':ngoMode?'New donations assigned to your NGO will appear here.':'Choose New donation to offer your first pickup.'))
    $('cards').append(empty)
  }
}
function card(r){
  const box=node('article','','panel')
  const top=node('div','','row')
  const state=r.status
  const badge=node('span',states[state],'pill '+(state==='completed'?'green':state==='cancelled'?'grey':''))
  top.append(node('h3','#'+r.id+' · '+r.food_type),badge)
  const facts=node('div','','facts')
  function fact(title,line,detail){
    const area=node('div')
    area.append(node('small',title),node('strong',line),node('p',detail))
    facts.append(area)
  }
  fact('Food offered',r.food_quantity,'Estimated servings · '+(r.serves_people??'Unknown'))
  if(ngoMode)fact('Donor',r.donor_name,r.donor_phone)
  else fact('Assigned NGO',r.ngo_name||'Unassigned',r.ngo_active?'Approved NGO':'Currently unavailable')
  const place=r.pickup_address.trim().replace(/,+$/, '').trim()
  const hasCity=place.split(',').at(-1).trim().toLowerCase()===r.pickup_city.trim().toLowerCase()
  fact('Pickup',when(r.pickup),hasCity?place:place+', '+r.pickup_city)
  box.append(top,facts)
  if(r.food_description)box.append(node('p',r.food_description,'notes'))
  const footer=node('footer','','row'),actions=node('div','','buttons')
  const stamp=state==='cancelled'?'Cancelled by '+(r.cancelled_by||'request participant'):
    state==='pending'?'Submitted '+when(r.created_at):states[state]+' '+(r[state+'_at']?when(r[state+'_at']):'')
  footer.append(node('small',stamp))
  function action(label,to){
    const btn=node('button',label,to==='cancelled'?'remove':'primary')
    btn.onclick=()=>ask(r,label,to)
    actions.append(btn)
  }
  if(['pending','accepted'].includes(state))action(ngoMode?(state==='pending'?'Decline':'Cancel pickup'):'Cancel donation','cancelled')
  if(ngoMode){
    if(state==='pending')action('Accept','accepted')
    if(state==='accepted')action('Mark picked up','picked_up')
    if(state==='picked_up')action('Mark completed','completed')
  }
  if(actions.childElementCount)footer.append(actions)
  box.append(footer)
  return box
}
function ask(r,label,to){
  const dialog=$('confirm')
  $('question').textContent=label+' · #'+r.id+'?'
  $('detail').textContent=r.food_type+' · '+r.food_quantity+' · '+when(r.pickup)+(to==='cancelled'?'. This closes the request.':'')
  if(['picked_up','completed'].includes(to)&&Date.parse(r.pickup)>Date.now()){
    $('detail').textContent+=' This is earlier than scheduled. Confirm only for an early handoff or a demo.'
  }
  dialog.returnValue=''
  dialog.onclose=()=>{
    if(dialog.returnValue!=='yes')return
    run(async()=>{
      await request('status',{id:r.id,from:r.status,to})
      $('filter').value=to
      await refresh()
      notice('Donation #'+r.id+' · '+states[to])
    })
  }
  dialog.showModal()
}
form.onsubmit=e=>{
  e.preventDefault()
  const body=Object.fromEntries(new FormData(form))
  run(async()=>{
    const saved=await request('create',{...body,key})
    key=crypto.randomUUID()
    form.reset()
    prepare()
    $('filter').value='all'
    setView('history')
    await refresh()
    notice('Donation #'+saved.id+' sent to '+saved.ngo_name+'. Awaiting acceptance.')
  },true)
}
fields.city.oninput=matchCity
fields.ngo.onchange=matchCity
$('refresh').onclick=()=>run(refresh)
$('filter').onchange=render
run(refresh)
