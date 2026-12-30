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
async function start(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
 browser.on('disconnected',()=>process.exit(1))
 const page=await browser.newPage({viewport,offline:true})
 await page.setContent(grid)
 let busy=false
 http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  const reply=(status,data)=>{res.statusCode=status;res.end(data)}
  if(req.method!=='GET')return reply(405)
  if(req.url==='/healthz')return reply(page.isClosed()?503:200,'calibration')
  if(req.url==='/')return reply(200,'Astra ACC calibration /frame.jpg?x=45&y=84')
  const match=/^\/frame\.jpg\?x=(\d{1,3})&y=(\d{1,3})$/.exec(req.url)
  if(!match)return reply(404)
  const [,x,y]=match.map(Number)
  if(x>=360||y<48||y>=264)return reply(400)
  if(busy)return reply(429)
  busy=true
  try{
   await page.mouse.click(x,y)
   const frame=await page.screenshot({type:'jpeg',quality:75,timeout:5000})
   res.setHeader('Content-Type','image/jpeg')
   reply(200,frame)
  }catch{reply(503)}finally{busy=false}
 }).listen(Number(process.env.PORT||10000),process.env.HOST||'0.0.0.0')
}
start().catch(e=>{console.error(e.message);process.exit(1)})
