'use strict'
const $ = id => document.getElementById(id)
const names = {restaurant:'Restaurant',ngo:'NGO'}
const views = {partners:'Applications',customers:'Customers',orders:'Orders',donations:'Donations',history:'Review history'}
const tables={
 customers:{full_name:'Name',email:'Email',city:'City',orders:'Orders',created_at:'Joined'},
 orders:{order_number:'Order',full_name:'Customer',restaurant_name:'Restaurant',final_amount:'Total',order_status:'Status',created_at:'Placed'},
 donations:{donor_name:'Donor',food_type:'Food',food_quantity:'Quantity',pickup_city:'City',ngo_name:'NGO',status:'Status',created_at:'Submitted'},
 history:{partner_name:'Organisation',role:'Type',decision:'New status',full_name:'Reviewed by',created_at:'Reviewed'}
}
const operations={
 approve:['Approve','This account will be able to sign in. An approved restaurant will also appear in the catalog.'],
 reject:['Reject','The account will remain blocked. You can reopen it later from Rejected.'],
 revoke:['Revoke','This will sign the account out and remove its approval. You can reopen the application later.'],
 reopen:['Reopen','Return this application to Pending. Access stays blocked until you approve it.']
}
const form=$('credentials')
let setup=false,view='partners',data,selected,version=0
function el(tag,text,cls){
 const e=document.createElement(tag)
 if(text!=null)e.textContent=text
 if(cls)e.className=cls
 return e
}
function note(message='',error=false){
 $('notice').textContent=message
 $('notice').className=error?'error':''
}
function fail(e){
 if(e.status===401 && !$('board').hidden){
  version++;data=null;$('content').replaceChildren();$('stats').replaceChildren()
  $('board').hidden=true;$('session').hidden=true
  if($('decision').open)$('decision').close()
  login(false)
 }
 note(e.message,true)
}
async function api(endpoint,body){
 const resp=await fetch('/api/'+endpoint,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const value=await resp.json()
 if(!resp.ok)throw Object.assign(Error(value.error||'Request failed.'),{status:resp.status})
 return value
}
function login(first){
 setup=first
 $('gate').hidden=false
 $('title').textContent=first?'Create your admin account':'Admin sign in'
 $('hint').textContent=first?'Enter the private code from your admin terminal. Choose a new password of at least 12 characters.':'Use your FoodHub administrator email and password.'
 $('enter').textContent=first?'Create admin account':'Sign in'
 for(const key of ['code','name']){
  $(key+'Box').hidden=!first
  form.elements[key].disabled=!first
  form.elements[key].required=first
 }
 form.elements.password.minLength=first?12:1
 form.elements.password.autocomplete=first?'new-password':'current-password'
}
async function init(){
 const state=await api('state')
 note()
 if(!state.admin)return login(state.setup)
 $('gate').hidden=true
 $('identity').textContent=state.admin.full_name
 $('session').hidden=false
 $('board').hidden=false
 await refresh()
}
form.onsubmit=async e=>{
 e.preventDefault()
 $('enter').disabled=true
 try{
  await api(setup?'setup':'login',Object.fromEntries(new FormData(form)))
  form.reset()
  await init()
 }catch(e){fail(e)}finally{$('enter').disabled=false}
}
$('out').onclick=async()=>{try{await api('logout',{});location.replace('/admin')}catch(e){fail(e)}}
$('refresh').onclick=()=>{note();refresh().catch(fail)}
function money(v){return Number(v).toLocaleString('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2})}
function date(v){return new Date(v).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})}
async function refresh(){
 const job=++version
 const result=await api('dashboard')
 if(job!==version)return
 data=result
 const s=data.stats
 $('stats').replaceChildren()
 const stats=[['Awaiting review',data.partners.filter(x=>x.status==='Pending').length],['Customers',s.customers],['Orders today',s.orders],['Delivered sales today',money(s.sales)],['Pending donations',s.waiting]]
 for(const [name,value] of stats){
  const card=el('div',name,'metric')
  card.append(el('b',value))
  $('stats').append(card)
 }
 draw()
}
for(const [key,title] of Object.entries(views)){
 const button=el('button',title)
 button.dataset.key=key
 button.onclick=()=>{note();view=key;$('search').value='';draw()}
 $('tabs').append(button)
}
function ask(row,action){
 selected={role:row.role,id:row.id,revision:row.revision,action}
 const [verb,explanation]=operations[action]
 $('question').textContent=verb+' '+row.name+'?'
 $('description').textContent=explanation
 $('confirm').textContent=verb
 $('decision').showModal()
 $('cancel').focus()
}
$('cancel').onclick=()=>$('decision').close()
$('review').onsubmit=async e=>{
 e.preventDefault()
 $('confirm').disabled=true
 try{
  const result=await api('decision',selected)
  $('decision').close()
  note(result.name+' · '+result.status)
  await refresh()
 }catch(e){$('decision').close();fail(e)}finally{$('confirm').disabled=false}
}
function application(row){
 const card=el('article',null,'application')
 const a=el('div'),b=el('div'),c=el('div',null,'buttons')
 a.append(el('span',names[row.role],'kind'),el('span',row.status,'pill '+row.status),el('h3',row.name))
 a.append(el('p',[row.address,row.city].filter(Boolean).join(', ')))
 if(row.detail)a.append(el('p',(row.role==='ngo'?'Registration · ':'Cuisine · ')+row.detail))
 if(row.contact)b.append(el('b',row.contact))
 if(row.email)b.append(el('p',row.email))
 if(row.phone)b.append(el('p',row.phone))
 if(row.email)b.append(el('p','Applied '+date(row.created_at)))
 else b.append(el('p','Catalog sample'))
 const actions={Pending:['reject','approve'],Approved:['revoke'],Rejected:['reopen'],Revoked:['reopen']}
 for(const action of actions[row.status]||[]){
  const button=el('button',operations[action][0],action==='approve'?'primary':action==='reopen'?'':'danger')
  button.onclick=()=>ask(row,action)
  c.append(button)
 }
 card.append(a,b,c)
 return card
}
function draw(){
 if(!data)return
 const partners=view==='partners'
 for(const button of $('tabs').children)button.setAttribute('aria-pressed',button.dataset.key===view)
 $('role').hidden=$('filter').hidden=!partners
 $('sectionTitle').textContent=partners?views[view]:views[view]+' · latest 50'
 const q=$('search').value.trim().toLowerCase()
 const rows=data[view].filter(row=>{
  if(partners && (($('filter').value && row.status!==$('filter').value)||($('role').value && row.role!==$('role').value)))return false
  return !q||Object.values(row).some(v=>String(v??'').toLowerCase().includes(q))
 })
 const content=$('content')
 content.replaceChildren()
 if(!rows.length){
  const message=q?'No matches. Try another search.':partners&&$('filter').value==='Pending'?'No pending applications for this selection.':partners?'No applications match these filters.':'No records yet.'
  content.append(el('p',message,'empty'))
  return
 }
 if(partners){for(const row of rows)content.append(application(row));return}
 const wrapper=el('div',null,'scroll'),table=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody')
 for(const label of Object.values(tables[view]))tr.append(el('th',label))
 head.append(tr)
 for(const row of rows){
  const line=el('tr')
  for(const key of Object.keys(tables[view])){
   const v=row[key]
   line.append(el('td',key==='created_at'?date(v):key==='final_amount'?money(v):key==='role'?names[v]:v??'—'))
  }
  body.append(line)
 }
 table.append(head,body);wrapper.append(table);content.append(wrapper)
}
$('role').onchange=$('filter').onchange=$('search').oninput=draw
init().catch(fail)
