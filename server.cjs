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
async function open(){
 context=await browser.newContext({viewport:{width:360,height:204},acceptDownloads:false,serviceWorkers:'block'})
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
 await page.setContent(grid.replace('72px','52px'))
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
async function start(){
 await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve))
 const {ASTRA_KEY_HASH,...env}=process.env
 browser=await chromium.launch({ignoreDefaultArgs:['--mute-audio'],env:{HOME:env.HOME,PATH:env.PATH,LANG:'C.UTF-8',PULSE_SINK:'astra'},executablePath:env.CHROMIUM_PATH,
  proxy:{server:'http://127.0.0.1:'+proxy.address().port,bypass:'<-loopback>'},
  args:['--autoplay-policy=no-user-gesture-required','--disable-quic','--force-webrtc-ip-handling-policy=disable_non_proxied_udp','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
 browser.on('disconnected',()=>process.exit(1))
 
 setInterval(()=>{if(page&&!busy&&Date.now()-last>300000)clear()},15000)
 http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const reply=(status,data)=>{res.statusCode=status;res.end(data)}
  if(stream&&req.url===stream&&req.method==='GET')return audio(res)
  if(req.url==='/healthz')return reply(browser.isConnected()&&allowed?200:503,'astra-v9')
  if(req.url==='/')return reply(200,'Astra ACC v9 / private browser')
  const match=/^\/frame\.jpg\?x=(\d{1,3})&y=(\d{1,3})$/.exec(req.url)
  if(!match&&(req.url!=='/v9'||req.method!=='POST'))return reply(404)
  if(match&&page)return reply(429)
  if(!match&&(!allowed||digest(req.headers['x-astra']||'')!==allowed))return reply(401)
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
   reply(200,await act(body))
  }catch(e){console.warn('Action failed',e.name);reply(503)}finally{busy=false}
 }).listen(Number(env.PORT||10000),env.HOST||'0.0.0.0')
}
start().catch(e=>{console.error(e.message);process.exit(1)})
