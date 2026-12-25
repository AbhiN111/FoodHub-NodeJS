'use strict'
const $=id=>document.getElementById(id)
const owner=location.pathname==='/restaurant'
const rid=Number(new URLSearchParams(location.search).get('restaurant'))
$('buyerHome').hidden=owner
const purchase= !owner && Number.isInteger(rid) && rid>0
const labels={placed:'New',confirmed:'Confirmed',preparing:'Preparing',out_for_delivery:'Out for delivery',delivered:'Delivered',cancelled:'Cancelled'}
const flow={placed:['confirmed','Confirm order'],confirmed:['preparing','Start preparing'],preparing:['out_for_delivery','Send for delivery'],out_for_delivery:['delivered','Mark delivered']}
let view=owner?'Menu':purchase?'Order food':'My orders',data,menu,filter='',pending=false,last=0
function money(value){
 const n=Number(value)
 return (n<0?'−':'')+'₹'+Math.abs(n).toLocaleString('en-IN',{maximumFractionDigits:2})
}
function node(tag,text,cls){
 const el=document.createElement(tag)
 if(text!=null)el.textContent=text
 if(cls)el.className=cls
 return el
}
function block(cls,...children){const n=node('div',null,cls);n.append(...children);return n}
function button(label,action,cls){
 const btn=node('button',label,cls)
 btn.type='button'
 btn.onclick=async()=>{if(pending)return;try{await action()}catch(e){note(e.message,true)}}
 return btn
}
function photo(file){const pic=node('img');pic.src='/images/menu/'+encodeURIComponent(file);pic.alt='';return pic}
function note(message='',error=false){$('notice').className=error?'err':'';$('notice').textContent=message}
async function api(url,body){
 const resp=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 const json=await resp.json()
 if(resp.status===403){location.replace('/account');throw Error('Please sign in again.')}
 if(!resp.ok)throw Error(json.error||'Please try again.')
 return json
}
const call=(url,body)=>api('/api/kitchen/'+url,body)
function showModal(title,html,verb,save){
 $('modalTitle').textContent=title;$('fields').innerHTML=html;$('save').textContent=verb;$('formError').textContent=''
 $('editor').onsubmit=async e=>{
  e.preventDefault()
  if(pending)return
  pending=true;$('save').disabled=true
  try{
   const msg=await save(new FormData(e.target))
   $('popup').close()
   await load(msg)
  }catch(err){$('formError').textContent=err.message}
  finally{pending=false;$('save').disabled=false}
 }
 $('popup').showModal()
}
function ask(title,desc,verb,url,payload,msg){
 showModal(title,'<p id="detail"></p>',verb,async()=>{await call(url,payload);return msg})
 $('detail').textContent=desc
}
$('cancel').onclick=$('close').onclick=()=>{if(!pending)$('popup').close()}
$('popup').oncancel=e=>{if(pending)e.preventDefault()}
function category(current){
 showModal(current?'Rename category':'Add category','<label>Category name<input required name="name" maxlength="60" placeholder="Main Course"></label>','Save category',async f=>{
  await call('category',{id:current?.id,name:f.get('name')});filter='';return 'Category saved.'
 })
 $('editor').elements.namedItem('name').value=current?.name||''
}
function categories(){
 const list=block('list')
 list.append(block('row',node('h2','Menu categories'),button('Add category',()=>category(),'primary')))
 for(const cat of data.categories){
  const n=data.items.filter(i=>i.category_id===cat.id).length
  list.append(block('row panel',block('',node('h3',cat.name),node('p',n+' '+(n===1?'dish':'dishes'))),
    block('buttons',button('Rename',()=>category(cat)),button('Remove',()=>ask('Remove category?',cat.name+' can only be removed when empty.','Remove','category',{id:cat.id,remove:true},'Category removed.'),'remove'))))
 }
 if(!data.categories.length)list.append(node('p','Create a category to start adding dishes.'))
 $('body').append(list)
}
async function readImage(file){
 if(!file?.size || !['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024)
  throw Error('Choose a JPG, PNG or WebP up to 5 MB.')
 const img=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const ratio=Math.min(1,1080/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*ratio));canvas.height=Math.max(1,Math.round(img.height*ratio))
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close()
 return canvas.toDataURL('image/jpeg',0.83)
}
function edit(d){
 if(!data.categories.length)return category()
 showModal(d?'Edit dish':'Add dish',`
 <label>Dish name<input required name="name" maxlength="100" placeholder="Paneer Tikka"></label>
 <div class="pair"><label>Category<select required name="category"></select></label><label>Price (₹)<input type="number" required min="0.01" max="99999.99" step=".01" name="price"></label></div>
 <div class="pair"><label>Food type<select name="veg"><option value="yes">Veg</option><option value="no">Non-veg</option></select></label><label>Prep time (minutes)<input type="number" name="prep" required min="1" max="720"></label></div>
 <label>Description (optional)<textarea name="description" rows="2" maxlength="350"></textarea></label>
 <div class="row"><img alt="" id="preview" hidden><label>Dish photo<select name="image" required></select></label></div>
 <label id="upload" hidden>JPG, PNG or WebP · up to 5 MB<input type="file" accept="image/png,image/jpeg,image/webp" name="file"></label>
 <label class="check"><input type="checkbox" name="available"> Available to customers</label>`,'Save dish',async f=>{
   const b=Object.fromEntries(f)
   delete b.file
   b.veg=b.veg==='yes';b.available=f.has('available');b.id=d?.id
   if(b.image==='upload')b.upload=await readImage(f.get('file'))
   await call('dish',b);filter=''
   return d?'Dish updated.':'Dish added.'
 })
 const f=$('editor').elements
 for(const k of ['name','price','description'])f.namedItem(k).value=d?.[k]??''
 for(const cat of data.categories)f.category.add(new Option(cat.name,cat.id))
 f.category.value=String(d?.category_id||Number(filter)||data.categories[0].id)
 f.veg.value=d?.is_veg===false?'no':'yes';f.prep.value=d?.prep_time??20;f.available.checked=d?.is_available??true
 f.image.add(d?new Option('Keep current photo','keep'):new Option('Choose a photo',''))
 f.image.add(new Option('Upload from laptop','upload'))
 for(const file of data.pictures)f.image.add(new Option(file.replace(/_\d+\.png$/,'').replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()),file))
 f.image.onchange=()=>{
  const key=f.image.value
  $('upload').hidden=key!=='upload'
  f.file.required=key==='upload'
  $('preview').hidden=!key||key==='upload'
  if(!$('preview').hidden)$('preview').src=photo(key==='keep'?d.image:key).src
 }
 f.file.onchange=async()=>{
  try{$('preview').src=await readImage(f.file.files[0]);$('preview').hidden=false;$('formError').textContent=''}
  catch(e){$('formError').textContent=e.message;$('preview').hidden=true}
 }
 f.image.onchange()
}
function menuPanel(){
 const choose=node('select')
 choose.setAttribute('aria-label','Filter by category')
 choose.add(new Option('All categories',''))
 for(const cat of data.categories)choose.add(new Option(cat.name,cat.id))
 if(![...choose.options].some(o=>o.value===filter))filter=''
 choose.value=filter;choose.onchange=()=>{filter=choose.value;draw()}
 const tools=block('actions',choose)
 if(data.categories.length)tools.append(button('Add dish',()=>edit(),'primary'))
 $('body').append(block('row toolbar',node('h2','Your menu'),tools))
 const rows=data.items.filter(i=>!filter||String(i.category_id)===filter)
 if(!rows.length){
  const has=data.categories.length>0
  const empty=block('panel empty',node('h2',has?'No dishes here yet':'Create your first menu category'),
   node('p',has?'Add a dish with a price and a photo.':'Start with a category such as Starters or Main Course. You can add dishes after that.'))
  if(!has)empty.append(button('Add category',()=>category(),'primary'))
  $('body').append(empty)
  return
 }
 const grid=block('grid')
 for(const d of rows){
  const tile=node('article',null,'dish')
  const cat=data.categories.find(c=>c.id===d.category_id)
  const tags=block('row',node('p',cat?.name),node('span',d.is_available?'Available':'Unavailable','pill '+(d.is_available?'green':'grey')))
  const pad=block('pad',tags,block('row',node('h3',d.name),node('strong',money(d.price))),node('p',(d.is_veg?'Veg':'Non-veg')+' · '+d.prep_time+' min'))
  if(d.description)pad.append(node('p',d.description,'detail'))
  const footer=node('footer',null,'row')
  const toggle=button(d.is_available?'Hide':'Show',async()=>{
   toggle.disabled=true
   try{await call('availability',{id:d.id,available:!d.is_available});await load(d.is_available?'Hidden from the public menu.':'Available to order.')}
   finally{toggle.disabled=false}
  })
  footer.append(toggle,block('buttons',button('Edit',()=>edit(d)),button('Delete',()=>ask('Remove this dish?',d.name+' will leave your menu. Past orders will keep their original details.','Delete dish','remove',{id:d.id},'Dish removed.'),'remove')))
  tile.append(photo(d.image),pad,footer);grid.append(tile)
 }
 $('body').append(grid)
}
function bill(q){
 const out=block('amount')
 for(const [label,value] of [['Items',q.total],['Delivery',q.fee],['Discount',-Number(q.discount)]])
  out.append(block('row',node('p',label),node('span',money(value))))
 out.append(block('row',node('strong','Total'),node('strong',money(q.due))))
 return out
}
function orders(){
 const history=view==='History'
 const rows=data.orders.filter(o=>!owner||history===['delivered','cancelled'].includes(o.order_status))
 if(!rows.length)return $('body').append(block('panel empty',node('h2',history?'No past orders':'No orders yet'),node('p',owner?'Orders will appear here once customers place them.':'Browse a restaurant and select Order from this menu.')))
 const list=block('list')
 for(const o of rows){
  const s=o.order_status
  const date=new Date(o.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
  const card=block('panel order',block('row',node('h3',o.order_number+' · '+(owner?o.full_name:o.restaurant_name)),node('span',labels[s],'pill '+(s==='delivered'?'green':s==='cancelled'?'grey':''))),node('p',date+' IST · '+(o.payment_method==='cod'?'Cash on delivery':o.payment_method)))
  for(const i of o.items)card.append(block('row',node('b',i.qty+' × '+i.name),node('span',money(i.subtotal))))
  card.append(bill({total:o.total_amount,fee:o.delivery_fee,discount:o.discount,due:o.final_amount}))
  card.append(node('p','Deliver to '+o.delivery_address+(owner&&!history?' · '+o.phone:'')))
  if(o.special_instructions)card.append(node('p',o.special_instructions,'desc'))
  const actions=block('buttons')
  if(['placed','confirmed'].includes(s))actions.append(button('Cancel order',()=>ask('Cancel order?',o.order_number+' will be cancelled.','Confirm cancellation',owner?'status':'cancel',{id:o.id,from:s,to:'cancelled'},'Order cancelled.'),'remove'))
  if(owner&&flow[s]){
   const [to,verb]=flow[s]
   actions.append(button(verb,()=>ask(verb+'?',o.order_number+' · '+money(o.final_amount),verb,'status',{id:o.id,from:s,to},o.order_number+' · '+labels[to]),'primary'))
  }
  card.append(actions);list.append(card)
 }
 $('body').append(list)
}
function checkout(){
 if(!menu?.items.length)return $('body').append(block('panel empty',node('h2','No available dishes'),node('p','Choose a different restaurant from the catalog.')))
 const list=block('panel',node('h2',menu.restaurant)),cart=block('panel cart')
 const cartStore=window.foodhubBasket.open(data.me.id,rid,menu.items)
 const qty=cartStore.values,request=crypto.randomUUID()
 cart.innerHTML=`<h2>Your order</h2>
 <p id="sum">Choose your dishes.</p>
 <label>Delivery address<textarea id="address" maxlength="400" rows="2" required></textarea></label>
 <label>Coupon (optional)<input id="coupon" maxlength="40" placeholder="Enter code"></label>
 <label>Instructions (optional)<input id="instructions" maxlength="300"></label>
 <div id="quote"></div><p>Cash on delivery · ₹40 delivery fee</p><button class="primary" id="pay" disabled>Review total</button><p id="issue" role="alert"></p>`
 $('body').append(block('checkout',list,cart))
 $('address').value=data.me.address||''
 let revision=0,preview=null,placing=false
 function change(){
  preview=null;revision++
  $('quote').replaceChildren()
  $('pay').textContent='Review total'
  $('pay').disabled=!qty.size
  $('issue').textContent=''
  const n=[...qty.values()].reduce((a,b)=>a+b,0)
  $('sum').textContent=n?n+' item'+(n===1?'':'s')+' selected':'Choose your dishes.'
 }
 $('coupon').oninput=change
 for(const item of menu.items){
  const row=block('line',photo(item.image),block('',node('h3',item.name),node('p',item.category+' · '+(item.is_veg?'Veg':'Non-veg')),node('b',money(item.price))))
  const count=node('b',String(qty.get(item.id)||0))
  function set(n){
   if(placing)return
   if(n&&!qty.has(item.id)&&qty.size>=50){$('issue').textContent='Choose up to 50 different dishes.';return}
   if(n)qty.set(item.id,n);else qty.delete(item.id)
   cartStore.save()
   count.textContent=n;less.disabled=n===0;more.disabled=n===20
   change()
  }
  const less=button('−',()=>set((qty.get(item.id)||0)-1)),more=button('+',()=>set((qty.get(item.id)||0)+1))
  less.disabled=!qty.has(item.id);more.disabled=qty.get(item.id)===20
  less.setAttribute('aria-label','Remove '+item.name);more.setAttribute('aria-label','Add '+item.name)
  row.append(block('quantity',less,count,more));list.append(row)
 }
 change()
 $('pay').onclick=async()=>{
  const pay=$('pay'),v=revision
  if(!$('address').value.trim()){$('issue').textContent='Enter a delivery address.';$('address').focus();return}
  const payload={restaurant:rid,items:[...qty].map(([id,qty])=>({id,qty})),code:$('coupon').value,address:$('address').value,instructions:$('instructions').value,request}
  pay.disabled=true;$('issue').textContent=''
  try{
   if(!preview){
    const result=await call('quote',payload)
    if(v!==revision||!pay.isConnected)return
    preview=result;$('quote').replaceChildren(bill(result));pay.textContent='Place order · '+money(result.due)
   }else{
    placing=true;pending=true
    const result=await call('place',{...payload,due:preview.due})
    cartStore.clear()
    view='My orders';await load('Order placed · '+result.order_number)
   }
  }catch(e){
   if(pay.isConnected){change();$('issue').textContent=e.message}
  }finally{placing=false;pending=false;pay.disabled=!qty.size}
 }
}
function draw(){
 const tabs=owner?['Menu','Categories','Orders','History']:purchase?['Order food','My orders']:['My orders']
 $('tabs').replaceChildren()
 for(const name of tabs){
  const btn=button(name,async()=>{
   if(name===view)return
   view=name;filter=''
   if(owner||name==='My orders')await load()
   else {note();draw()}
  })
  btn.setAttribute('aria-pressed',view===name)
  $('tabs').append(btn)
 }
 $('body').replaceChildren()
 if(view==='Menu')menuPanel()
 else if(view==='Categories')categories()
 else if(view==='Order food')checkout()
 else orders()
}
async function load(message=''){
 const job=++last
 try{
  const result=await call(owner?'dashboard':'purchases')
  let nextMenu
  if(purchase)nextMenu=await api('/api/restaurants/'+rid+'/menu')
  if(job!==last)return
  data=result;menu=nextMenu
  $('title').textContent=owner?data.me.name:purchase?'Order food':'Your orders'
  document.title=$('title').textContent+' | FoodHub'
  $('subtitle').textContent=owner?[data.me.cuisine_type,data.me.city].filter(Boolean).join(' · '):data.me.name
  if(owner){
   const s=data.stats
   $('stats').hidden=false
   $('stats').replaceChildren()
   for(const [label,value] of [['Active orders',s.active],['Orders today',s.today],['Delivered sales today',money(s.sales)],['Total delivered sales',money(s.lifetime)]]){
    const metric=node('div',label,'stat');metric.append(node('b',value));$('stats').append(metric)
   }
  }
  note(message);draw()
 }catch(e){note(e.message,true)}
}
$('refresh').onclick=()=>{if(!pending)load()}
if(owner)setInterval(()=>{if(!pending&&!document.hidden&&!$('popup').open&&view==='Orders')load()},30000)
load()

window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
