const {chromium} = require('playwright')
const http = require('node:http')
const viewport = {width:360,height:264}
const grid = `<!doctype html><style>
body{margin:0;background:#101b27;color:white;font:16px sans-serif}
header{height:48px;line-height:48px;padding-left:12px}
main{display:grid;grid-template-columns:repeat(4,90px)}
button{height:72px;background:#224560;color:white;font:bold 20px sans-serif;border:2px solid #101b27;border-radius:10px}
.active{background:#65ebc3;color:#101b27}
</style><header>ASTRA &nbsp; / &nbsp; Choose a tile</header><main></main>
<script>
for(let n=0;n<12;n++){
const b=document.createElement('button')
b.textContent='ABC'[Math.floor(n/4)]+(1+n%4)
b.onclick=e=>{
document.querySelector('.active')?.classList.remove('active')
b.className='active'
document.querySelector('header').textContent='ASTRA   /   '+b.textContent+'   ('+e.clientX+', '+e.clientY+')'
}
document.querySelector('main').append(b)
}
</script>`
const radioPage=`<!doctype html><meta name="viewport" content="width=device-width">
<style>body{background:#10232d;color:#eef;font:15px sans-serif;margin:12px}a{color:#7decc6}
button{color:white;background:#23527b;border:0;border-radius:6px;padding:8px;margin:2px;min-height:32px}
#list button{width:98%;text-align:left}input{width:170px;height:26px}</style>
<a href="https://radio.garden/">Radio Garden globe</a> &nbsp; <button id="tone">Test tone</button>
<p id="status">Turn Audio on, then select a station.</p>
<form><input placeholder="Station name"><button>Find</button></form>
<div id="list"></div><audio></audio>
<script>
const statusLine=document.querySelector('#status'),player=document.querySelector('audio'),list=document.querySelector('#list')
function add(name,url){
 const b=document.createElement('button')
 b.textContent=name
 b.onclick=async()=>{
  player.src=url
  statusLine.textContent='Tuning...'
  try{await player.play();statusLine.textContent=name}
  catch{statusLine.textContent='Station unavailable. Try another.'}
 }
 list.append(b)
}
function defaults(){
 add('FIP / France','https://icecast.radiofrance.fr/fip-midfi.mp3')
 add('BBC World Service','https://stream.live.vc.bbcmedia.co.uk/bbc_world_service')
}
defaults()
document.querySelector('#tone').onclick=()=>{
 const ctx=new AudioContext(),osc=ctx.createOscillator(),gain=ctx.createGain()
 gain.gain.value=0.1;osc.connect(gain);gain.connect(ctx.destination)
 osc.start();osc.stop(ctx.currentTime+3);osc.onended=()=>ctx.close()
 statusLine.textContent='Playing a three-second test tone'
}
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 statusLine.textContent='Searching Radio Browser...'
 const name=encodeURIComponent(document.querySelector('input').value)
 for(const host of ['de1','fi1']){
  try{
   const r=await fetch('https://'+host+'.api.radio-browser.info/json/stations/search?hidebroken=true&limit=35&reverse=true&order=clickcount&name='+name,{signal:AbortSignal.timeout(6000)})
   const stations=(await r.json()).filter(a=>!Number(a.hls)&&a.url_resolved.startsWith('https://'))
   if(!stations.length)continue
   list.replaceChildren()
   for(const a of stations)add(a.name.slice(0,39),a.url_resolved)
   statusLine.textContent='Radio Browser / choose a station'
   return
  }catch{}
 }
 statusLine.textContent='No results or directory unavailable'
}
</script>`
const net=require('node:net')
const dns=require('node:dns').promises
const crypto=require('node:crypto')
const digest=s=>crypto.createHash('sha256').update(s).digest('hex')
const allowed=process.env.ASTRA_KEY_HASH
const blocked=new net.BlockList()
for(const range of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
 const [ip,n]=range.split('/')
 blocked.addSubnet(ip,Number(n))
}
// Connect to the checked numeric address. Never resolve a second time.
const proxy=http.createServer((req,res)=>res.writeHead(403).end())
proxy.on('connect',async(req,client,head)=>{
 client.on('error',()=>{})
 client.setTimeout(30000,()=>client.destroy())
 try{
  const match=/^([a-z0-9.-]{1,253}):443$/i.exec(req.url)
  if(!match||!match[1].includes('.'))return client.destroy()
  const {address}=await dns.lookup(match[1],{family:4})
  if(!net.isIPv4(address)||blocked.check(address)||client.destroyed)return client.destroy()
  const upstream=net.connect(443,address,()=>{
   client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
   if(head.length)upstream.write(head)
   upstream.pipe(client).pipe(upstream)
  })
  upstream.on('error',()=>client.destroy())
  upstream.on('close',()=>client.destroy())
  client.on('close',()=>upstream.destroy())
 }catch{client.destroy()}
})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let page,cdp,context,last=0,busy=false,browser,cal
const {spawn}=require('node:child_process')
let stream='',encoder
function silence(){
 stream=''
 if(encoder)encoder.kill()
 encoder=null
}
function audio(res){
 if(encoder)encoder.kill()
 const child=encoder=spawn('ffmpeg',['-nostdin','-loglevel','error','-f','pulse','-i','astra.monitor','-ac','1','-ar','24000','-b:a','48k','-f','mp3','pipe:1'])
 res.writeHead(200,{'Content-Type':'audio/mpeg'})
 child.stdout.pipe(res)
 child.on('error',()=>res.end())
 child.stderr.resume()
 res.on('close',()=>{child.kill();if(encoder===child)encoder=null})
}
async function clear(){
 silence()
 const old=context
 context=page=null
 if(old)await old.close().catch(()=>{})
}
async function open(storageState){
 context=await browser.newContext({storageState,deviceScaleFactor:hd?2:1,viewport:{width:360,height:204},acceptDownloads:false,serviceWorkers:'block'})
 context.setDefaultTimeout(5000)
 await context.route('**/*',route=>{
  const u=new URL(route.request().url())
  return (u.protocol==='https:'&&!u.port&&!u.username&&!u.password?route.continue():route.abort()).catch(()=>{})
 })
 page=await context.newPage()
 cdp=await context.newCDPSession(page)
 page.on('crash',()=>page?.close().catch(()=>{}))
 context.on('page',p=>{
  if(p!==page)p.close().catch(()=>{})
 })
 await page.addInitScript(()=>{
  document.addEventListener('click',e=>{
   const a=e.target.closest?.('a[target]')
   if(a)a.target='_self'
  },true)
 })
 if(!storageState)await page.setContent(grid.replace('72px','52px'))
}
async function act(body){
 const [op,x,y,...rest]=body.split('\n'),value=rest.join('\n')
 if(op==='stop'){await clear();return 'Stopped\n'}
 if(op==='mute'){silence();return 'Audio off\n'}
 if(op==='home'||!page||page.isClosed()){await clear();await open()}
 last=Date.now()
 const px=Number(x),py=Number(y)
 if(!Number.isInteger(px)||px<0||px>=360||!Number.isInteger(py)||py<0||py>=204)return 'Bad coordinates\n'
 let note=''
 switch(op){
 case 'audio':silence();stream='/audio/'+crypto.randomBytes(20).toString('hex')+'.mp3';return 'Audio on\n'+stream

 case 'go':{
  let target=value.trim()
  if(/^wiki /i.test(target))target='https://en.wikipedia.org/w/index.php?search='+encodeURIComponent(target.slice(5))
  if(!/^https:\/\//i.test(target)){
   if(/^\w+:/.test(target))return 'HTTPS only\n'
   target=/^[\w.-]+\.[a-z]+([/?#]\S*)?$/i.test(target)?'https://'+target:'https://duckduckgo.com/?q='+encodeURIComponent(target)
  }
  let url
  try{url=new URL(target)}catch{return 'Invalid address\n'}
  if(url.protocol!=='https:'||url.port||url.username||url.password)return 'HTTPS only\n'
  try{
   const r=await page.goto(url.href,{waitUntil:'commit',timeout:19000})
   if(r&&r.status()>=400)note='HTTP '+r.status()+' '
  }catch(e){return (e.message.match(/ERR_[A-Z_]+/)?.[0]||'Navigation timed out')+' / Back\n'}
  break
 }
 case 'radio':
  await page.goto('about:blank')
  await page.setContent(radioPage)
  break
 case 'home':break
 case 'back':await page.goBack({waitUntil:'commit'});break
 case 'next':await page.goForward({waitUntil:'commit'});break
 case 'reload':await page.reload({waitUntil:'commit'});break
 case 'click':await page.mouse.click(px,py);break
 case 'up':case 'down':await page.mouse.move(px,py);await page.mouse.wheel(0,op==='up'?-155:155);break
 case 'type':await page.keyboard.insertText(value);break
 case 'enter':case 'tab':case 'erase':await page.keyboard.press({enter:'Enter',tab:'Tab',erase:'Backspace'}[op]);break
 case 'frame':break
 default:return 'Unknown action\n'
 }
 if(op!=='frame')await sleep(op==='go'?650:240)
 let jpg
 for(const quality of [72,45,24,10]){
  const frame=await Promise.race([
   cdp.send('Page.captureScreenshot',{format:'jpeg',quality,optimizeForSpeed:true}),
   sleep(10000).then(()=>{throw new Error('Screenshot timeout')})
  ])
  jpg=Buffer.from(frame.data,'base64')
  if(jpg.length<=22000)break
 }
 if(jpg.length>22000)return 'Frame too large\n'
 const host=new URL(page.url()).hostname||'Astra'
 return note+host.slice(0,38)+'\n'+jpg.toString('base64')
}
const sharp=require('sharp')
sharp.cache(false)
sharp.concurrency(1)
const Redis=require('ioredis')
const store=new Redis(process.env.ASTRA_STORE,{maxRetriesPerRequest:1,commandTimeout:3500,connectTimeout:4000})
store.on('error',()=>console.warn('Session store unavailable'))
const slot='astra:profile:10'
let secret,mode='',kind='home',lastSaved='',live=0,prompt='',notice='',aim=false,point=[180,102],chunks='',scroll=0
const home=`<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:linear-gradient(130deg,#102440,#15192b);font:13px sans-serif;color:white;padding:22px}
b{color:#74ead0;font-size:23px;letter-spacing:3px}small{float:right;color:#c1cedf;margin-top:8px}
p{color:#b4cfe0;margin:7px 0 17px}main{display:grid;grid-template-columns:1fr 1fr;gap:8px}
button{color:white;border:1px solid #495e77;background:#243b58;border-radius:9px;height:40px;font:bold 13px sans-serif}
</style><small>REMOTE &nbsp; / &nbsp; 10</small><b>ASTRA</b><p>Tap the address bar to search or open a site.</p>
<main><button>DuckDuckGo</button><button>Radio Garden</button><button>Wikipedia</button><button>Web search</button></main>`
function encrypt(value){
 const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',secret,iv)
 return Buffer.concat([iv,c.update(value),c.final(),c.getAuthTag()]).toString('base64')
}
function decrypt(value){
 const b=Buffer.from(value,'base64'),c=crypto.createDecipheriv('aes-256-gcm',secret,b.subarray(0,12))
 c.setAuthTag(b.subarray(-16))
 return JSON.parse(Buffer.concat([c.update(b.subarray(12,-16)),c.final()]))
}
async function save(){
 if(preview)return
 if(mode!=='v10'||!context||!page||page.isClosed())return
 const url=page.url()
 const data={kind,url:kind==='page'&&url.startsWith('https://')?url:'',state:await context.storageState()}
 const raw=JSON.stringify(data)
 if(Buffer.byteLength(raw)>4000000)throw Error('Profile too large')
 const id=digest(raw)
 if(id!==lastSaved){await store.set(slot,encrypt(raw),'EX',2592000);lastSaved=id}
}
async function close10(){
 await clear()
 secret=null;mode='';notice=prompt=chunks=lastSaved='';live=0;aim=false;point=[180,102]
}
async function localScreen(type){
 kind=type
 await page.goto('about:blank')
 await page.setContent(type==='radio'?radioPage:(hd?home.replace('/ &nbsp; 10','/ &nbsp; 11'):home))
}
async function navigate(value){
 let target=value.trim()
 if(!target)return
 if(/^wiki /i.test(target))target='https://en.wikipedia.org/w/index.php?search='+encodeURIComponent(target.slice(5))
 else if(/^web /i.test(target))target='https://wiby.me/?q='+encodeURIComponent(target.slice(4))
 else if(!/^https:\/\//i.test(target)){
  if(/^\w+:/.test(target)){notice='HTTPS addresses only';return}
  target=/^[\w.-]+\.[a-z]+([/?#]\S*)?$/i.test(target)?'https://'+target:'https://duckduckgo.com/?q='+encodeURIComponent(target)
 }
 let u
 try{u=new URL(target)}catch{notice='Invalid address';return}
 if(u.protocol!=='https:'||u.port||u.username||u.password){notice='HTTPS addresses only';return}
 kind='page'
 try{
  const result=await page.goto(u.href,{waitUntil:'commit',timeout:17000})
  if(result&&result.status()>=400)notice='HTTP '+result.status()+'  '+u.hostname
  if(!hd)await sleep(500)
 }catch(e){notice=e.message.match(/ERR_[A-Z_]+/)?.[0]||'Navigation timed out'}
}
async function resume(key){
 if(page&&mode==='v10'&&!page.isClosed())return
 await close10()
 secret=crypto.createHash('sha256').update('Astra profile v10:'+key).digest()
 const packed=preview?null:await store.get(slot)
 const saved=packed?decrypt(packed):{}
 await open(saved.state||{cookies:[],origins:[]})
 mode='v10'
 await localScreen(saved.kind==='radio'?'radio':'home')
 if(saved.url)await navigate(saved.url)
}
function xml(t){return String(t).replace(/[^a-zA-Z0-9 ._:/?%+@=~#-]/g,' ')}
const topButtons=[[0,27,'‹','back'],[27,54,'›','forward'],[54,92,'Home','home'],[92,277,'','address'],[277,318,'Type','type'],[318,360,'Stop','stop']]
const bottomButtons=[[0,34,'Up','up'],[34,76,'Down','down'],[76,116,'Enter','enter'],[116,145,'Del','erase'],[145,179,'Tab','tab'],[179,222,'Radio','radio'],[222,268,'Audio','audio'],[268,311,'Live','live'],[311,360,'More','more']]
const moreButtons=[[0,40,'Aim','aim'],[40,74,'-Y','minus'],[74,108,'+Y','plus'],[108,148,'Click','click'],[148,196,'Frame','frame'],[196,244,'Reload','reload'],[244,310,'Clear data','forget'],[310,360,'Done','more']]
let more=false
async function timedCapture(){
 let id
 try{
  const {cssVisualViewport:vs}=await cdp.send("Page.getLayoutMetrics")
  const result=await Promise.race([cdp.send('Page.captureScreenshot',{format:'jpeg',quality:95,optimizeForSpeed:true,clip:{x:vs.pageX,y:vs.pageY,width:360,height:204,scale:2}}),
    new Promise((_,reject)=>{id=setTimeout(()=>reject(Error('Capture timeout')),3500)})])
  const buf=Buffer.from(result.data,'base64')
  const meta=await sharp(buf).metadata()
  if(meta.width===720&&meta.height===408)return buf
  return page.screenshot({type:'jpeg',quality:95,scale:'device',timeout:4500})
 }finally{clearTimeout(id)}
}
let lastCapture='',cachedFrame=''
async function render10(){
 const label=(hd&&prompt&&draft?draft.slice(-24):notice)|| (prompt?'Enter '+prompt:kind==='home'?'Search or enter URL':kind==='radio'?'Radio':' '+new URL(page.url()).hostname)
 let svg='<svg width="360" height="264" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="264" fill="#101c2a"/>'
 for(const [items,y,h] of [[topButtons,0,24],[more?moreButtons:bottomButtons,228,36]]){
  for(const [a,b,t,id] of items){
   const active=(id==='audio'&&stream)||(id==='live'&&live)||(id==='aim'&&aim)
   const txt=id==='address'?xml(label.slice(0,26)):active?({audio:'Mute',live:'Pause',aim:'Aiming'})[id]:t
   const color=id==='stop'||id==='forget'?'#783748':active?'#12786c':id==='address'?'#354e6a':'#20354b'
   svg+='<rect x="'+(a+1)+'" y="'+(y+2)+'" width="'+(b-a-2)+'" height="'+(h-4)+'" rx="5" fill="'+color+'"/><text x="'+((a+b)/2)+'" y="'+(y+h/2+4)+'" font-family="DejaVu Sans" font-size="'+(id==='address'?10:id==='back'||id==='forward'?19:10)+'" text-anchor="middle" fill="#f3f8ff">'+txt+'</text>'
  }
 }
 svg+='</svg>'
 if(hd){
  if(toolbarKey!==svg){
   const scaled=svg.replace('width="360" height="264"','width="720" height="528" viewBox="0 0 360 264"')
   toolbar=await sharp(Buffer.from(scaled)).removeAlpha().raw().toBuffer()
   toolbarKey=svg
  }
  const shot=await timedCapture()
  const signature=crypto.createHash('sha256').update(shot).update(svg+(aim?point.join(','):'')).digest('hex')
  if(lastCapture===signature)return cachedFrame
  const pixels=await sharp(shot).removeAlpha().raw().toBuffer()
  if(pixels.length!==720*408*3)throw Error('Incorrect capture size')
  const raster=Buffer.from(toolbar)
  pixels.copy(raster,720*48*3)
  const layers=[]
  if(aim)layers.push({input:Buffer.from('<svg width="720" height="528" xmlns="http://www.w3.org/2000/svg"><circle cx="'+2*point[0]+'" cy="'+(point[1]*2+48)+'" r="9" stroke="#fe4c3a" stroke-width="3" fill="none"/></svg>'),left:0,top:0})
  const base=sharp(raster,{raw:{width:720,height:528,channels:3}})
  if(aim)base.composite(layers)
  const start=shot.length<40000?84:shot.length<82000?72:shot.length<140000?54:36
  for(const quality of [start,Math.floor(start*0.68),24,10]){
   const buf=await base.clone().jpeg({quality,optimiseCoding:false}).toBuffer()
   if(buf.length<=46000){
    lastCapture=signature
    cachedFrame=buf.toString('base64')
    return cachedFrame
   }
  }
  throw Error('Image limit')
 }
 let frame
 try{
  frame=await Promise.race([cdp.send('Page.captureScreenshot',{format:'png'}),sleep(9000).then(()=>{throw Error('Slow capture')})])
 }catch{
  const buf=await page.screenshot({type:'png',timeout:7500})
  frame={data:buf.toString('base64')}
 }
 const layers=[{input:Buffer.from(frame.data,'base64'),left:0,top:24}]
 if(aim)layers.push({input:Buffer.from('<svg width="360" height="264" xmlns="http://www.w3.org/2000/svg"><circle cx="'+point[0]+'" cy="'+(point[1]+24)+'" r="5" stroke="#fe4c3a" stroke-width="2" fill="none"/></svg>'),left:0,top:0})
 const base=sharp(Buffer.from(svg)).composite(layers)
 for(const quality of [82,62,40,22,10]){
  const buf=await base.clone().jpeg({quality,mozjpeg:false}).toBuffer()
  if(buf.length<=22000)return buf.toString('base64')
 }
 throw Error('Image limit')
}
async function click10(){
 const [x,y]=point
 if(kind==='home'){
  if(x<22||x>338||y<78||y>166)return
  if(y<122){if(x<180)await navigate('https://duckduckgo.com/');else await localScreen('radio')}
  else if(x<180)await navigate('https://www.wikipedia.org/')
  else prompt='web'
 }else await page.mouse.click(x,y)
}
async function handle10(req,res,body){
 const [op,sx,sy,...parts]=body.split('\n'),x=Number(sx),y=Number(sy)
 const input=parts.join('\n')
 last=Date.now();notice=''
 await resume(req.headers['x-astra'])
 let action=op
 if(op==='tap'){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=360||y<0||y>=264)throw Error('Coordinates')
  prompt=''
  if(y>=24&&y<228){point=[x,y-24];action=aim?'frame':'click'}
  else action=(y<24?topButtons:more?moreButtons:bottomButtons).find(([a,b])=>x>=a&&x<b)[3]
 }
 if(op==='tick')live=Math.max(0,live-1)
 if(action==='stop'){
  await save();await close10();more=false
  res.setHeader('X-Astra-State','closed')
  return ''
 }
 if(action==='text'){
  const dest=prompt;prompt=''
  if(dest==='forget'){
   if(input==='CLEAR'){
    if(!preview)await store.del(slot);await close10();more=false
    await resume(req.headers['x-astra']);notice='Profile cleared'
    res.setHeader('X-Astra-Sound','off')
   }else notice='Clear canceled'
  }else if(dest==='type')await page.keyboard.insertText(input)
  else if(dest==='address'||dest==='web'){
   if(input.startsWith('+')){chunks=(chunks+input.slice(1)).slice(0,2000);prompt=dest;notice='Continue or finish with ='}
   else{const v=input.startsWith('=')?chunks+input.slice(1):input;chunks='';await navigate(dest==='web'?'web '+v:v)}
  }
 }else switch(action){
  case 'address':case 'type':case 'forget':prompt=action;break
  case 'home':await localScreen('home');break
  case 'radio':await localScreen('radio');break
  case 'back':case 'forward':case 'reload':
   if(kind==='page')await page[{back:'goBack',forward:'goForward',reload:'reload'}[action]]({waitUntil:'commit',timeout:12000})
   else if(action==='back')await localScreen('home')
   break
  case 'click':await click10();break
  case 'up':case 'down':{
   const deltaY=action==='down'?155:-155
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:point[0],y:point[1],deltaX:0,deltaY})
   break
  }
  case 'enter':case 'tab':case 'erase':await page.keyboard.press({enter:'Enter',tab:'Tab',erase:'Backspace'}[action]);break
  case 'audio':
   if(stream){silence();res.setHeader('X-Astra-Sound','off')}
   else{stream='/audio/'+crypto.randomBytes(20).toString('hex')+'.mp3';res.setHeader('X-Astra-Sound',stream)}
   break
  case 'aim':aim=!aim;break
  case 'minus':case 'plus':point[1]=Math.max(0,Math.min(203,point[1]+(action==='plus'?3:-3)));break
  case 'more':more=!more;break
  case 'live':live=live?0:180;break
 }
 if(hd)return
 if(!['tick','frame','pair'].includes(action))await sleep(220)
 if(page.url().startsWith('https://'))kind='page'
 if(op!=='tick'||live%10===0)await save()
 if(prompt)res.setHeader('X-Astra-Input',prompt)
 if(live)res.setHeader('X-Astra-Live','yes')
 return render10()
}

const {WebSocketServer}=require('ws')
const sockets=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false})
let hd=false,preview=false,draft='',toolbarKey='',toolbar=null
function upgrade(req,socket,head){
 socket.on('error',()=>{})
 const reject=status=>socket.end('HTTP/1.1 '+status+'\r\nConnection: close\r\n\r\n')
 if(req.url!=='/v11'||req.headers.origin||!process.env.V10_KEY_HASH||
 digest(req.headers['x-astra']||'')!==process.env.V10_KEY_HASH)return reject('401 Unauthorized')
 if(busy)return reject('409 Conflict')
 sockets.handleUpgrade(req,socket,head,ws=>{
  busy=true
  ws.on('error',()=>ws.terminate())
  run11(ws,req).catch(()=>{console.warn('Session interrupted');ws.terminate()})
 })
}
async function run11(ws,req){
 let closed=false,dirty=true,version=0,rendering=false,processing=false
 let next=0,deadline=0,saveAt=0,lastInput=Date.now(),timer,previous='',missed=0
 const queue=[]
 const send=s=>{if(ws.readyState===1)ws.send(s)}
 const meta={setHeader(k,v){
  if(k==='X-Astra-Sound')send('audio '+v)
  if(k==='X-Astra-State'){send('closed');ws.close()}
 }}
 ws.on('close',()=>{closed=true})
 ws.on('message',(data,binary)=>{
  if(binary||queue.length>=96)return ws.close(1008)
  const message=data.toString()
  if(!/^(tap|text|key|frame|pair)\n/.test(message))return
  lastInput=Date.now()
  queue.push(message)
  if(timer)drain()
 })
 async function handle(message){
  const [op,x,y,...rest]=message.split('\n'),value=rest.join('\n')
  if(op==='key'){
   const k=value
   if(!/^(Enter|Backspace|Delete|[a-zA-Z0-9 äöüÄÖÜß])$/u.test(k))return
   if(prompt&&prompt!=='type'){
    if(k==='Enter'){
     const v=draft;draft=''
     await handle10(req,meta,'text\n0\n0\n'+v)
    }else if(k==='Backspace'||k==='Delete')draft=draft.slice(0,-1)
    else if(draft.length<512)draft+=k
   }else{
    prompt=''
    if(k.length===1)await page.keyboard.insertText(k)
    else await page.keyboard.press(k)
   }
  }else{
   if(op==='text'||op==='tap')draft=''
   await handle10(req,meta,message)
  }
  if(page?.url().startsWith('https://'))kind='page'
 }
 async function drain(){
  if(processing||closed)return
  processing=true
  while(queue.length&&!closed){
   const msg=queue.shift()
   version++
   try{await handle(msg)}catch{send('status Page busy - retry')}
   if(!page)break
   send('prompt '+prompt)
   dirty=true
   deadline=Date.now()+1500
   next=Date.now()+35
   if(!saveAt)saveAt=Date.now()+1600
  }
  processing=false
 }
 async function paint(){
  const stamp=version
  rendering=true
  dirty=false
  next=Date.now()+400
  try{
   const jpg=await render10()
   if(version===stamp&&!closed&&ws.bufferedAmount<120000){
    const hash=digest(jpg)
    if(previous!==hash||preview){
     send('image '+jpg)
     previous=hash
    }
    missed=0
   }
  }catch{if(++missed<3)dirty=true;else send('status Frame delayed - tap More then Frame')}
  finally{rendering=false}
 }
 try{
  if(mode==='v10'){await save();await close10()}
  preview=req.headers['x-astra-preview']==='1'
  hd=true;more=false;draft='';last=Date.now()
  await resume(req.headers['x-astra'])
  live=180
  deadline=Date.now()+1500
  timer=setInterval(()=>{
   if(closed)return
   const now=Date.now()
   if(now-lastInput>300000){ws.close();closed=true;return}
   if(now-lastInput>90000&&live){live=0;dirty=true}
   if(processing||!page)return
   if(!rendering&&now>=next&&(dirty||live||now<deadline)&&!(saveAt&&now>=saveAt))paint()
   if(saveAt&&now>=saveAt&&!rendering){
    saveAt=0
    processing=true
    save().catch(()=>send('status Profile save failed')).finally(()=>{processing=false;drain()})
   }
  },20)
  await drain()
  while(!closed&&ws.readyState===1)await sleep(100)
 }finally{
  closed=true
  clearInterval(timer)
  while(processing||rendering)await sleep(25)
  await save().catch(()=>{})
  await close10().catch(()=>{})
  lastCapture=cachedFrame=toolbarKey='';toolbar=null
  hd=preview=busy=more=false
 }
}

async function start(){
 await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve))
 const {ASTRA_KEY_HASH,...env}=process.env
 browser=await chromium.launch({ignoreDefaultArgs:['--mute-audio'],env:{HOME:env.HOME,PATH:env.PATH,LANG:'C.UTF-8',PULSE_SINK:'astra'},executablePath:env.CHROMIUM_PATH,
  proxy:{server:'http://127.0.0.1:'+proxy.address().port,bypass:'<-loopback>'},
  args:['--autoplay-policy=no-user-gesture-required','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
 browser.on('disconnected',()=>process.exit(1))
 
 setInterval(async()=>{
  if(!page||busy||Date.now()-last<300000)return
  busy=true
  try{await save();await close10();more=false}catch{console.warn('Idle save failed')}finally{busy=false}
 },15000)
 http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const reply=(status,data)=>{res.statusCode=status;res.end(data)}
  if(stream&&req.url===stream&&req.method==='GET')return audio(res)
  if(req.url==='/healthz')return reply(browser.isConnected()&&allowed&&process.env.V10_KEY_HASH&&store.status==='ready'?200:503,'astra-v11')
  if(req.url==='/')return reply(200,'Astra ACC v10 / private browser')
  const match=/^\/frame\.jpg\?x=(\d{1,3})&y=(\d{1,3})$/.exec(req.url)
  const modern=req.url==='/v10'
  if(!match&&((!modern&&req.url!=='/v9')||req.method!=='POST'))return reply(404)
  if(match&&page)return reply(429)
  const hash=modern?process.env.V10_KEY_HASH:allowed
  if(!match&&(!hash||digest(req.headers['x-astra']||'')!==hash))return reply(401)
  if(!modern&&mode==='v10')return reply(409)
  if(busy)return reply(429)
  busy=true
  try{
   if(match){
    const [,x,y]=match.map(Number)
    if(x>=360||y<48||y>=264)return reply(400)
    if(!cal){cal=await browser.newPage({viewport,offline:true});await cal.setContent(grid)}
    await cal.mouse.click(x,y)
    res.setHeader('Content-Type','image/jpeg')
    return reply(200,await cal.screenshot({type:'jpeg',quality:75,timeout:5000}))
   }
   if(cal){await cal.close();cal=null}
   req.setTimeout(10000,()=>req.destroy())
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){body+=part;if(body.length>3000)return reply(413)}
   if(modern)reply(200,await handle10(req,res,body))
   else reply(200,await act(body))
  }catch(e){console.warn('Action failed',e.name);reply(503)}finally{busy=false}
 }).on('upgrade',upgrade).listen(Number(env.PORT||10000),env.HOST||'0.0.0.0')
}
start().catch(e=>{console.error(e.message);process.exit(1)})
