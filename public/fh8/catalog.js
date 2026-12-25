'use strict'
const $=id=>document.getElementById(id)
const params=new URLSearchParams(location.search)
const menuId=params.get('menu')
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2})
const icons={
 pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
 compass:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M16 8l-2.5 5.5L8 16l2.5-5.5z',
 bag:'M4 8h16l1 13H3L4 8z M8 10V6a4 4 0 1 1 8 0v4',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 hands:'M13 4C10 0 5 5 13 11 21 5 16 0 13 4z M2 14h5l3-1h4a2 2 0 0 1 0 4h-4m5 0 5-3a1.6 1.6 0 0 1 2 2L14 22 6 20H2z',
 search:'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6',
 sort:'M8 20V4L3 9 M16 4v16l5-5',
 heart:'M12 21C-8 9 6-2 12 6 18-2 32 9 12 21Z',
 right:'M4 12h16m-7-7 7 7-7 7',left:'M20 12H4m7-7-7 7 7 7',arrow:'M5 19 19 5H7m12 0v12',down:'M5 9l7 7 7-7',
 pizza:'M3 21 8 3q10 2 13 13z M7 7q8 1 10 10 M9 14h.1 M12 16h.1',
 bowl:'M2 12h20a10 10 0 0 1-20 0z M5 12a7 6 0 1 1 14 0 M9 2v1m6-1v1',
 pot:'M3 11h18v2a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z M2 8h20 M5 8q7-9 14 0 M12 3V2 M3 13H1m20 0h2'
}
function el(tag,txt='',cls=''){
 const e=document.createElement(tag);e.textContent=txt;e.className=cls;return e
}
function icon(key){
 const i=el('i')
 i.setAttribute('aria-hidden','true')
 i.innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" fill="none" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[key]+'"/></svg>'
 return i
}
for(const i of document.querySelectorAll('[data-icon]'))i.replaceWith(icon(i.dataset.icon))
function button(name,action,label=name){
 const b=el('button',name)
 b.type='button';b.setAttribute('aria-label',label);b.onclick=action
 return b
}
async function get(url){
 const r=await fetch(url)
 if(!r.ok)throw Error('FoodHub could not load the catalog. Check the server, then try again.')
 return r.json()
}
const image=(file,dir='menu')=>'/images/'+dir+'/'+encodeURIComponent(file)
const lower=s=>String(s||'').trim().toLowerCase()
const count=n=>n+(n===1?' dish':' dishes')
let rows,me,saved,storeKey,basket,selected,features=[],index=0,timeout
let choice='',veg=false,onlySaved=false
function notify(text){
 $('toast').textContent=text;$('toast').hidden=false
 clearTimeout(timeout);timeout=setTimeout(()=>$('toast').hidden=true,3000)
}
function saveState(){
 if(menuId)return
 const p=new URLSearchParams()
 for(const [key,val] of Object.entries({city:$('city').value,q:$('query').value,filter:choice,veg:veg?'1':'',saved:onlySaved?'1':'',sort:$('sort').value})){
   if(val)p.set(key,val)
 }
 history.replaceState(null,'','/'+(p.size?'?'+p:''))
}
function menuURL(id){
 const p=new URLSearchParams(location.search)
 p.set('menu',id)
 return '/?'+p
}
function photo(url,label){
 const box=el('div','','photo'),img=el('img')
 img.alt='';img.loading='lazy';img.src=url
 img.onerror=()=>{img.onerror=null;img.src=image('rest_1_cover.png','restaurants')}
 box.append(img)
 if(label)box.append(el('span',label))
 return box
}
function heart(row){
 const b=button('',()=>{
   if(saved.has(row.id))saved.delete(row.id);else saved.add(row.id)
   try{localStorage.setItem(storeKey,JSON.stringify([...saved]))}catch{notify('Saved for this page only. Browser storage is unavailable.')}
   if(onlySaved)render();else update()
 })
 function update(){
   const on=saved.has(row.id)
   b.setAttribute('aria-label',(on?'Unsave ':'Save ')+row.restaurant_name)
   b.setAttribute('aria-pressed',String(on))
 }
 b.className='heart';b.append(icon('heart'));update()
 return b
}
function restaurantCard({row,items,price},q){
 const card=el('article','','card'),link=el('a'),details=el('div','','details')
 link.href=menuURL(row.id)
 const title=el('div','','foot')
 title.append(el('h3',row.restaurant_name),icon('arrow'))
 details.append(title,el('p',row.cuisine_type+' · '+(veg?items.length+(items.length===1?' veg option':' veg options'):count(row.item_count))))
 if(q){
  const item=items.find(it=>lower(it.name).includes(q))
  if(item)details.append(el('p',item.name+' · '+money(item.price),'match'))
 }
 link.append(photo(row.cover,price<Infinity?'From '+money(price):''),details)
 card.append(link,heart(row))
 return card
}
function showTotal(){
 const qty=basket.values
 let n=0,sum=0
 for(const it of selected.items){
   const units=qty.get(it.id)||0
   n+=units;sum+=units*Math.round(Number(it.price)*100)
 }
 $('basket').hidden=!n
 $('summary').textContent=n+(n===1?' item':' items')+' · '+money(sum/100)
}
function dishCard(item){
 const card=el('article','','card meal'),details=el('div','','details')
 const type=el('div',item.is_veg?'Veg':'Non-veg','type')
 type.prepend(el('span','',item.is_veg?'diet':'diet meat'));type.append(el('span','· '+item.category))
 const foot=el('div','','foot')
 foot.append(el('b',money(item.price)))
 if(basket){
   const control=el('div','','stepper')
   function draw(){
     const n=basket.values.get(item.id)||0
     function change(delta){
       if(!n&&basket.values.size>=50)return notify('You can choose up to 50 different dishes.')
       if(n+delta)basket.values.set(item.id,n+delta);else basket.values.delete(item.id)
       if(!basket.save())notify('Storage unavailable. Please select quantities again at checkout.')
       showTotal();draw()
       control.querySelector(delta>0&&n+delta<20?'button:last-child':'button').focus({preventScroll:true})
     }
     const add=button(n?'+':'Add +',()=>change(1),'Add '+item.name)
     add.disabled=n>=20
     if(n)control.replaceChildren(button('−',()=>change(-1),'Remove '+item.name),el('span',n),add)
     else{add.className='add';control.replaceChildren(add)}
   }
   draw();foot.append(control)
 }
 details.append(type,el('h3',item.name),foot)
 card.append(photo(image(item.image)),details)
 return card
}
function feature(){
 const current=features[index]
 $('feature').hidden=!current
 $('switch').hidden=features.length<2
 if(!current){$('featurePhoto').src=image('rest_1_cover.png','restaurants');return}
 const {row,item}=current
 $('featurePhoto').src=image(item.image)
 $('special').href=menuURL(row.id)
 $('special').title='View '+row.restaurant_name
 $('dish').textContent=item.name
 $('featurePrice').textContent=money(item.price)
}
function cityRows(){return rows.filter(r=>!$('city').value||lower(r.city)===lower($('city').value))}
function filters(){
 const list=menuId?selected.items.map(i=>i.category):cityRows().map(r=>r.cuisine_type)
 const names=[...new Set(list.filter(Boolean))]
 if(!names.includes(choice))choice=''
 const buttons=['',...names].map(name=>{
   const b=button(name||'All',()=>{choice=name;render()})
   if(!menuId)b.prepend(icon(!name?'grid':/pizza/i.test(name)?'pizza':/biryani/i.test(name)?'bowl':'pot'))
   b.dataset.choice=name
   return b
 })
 $('choices').replaceChildren(...buttons)
 if(!menuId){
  const local=cityRows()
  features=local.map(row=>({row,item:row.items.find(i=>!veg||i.is_veg)})).filter(f=>f.item).slice(0,6)
  index=0;feature()
 }
}
function render(){
 for(const b of $('choices').children)b.setAttribute('aria-pressed',String(choice===b.dataset.choice))
 $('veg').setAttribute('aria-pressed',String(veg))
 $('saved').setAttribute('aria-pressed',String(onlySaved))
 saveState()
 const q=lower($('query').value),sort=$('sort').value
 let cards
 if(menuId){
   const dishes=selected.items.filter(i=>(!choice||choice===i.category)&&(!veg||i.is_veg))
   if(sort==='price')dishes.sort((a,b)=>a.price-b.price)
   if(sort==='name')dishes.sort((a,b)=>a.name.localeCompare(b.name))
   cards=dishes.map(dishCard)
   $('heading').textContent='Menu'
 }else{
   const matches=[]
   for(const row of cityRows()){
     if(onlySaved&&!saved.has(row.id)||choice&&row.cuisine_type!==choice)continue
     const all=lower(row.restaurant_name+' '+row.cuisine_type).includes(q)
     const items=row.items.filter(it=>(!veg||it.is_veg)&&(all||lower(it.name+' '+it.category).includes(q)))
     if((!all||veg)&&!items.length)continue
     const price=items.reduce((p,i)=>Math.min(p,Number(i.price)),Infinity)
     matches.push({row,items,price})
   }
   if(sort==='price')matches.sort((a,b)=>a.price-b.price)
   if(sort==='name')matches.sort((a,b)=>a.row.restaurant_name.localeCompare(b.row.restaurant_name))
   if(sort==='count')matches.sort((a,b)=>b.row.item_count-a.row.item_count)
   cards=matches.map(m=>restaurantCard(m,q))
   $('heading').textContent=(onlySaved?'Saved restaurants':'Restaurants')+($('city').value?' in '+$('city').value:'')
   feature()
 }
 $('grid').replaceChildren(...cards)
 $('empty').hidden=!!cards.length
 $('emptyTitle').textContent=onlySaved&&!saved.size?'No saved restaurants yet':menuId&&!selected.items.length?'No dishes available':'No matches'
 $('hint').textContent=onlySaved&&!saved.size?'Select the heart on a restaurant to save it in this browser.':menuId&&!selected.items.length?'Check back when this restaurant has added dishes.':'Try another search or clear the filters.'
 $('reset').hidden=!!menuId&&!selected.items.length
}
function bind(){
 $('query').oninput=render
 $('search').onsubmit=e=>{e.preventDefault();render();$('catalog').scrollIntoView({block:'start'})}
 $('sort').onchange=render
 $('saved').onclick=()=>{onlySaved=!onlySaved;render()}
 $('veg').onclick=()=>{veg=!veg;filters();render()}
 $('city').onchange=()=>{choice='';filters();render()}
 $('reset').onclick=()=>{
   veg=onlySaved=false;choice='';$('query').value='';$('sort').value='';filters();render()
 }
 for(const [id,dir] of [['prev',-1],['next',1]])$(id).onclick=()=>{
   index=(index+dir+features.length)%features.length;feature()
 }
}
async function init(){
 const [session,restaurants]=await Promise.all([get('/api/auth/me'),get('/api/restaurants')])
 me=session.user
 if(me){
   $('account').querySelector('span').textContent='My account'
   $('dash').hidden=false
   $('dash').href='/'+me.role
   $('orders').hidden=me.role!=='customer'
   if(me.role==='ngo'){
     $('donate').hidden=true
     $('shareLink').href='/ngo';$('shareLink').firstChild.textContent='View pickups '
     $('share').querySelector('h2').textContent='Manage your pickups'
     $('share').querySelector('p').textContent='Review food donations assigned to your NGO.'
   }
 }else{
   $('donate').href=$('shareLink').href='/account?continue=donate'
 }
 storeKey='fh8.saved.'+(me?me.role+'.'+me.id:'guest')
 saved=new Set()
 try{const stored=JSON.parse(localStorage.getItem(storeKey));if(Array.isArray(stored))saved=new Set(stored.filter(Number.isInteger))}catch{}
 const covers=new Set()
 rows=restaurants
 // The local catalog is small. Fetch only public menu fields, never private account details.
 const menus=await Promise.all(rows.map(async r=>{
   if(!r.item_count||menuId&&String(r.id)!==menuId)return []
   const data=await get('/api/restaurants/'+r.id+'/menu')
   return data.items
 }))
 rows.forEach((r,i)=>{
   r.items=menus[i]
   r.cover=covers.has(r.cover_image)&&r.items.length?image(r.items[0].image):image(r.cover_image,'restaurants')
   covers.add(r.cover_image)
 })
 const sorts=[['','Sort by'],['name','Name A–Z'],['price','Price low to high']]
 if(!menuId)sorts.push(['count','Most dishes'])
 for(const [value,label] of sorts)$('sort').add(new Option(label,value))
 $('location').hidden=!!menuId
 $('menuHead').hidden=!menuId
 $('hero').hidden=!!menuId
 $('saved').hidden=!!menuId
 $('share').hidden=!!menuId
 if(menuId){
   veg=params.get('veg')==='1'
   params.delete('menu')
   $('back').href='/'+(params.size?'?'+params:'')
   selected=rows.find(r=>String(r.id)===menuId)
   if(!selected){$('menuHead').querySelector('.banner').hidden=true;throw Error('This restaurant is no longer available.')}
   $('cover').src=selected.cover
   $('restaurant').textContent=selected.restaurant_name
   document.title=selected.restaurant_name+' | FoodHub'
   $('cuisine').textContent=selected.cuisine_type+' · '+selected.city
   $('info').textContent=count(selected.items.length)
   $('order').hidden=!selected.items.length
   if(me?.role==='customer'){
     $('order').href='/order?restaurant='+selected.id
     $('review').href=$('order').href
     basket=foodhubBasket.open(me.id,selected.id,selected.items)
     showTotal()
   }else if(!me){
     $('order').href='/account?continue='+selected.id
     $('order').textContent='Sign in to order →'
   }else{
     $('order').href='/account'
     $('order').textContent='Switch to a customer account'
   }
 }else{
   const cities=[...new Set(rows.map(r=>r.city.trim()).filter(Boolean))]
   $('city').add(new Option('All cities',''))
   for(const name of cities)$('city').add(new Option(name,name))
   $('city').value=params.has('city')?params.get('city'):cities.find(c=>lower(c)==='pune')||cities[0]||''
   choice=params.get('filter')||''
   $('query').value=(params.get('q')||'').slice(0,100)
   $('sort').value=params.get('sort')||''
   veg=params.get('veg')==='1';onlySaved=params.get('saved')==='1'
   const field=window.matchMedia('(max-width:640px)')
   const hint=()=>$('query').placeholder=field.matches?'Search dishes':'Search restaurants, dishes or cuisines'
   hint();field.addEventListener('change',hint)
 }
 bind();filters();render()
 $('catalog').hidden=false
 $('message').textContent=''
}
init().catch(err=>{
 $('message').textContent=err.message
 $('message').append(button('Try again',()=>location.reload()))
})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
