const $=id=>document.getElementById(id)
let role='customer',screen='login',delivery='',busy=false,email=''
const roles={customer:'Customer',restaurant:'Restaurant',ngo:'NGO'}
function note(message,ok=false){$('notice').textContent=message;$('notice').className=ok?'ok':''}
function link(title,fn,parent='actions'){
 const b=document.createElement('button')
 b.type='button';b.className='link';b.textContent=title;b.onclick=()=>{if(!busy)fn()}
 $(parent).append(b)
 return b
}
async function request(path,data){
 const response=await fetch('/api/auth/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const json=await response.json()
 if(!response.ok)throw Error(json.error||'Please try again.')
 return json
}
function field(name,label,type='text',attrs=''){
 return '<label>'+label+'<input id="'+name+'" name="'+name+'" type="'+type+'" required '+attrs+'></label>'
}
function render(next,me=null){
 screen=next;note('')
 for(const id of ['actions','content','roles'])$(id).replaceChildren()
 const showRole=['login','register','forgot'].includes(screen)
 $('roles').style.display=showRole?'flex':'none'
 if(showRole)for(const [id,label] of Object.entries(roles)){
  const b=link(label,()=>{role=id;render(screen)},'roles')
  b.setAttribute('aria-pressed',id===role);b.className=''
 }
 $('heading').textContent={login:'Welcome back',register:'Create an account',verify:'Verify your account',forgot:'Forgot password?',reset:'Choose a new password',profile:'Your account',pending:'Awaiting approval'}[screen]
 if(screen==='profile'){
  $('content').innerHTML='<p id="profile"></p><a class="primary" href="/">Browse restaurants</a>'
  if(me.role==='customer')link('Customer dashboard',()=>location.assign('/customer'))
  if(me.role==='restaurant') {
    const open=$('content').querySelector('a')
    open.href='/restaurant'
    open.textContent='Restaurant dashboard'
  }
  if(me.role==='customer')link('My orders',()=>location.assign('/order'))
  $('profile').textContent=me.name+' · '+roles[me.role]+' · '+me.email
  if(me.role==='ngo'){
    const open=$('content').querySelector('a')
    open.href='/ngo'
    open.textContent='NGO dashboard'
  }else{
    link('Donate food',()=>location.assign('/donate'))
    link('My donations',()=>location.assign('/donate?view=history'))
  }
  link('Sign out',async()=>{try{await request('logout',{});email='';render('login');note('Signed out.',true)}catch(e){note(e.message)}})
  return
 }
 if(screen==='pending'){
  $('content').textContent='Your email verification step is complete. An admin must approve your '+roles[role]+' account before you can sign in.'
  link('Back to sign in',()=>render('login'));return
 }
 let html=''
 if(screen==='register'){
  html+=field('name',role==='customer'?'Full name':role==='ngo'?'Contact person':'Owner name','text','autocomplete="name"')
  if(role!=='customer')html+=field('organization',roles[role]+' name')
  html+=field('phone','Phone number','tel','autocomplete="tel"')+field('city','City')
  if(role!=='customer')html+=field('address','Address')
  if(role==='restaurant')html+=field('cuisine','Cuisine')
  if(role==='ngo')html+='<label>Registration number (optional)<input name="registration"></label>'
 }
 if(showRole)html+=field('email','Email','email','autocomplete="email"')
 if(['verify','reset'].includes(screen)){
  html+='<div class="info">'+(delivery==='terminal'?'Local demo · Find your six-digit OTP in the VS Code terminal running FoodHub. No email is sent.':'Check your inbox for the six-digit OTP.')+' The code expires in 10 minutes.'+(screen==='reset'?' Only registered accounts receive a code.':'')+'</div>'
  html+=field('code','One-time password','text','inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code"')
 }
 if(screen==='login')html+=field('password','Password','password','autocomplete="current-password"')
 if(['register','reset'].includes(screen)){
  html+=field('password','Password (8–128 characters)','password','minlength="8" maxlength="128" autocomplete="new-password"')+field('confirm','Confirm password','password','autocomplete="new-password"')
 }
 const title={login:'Sign in',register:'Create account',forgot:'Request reset code',reset:'Change password',verify:'Verify code'}[screen]
 $('content').innerHTML='<form id="form">'+html+'<button class="primary" type="submit">'+title+'</button></form>'
 if($('email'))$('email').value=email
 $('form').onsubmit=submit
 if(screen==='login'){
  link('Create account',()=>render('register'));link('Forgot password?',()=>render('forgot'))
 }else{
  link('Back to sign in',()=>render('login'))
  if(!showRole)link('Resend code',async()=>{
   busy=true
   try{await request('resend',{kind:screen==='verify'?'register':'reset'});note('Use the newest code.',true)}catch(e){note(e.message)}finally{busy=false}
  })
 }
}
async function submit(event){
 event.preventDefault()
 if(busy)return
 const form=event.target,data=Object.fromEntries(new FormData(form))
 if(data.email)email=data.email
 const button=form.querySelector('button')
 button.disabled=true;busy=true;note('Please wait…',true)
 try{
  const result=await request(screen,{...data,role})
  if(screen==='register')render('verify')
  else if(screen==='forgot')render('reset')
  else if(screen==='reset'){render('login');note('Password updated. Sign in with your new password.',true)}
  else if(result.pending)render('pending')
  else await init()
  window.scrollTo(0,0)
 }catch(e){note(e.message)}finally{busy=false;button.disabled=false}
}
async function init(){
 const data=await request('me')
 delivery=data.delivery
 const target=new URLSearchParams(location.search).get('continue')
 if(data.user && target==='donate')return location.replace('/donate')
 if(data.user?.role==='customer' && /^[1-9][0-9]{0,9}$/.test(target))return location.replace('/?menu='+target)
 if(data.user){role=data.user.role;render('profile',data.user)}else render('login')
}
init().catch(()=>note('Cannot reach FoodHub. Check that the FoodHub server is running.'))
