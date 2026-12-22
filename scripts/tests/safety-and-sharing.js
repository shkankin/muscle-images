// Not losing anyone's collection, working offline, getting in and out of
// screens, and the things people send to each other.
//
// Every block is its own browser context and they run side by side.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS='1';
const { chromium } = require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'../..'),PORT=8641,U=`http://localhost:${PORT}/`;
const M={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
let bump='';            // set to serve sw.js as if a newer release had shipped
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
 fs.readFile(path.join(ROOT,p),(e,d)=>{if(e){r.writeHead(404);r.end();return;}
  if(bump&&p==='/sw.js') d=Buffer.from(String(d).replace(/const VERSION = '[^']*'/,`const VERSION = '${bump}'`));
  r.writeHead(200,{'Content-Type':M[path.extname(p)]||'application/octet-stream','Cache-Control':'no-store'});r.end(d);});});
const cat=fs.readFileSync(path.join(ROOT,'figures.json'),'utf8');
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const CORS={'access-control-allow-origin':'*'};
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x!==''&&!c?' — '+x:''));};
const E=(colors,want=[],o={})=>({owned:colors.length>0,colors,want:want.length>0,want_colors:want,notes:'',ts:1,...o});

(async()=>{
 await new Promise(r=>srv.listen(PORT,r));
 const b=await chromium.launch();
 // sw:true lets the service worker run; everything else blocks it, so its
 // caching can't blur what the page itself is doing.
 const open=async({seed,sw=false,vp={width:390,height:844},phone=true}={})=>{
   const ctx=await b.newContext({viewport:vp,isMobile:phone,hasTouch:phone,serviceWorkers:sw?'allow':'block'});
   await ctx.route(/raw\.githubusercontent\.com/,rt=>/figures\.json/.test(rt.request().url())
     ?rt.fulfill({status:200,contentType:'application/json; charset=utf-8',headers:CORS,body:cat})
     :rt.fulfill({status:200,contentType:'image/png',headers:CORS,body:PNG}));
   const errs=[],pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));
   await pg.addInitScript(()=>{window.__toasts=[];document.addEventListener('DOMContentLoaded',()=>{
     const t=document.getElementById('toast');
     new MutationObserver(()=>{if(t.classList.contains('on')&&window.__toasts.at(-1)!==t.textContent) window.__toasts.push(t.textContent);})
       .observe(t,{attributes:true,childList:true});});});
   await pg.goto(U,{waitUntil:'domcontentloaded'});
   if(seed){await pg.evaluate(s=>localStorage.setItem('muscle-collection',s),JSON.stringify(seed));
     await pg.reload({waitUntil:'domcontentloaded'});}
   await pg.waitForSelector(vp.width>1000?'.lrow':'.cell',{timeout:12000});
   return {ctx,pg,errs};
 };
 const store=pg=>pg.evaluate(()=>JSON.parse(localStorage.getItem('muscle-collection')||'{}'));
 const toasts=pg=>pg.evaluate(()=>window.__toasts.join(' | '));
 const file=(o)=>({name:'x.json',mimeType:'application/json',buffer:Buffer.from(typeof o==='string'?o:JSON.stringify(o))});
 const until=async(f,ms=9000)=>{const t=Date.now();while(Date.now()-t<ms){if(await f()) return true;await new Promise(r=>setTimeout(r,150));}return false;};

 const blocks={
 async import(){
  const mine={'005':E(['Flesh','Red'],[],{notes:'mine'}),'007':E([],['Purple'])};
  const {pg,errs}=await open({seed:mine});
  const before=JSON.stringify(await store(pg));
  await pg.locator('#gear').click();
  for(const [n,f] of [['the catalog file',cat],['a file that is not JSON','hello'],['an empty object','{}'],['a list','[1,2]']]){
    await pg.setInputFiles('#impFile',file(f));await pg.waitForTimeout(150);
    ok(`import refuses ${n}`,JSON.stringify(await store(pg))===before&&/Nothing was changed/.test(await toasts(pg)));
  }
  const theirs={'005':E(['Purple']),'007':E(['Purple']),'009':E(['Flesh','Not a color']),'999':E(['Flesh']),'x':1};
  await pg.setInputFiles('#impFile',file(theirs));await pg.waitForSelector('[data-imp]');
  ok('import asks before touching anything',JSON.stringify(await store(pg))===before);
  ok('and shows both counts',/3 owned.*1 owned/s.test(await pg.locator('#sheetp').textContent()),await pg.locator('#sheetp').textContent());
  await pg.locator('#doneF').click();
  ok('cancel changes nothing',JSON.stringify(await store(pg))===before);
  await pg.waitForTimeout(200);await pg.locator('#gear').click();
  await pg.setInputFiles('#impFile',file(theirs));await pg.locator('[data-imp=merge]').click();
  let s=await store(pg);
  ok('combine keeps colors from both',s['005'].colors.join()==='Flesh,Red,Purple'&&s['005'].notes==='mine',JSON.stringify(s['005']));
  ok('combine: owning a color clears the want',s['007'].colors.join()==='Purple'&&!s['007'].want_colors.length&&s['007'].want===false,JSON.stringify(s['007']));
  ok('unknown figures and colors are dropped',!s['999']&&!s.x&&s['009'].colors.join()==='Flesh',Object.keys(s).join());
  await pg.waitForTimeout(200);await pg.locator('#gear').click();
  await pg.setInputFiles('#impFile',file({'011':E(['Red'])}));await pg.locator('[data-imp=replace]').click();
  ok('replace replaces',Object.keys(await store(pg)).join()==='011');
  ok('import: no script errors',errs.length===0,errs.join());
 },
 async tabs(){
  const {ctx,pg}=await open();
  const p2=await ctx.newPage();await p2.goto(U);await p2.waitForSelector('.cell');
  await pg.locator('.cell[data-cell="001"]').click();
  ok('a second tab picks up the change',await until(()=>p2.locator('.cell[data-cell="001"]').evaluate(e=>e.classList.contains('owned')),3000));
  await p2.locator('.cell[data-cell="002"]').click();
  ok('two open tabs do not overwrite each other',Object.keys(await store(p2)).sort().join()==='001,002',Object.keys(await store(p2)).join());
 },
 async saving(){
  const {pg}=await open();
  await pg.evaluate(()=>{Storage.prototype.setItem=function(){throw new Error('full');};});
  await pg.locator('.cell').first().click();
  ok('a failed save is announced',await until(async()=>/Could not save/.test(await toasts(pg)),2000),await toasts(pg));
 },
 async search(){
  const {pg}=await open({seed:{'001':E(['Flesh'])}});
  await pg.locator('#nav button[data-view=list]').click();
  const nums=async q=>{await pg.fill('#search',q);await pg.waitForTimeout(60);
    return pg.locator('.lrow').evaluateAll(l=>l.map(e=>e.dataset.row));};
  ok('search #80 finds 80',(await nums('#80')).includes('080'));
  ok('search 007 finds only 7',(await nums('007')).join()==='007',(await nums('007')).join());
  ok('search finds Japanese names',(await nums('キン肉マン')).includes('001'));
  ok('a plain number still searches',(await nums('80')).includes('080'));
  await pg.fill('#search','zzzz');await pg.locator('#showAll').click();
  ok('no results offers a way out',(await pg.locator('.lrow').count())===236);
  await pg.locator('#filterBtn').click();await pg.locator('[data-f=scope][data-v=mine]').click();
  ok('scope on its own is not counted as a filter',!/\d/.test(await pg.locator('#filterBtn').textContent()),await pg.locator('#filterBtn').textContent());
 },
 async back(){
  const {pg}=await open({seed:{'001':E(['Flesh'])}});
  const gone=()=>until(async()=>(await pg.locator('#sheetp').count())===0,1500);
  await pg.locator('#gear').click();
  ok('sheets are announced as dialogs',(await pg.locator('#sheetp').getAttribute('role'))==='dialog');
  await pg.keyboard.press('Escape');ok('Escape closes a sheet',await gone());
  await pg.waitForTimeout(200);await pg.locator('#gear').click();await pg.goBack();
  ok('Back closes a sheet and stays in the app',await gone()&&pg.url()===U,pg.url());
  await pg.evaluate(()=>window.scrollTo({top:1500,behavior:'instant'}));
  await pg.locator('#gear').click();await pg.locator('#doneS').click();await pg.waitForTimeout(250);
  ok('closing a sheet leaves the page where it was',Math.abs(await pg.evaluate(()=>scrollY)-1500)<3,await pg.evaluate(()=>scrollY));
  await pg.locator('#nav button[data-view=list]').click();await pg.locator('.lrow').nth(3).click();await pg.goBack();
  ok('Back still closes the detail screen',await until(async()=>(await pg.locator('#detail').count())===0,1500)&&pg.url()===U);
 },
 async poster(){
  const {pg,errs}=await open({seed:{'002':E(['Red','Purple'])}});
  const c=id=>pg.locator(`.cell[data-cell="${id}"]`);
  await c('001').click();
  ok('tap still stars a figure',(await store(pg))['001'].colors.join()==='Flesh');
  ok('tap does not open anything',(await pg.locator('#detail').count())===0);
  ok('the pill names the figure tapped',/#1 /.test(await pg.locator('#pText').textContent()),await pg.locator('#pText').textContent());
  ok('first star explains the hold, once',/Hold any figure/.test(await toasts(pg)));
  await c('002').click();
  ok('tap off clears the colors',(await store(pg))['002'].colors.length===0);
  await c('002').click();
  ok('tap on again restores them',(await store(pg))['002'].colors.join()==='Red,Purple',JSON.stringify((await store(pg))['002']));
  ok('the hint is not repeated',(await toasts(pg)).split('Hold any figure').length===2);
  await pg.locator('#gear').click();
  ok('a message never floats over a sheet',await pg.evaluate(()=>!document.getElementById('toast').classList.contains('on')));
  await pg.locator('#doneS').click();await pg.waitForTimeout(250);
  const box=await c('006').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  await pg.mouse.move(x,y);await pg.mouse.down();await pg.waitForTimeout(650);await pg.mouse.up();
  ok('holding a figure opens its details',(await pg.locator('#detail .dtitle').textContent()).includes('No. 6'));
  ok('and does not star it',!(await store(pg))['006']);
  await pg.locator('[data-chip]').first().click();await pg.goBack();
  ok('a color logged there fills the star',await until(()=>c('006').evaluate(e=>e.classList.contains('owned')),2000));
  await pg.mouse.move(x,y);await pg.mouse.down();await pg.mouse.move(x,y+40);await pg.waitForTimeout(600);await pg.mouse.up();
  ok('dragging is a scroll, not a hold',(await pg.locator('#detail').count())===0);
  await pg.waitForTimeout(400);
  await pg.evaluate(()=>{window.__n=0;new MutationObserver(()=>window.__n++).observe(document.getElementById('bursts'),{childList:true});});
  await pg.setViewportSize({width:390,height:760});await pg.waitForTimeout(500);
  ok('the art is not redrawn when the URL bar moves',(await pg.evaluate(()=>window.__n))===0);
  ok('poster: no script errors',errs.length===0,errs.join());
 },
 async wall(){
  const {pg}=await open({vp:{width:1280,height:900},phone:false});
  await pg.locator('#nav button[data-view=poster]').click();await pg.waitForTimeout(500);
  const g=await pg.evaluate(()=>{
    const R=[...document.querySelectorAll('.cell')].map(e=>e.getBoundingClientRect()),rows={};
    R.forEach(r=>{const k=Math.round(r.top);rows[k]=(rows[k]||0)+1;});
    const im=document.querySelector('.masthead img').getBoundingClientRect();
    // the lettering, not the burst's spikes: those run behind the cells in print too
    const t={l:im.left+im.width*.13,r:im.right-im.width*.13,b:im.top+im.height*.93};
    return {rows:Object.keys(rows).map(Number).sort((a,b)=>a-b).map(k=>rows[k]),
      hit:R.filter(r=>r.right>t.l&&r.left<t.r&&r.top<t.b).length,ratio:R[0].height/R[0].width,
      over:document.documentElement.scrollWidth-innerWidth};});
  ok('desktop steps around the wordmark like the printed sheet',g.rows.slice(0,5).join()==='2,4,6,13,13',g.rows.join());
  ok('no figure covers the lettering',g.hit===0,g.hit);
  ok('cells are square, as printed',Math.abs(g.ratio-1)<.02,g.ratio);
  ok('nothing spills sideways',g.over<=0,g.over);
  // captions sit on the artwork, so measure against the lightest pixel behind them
  const ink=await pg.evaluate(()=>getComputedStyle(document.querySelector('.cell'),'::after').color.match(/\d+/g).map(Number));
  const boxes=await pg.evaluate(()=>[0,1].map(i=>{const r=document.querySelectorAll('.cell')[i].getBoundingClientRect();
    return {x:r.left-6,y:r.bottom+4,width:r.width+12,height:13};}));
  const mask=await pg.addStyleTag({content:'.cell::after{color:transparent!important}'});
  for(const bx of boxes){
    const d=(await pg.screenshot({clip:bx})).toString('base64');
    const cr=await pg.evaluate(async([d,ink])=>{
      const i=new Image();i.src='data:image/png;base64,'+d;await i.decode();
      const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
      const L=q=>{const f=q.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});return .2126*f[0]+.7152*f[1]+.0722*f[2];};
      const a=x.getImageData(0,0,c.width,c.height).data;let hi=0;
      for(let n=0;n<a.length;n+=4) hi=Math.max(hi,L([a[n],a[n+1],a[n+2]]));
      return (L(ink)+.05)/(hi+.05);},[d,ink]);
    ok('poster caption contrast is at least 4.5',cr>=4.5,cr.toFixed(2));
  }
  await mask.evaluate(e=>e.remove());
  for(const w of [1024,1280,1920]){
    await pg.setViewportSize({width:w,height:900});await pg.waitForTimeout(350);
    ok(`corner buttons cover no figure at ${w}px`,await pg.evaluate(()=>{
      const bs=['zoom','gear'].map(i=>document.getElementById(i).getBoundingClientRect());
      return [...document.querySelectorAll('.cell')].slice(0,12).every(c=>{const r=c.getBoundingClientRect();
        return bs.every(k=>k.right<=r.left||k.left>=r.right||k.bottom<=r.top||k.top>=r.bottom);});}));
  }
  await pg.locator('#zoom').click();await pg.waitForTimeout(300);
  ok('desktop zoom goes to 6 and drops the stepped rows',await pg.evaluate(()=>!document.body.classList.contains('wall')
    &&getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length===6));
  await pg.locator('.cell').nth(4).click({button:'right'});
  ok('right-click opens details',(await pg.locator('#detail').count())===1);
 },
 async share(){
  const {pg,errs}=await open({seed:{'001':E(['Flesh']),'002':E(['Flesh']),'003':E([],['Purple'])}});
  await pg.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:async d=>{window.__shared=d;}});});
  await pg.locator('#nav button[data-view=stats]').click();
  await pg.locator('#wantShareBtn').click();
  const t=await pg.evaluate(()=>window.__shared&&window.__shared.text||'');
  ok('want list shares as text with color and class',/#3 .*Purple \(class A\)/.test(t),t);
  ok('and leaves out what you own',!/#1 /.test(t));
  ok('stats says it was never backed up',/Never backed up/.test(await pg.locator('.backup').textContent()));
  const [dl]=await Promise.all([pg.waitForEvent('download'),pg.locator('#expBtn').click()]);
  const back=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
  ok('the backup holds the collection',back['001'].colors.join()==='Flesh'&&Object.keys(back).length===3);
  ok('and the date is remembered',/today/.test(await pg.locator('.backup').textContent()));
  await pg.locator('#shareBtn').click();await pg.waitForSelector('#pshot canvas',{timeout:15000});
  const p=await pg.evaluate(()=>{const c=document.querySelector('#pshot canvas'),x=c.getContext('2d');
    const at=(u,v)=>[...x.getImageData(Math.round(u*c.width/836),Math.round(v*c.height/1284),1,1).data];
    return {w:c.width,label:c.getAttribute('aria-label'),owned:at(30,60),not:at(30,118),fire:at(10,1275)};});
  ok('the poster picture is built and readable',p.w>1000&&/2 of 236/.test(p.label),JSON.stringify(p));
  ok('found figures are framed in gold, others are not',p.owned[0]>230&&p.owned[1]>190&&p.not[0]<160,JSON.stringify(p));
  ok('the artwork made it in',p.fire[0]>200&&p.fire[2]<120,JSON.stringify(p.fire));
  const [d2]=await Promise.all([pg.waitForEvent('download'),pg.locator('#pSave').click()]);
  ok('and it saves as a picture',fs.statSync(await d2.path()).size>40000&&/\.jpg$/.test(d2.suggestedFilename()));
  ok('share: no script errors',errs.length===0,errs.join());
 },
 async fonts(){
  // Fonts land after the stats are on screen. Nothing may re-wrap when they do.
  await Promise.all([320,360,390,412,430].map(async w=>{
    const {ctx,pg}=await open({vp:{width:w,height:900}});
    await ctx.route(/\.woff2/,async r=>{await new Promise(x=>setTimeout(x,1000));await r.continue();});
    await pg.addInitScript(()=>{window.__cls=0;window.__moved=[];new PerformanceObserver(l=>{for(const e of l.getEntries())
      if(!e.hadRecentInput){window.__cls+=e.value;const x=e.sources&&e.sources[0],n=x&&x.node;
        window.__moved.push(`${e.value.toFixed(4)} at ${Math.round(e.startTime)}ms in ${document.body.className}: ${n?(n.id||n.className||n.nodeName):'?'} y${x?Math.round(x.previousRect.y)+'>'+Math.round(x.currentRect.y):''}`);}}).observe({type:'layout-shift',buffered:true});});
    await pg.reload({waitUntil:'domcontentloaded'});await pg.waitForSelector('.cell');
    await pg.evaluate(()=>document.querySelector('#nav button[data-view=stats]').click());
    const at=()=>pg.evaluate(()=>[...document.querySelectorAll('.backup,.backup b')].map(e=>{const r=e.getBoundingClientRect();return [r.top,r.height];}).flat());
    await pg.waitForTimeout(150);const a=await at();
    const early=await pg.evaluate(()=>document.fonts.check('700 14px "Barlow Semi Condensed"'));
    await pg.waitForTimeout(1900);const z=await at(),cls=await pg.evaluate(()=>+window.__cls.toFixed(4));
    ok(`${w}px: stats hold still when fonts arrive late`,!early&&cls<0.01&&a.every((v,i)=>Math.abs(v-z[i])<=2),JSON.stringify({early,cls,a,z,moved:await pg.evaluate(()=>window.__moved)}));
    await ctx.close();
  }));
 },
 async deploytool(){
  const {pg}=await open();await pg.goto(U+'deploy.html');
  await pg.setInputFiles('#file',path.join(ROOT,'images/MUSCLEFigure001f_poster.png'));
  const made=()=>pg.evaluate(async()=>{const e=entries.find(x=>/001f_poster\.webp$/.test(x.path));
    if(!e) return null;const d=(await e.getContent()).content;
    const b=await createImageBitmap(await(await new Response(Uint8Array.from(atob(d),c=>c.charCodeAt(0)))).blob());
    return {type:atob(d).slice(8,12),w:b.width,n:entries.length};});
  await until(async()=>!!(await made()),6000);const m=await made();
  ok('deploying a poster picture brings its small copy along',!!m&&m.type==='WEBP'&&m.w===300&&m.n===2,JSON.stringify(m));
 },
 async offline(){
  const {ctx,pg}=await open({sw:true});
  const kept=()=>pg.evaluate(async()=>(await(await caches.open('muscle-images')).keys()).filter(r=>/f_poster\.webp$/.test(r.url)).length);
  ok('every poster picture gets saved for offline',await until(async()=>(await kept())===236,20000),await kept());
  ok('a first visit is not told to update',!/Update/.test(await toasts(pg)),await toasts(pg));
  ok('saved pictures are readable, not opaque',await pg.evaluate(async()=>{const c=await caches.open('muscle-images');
    return (await(await c.match((await c.keys()).find(r=>/webp/.test(r.url)))).blob()).size>0;}));
  // the other pages must not be answered with the app shell
  const p2=await ctx.newPage();await p2.goto(U+'deploy.html');
  ok('deploy.html is still its own page',await p2.evaluate(()=>!document.getElementById('grid')));await p2.close();
  await ctx.setOffline(true);await ctx.unrouteAll();await ctx.route(/raw\.githubusercontent\.com/,r=>r.abort());
  await pg.reload({waitUntil:'domcontentloaded'});await pg.waitForSelector('.cell');
  ok('names survive going offline',await pg.evaluate(()=>figs[0].aka==='Muscle Man'||!!figs[0].name));
  ok('pictures load offline',await until(()=>pg.evaluate(()=>{const i=document.querySelector('.cell img');return i.complete&&i.naturalWidth>0&&/webp/.test(i.src);}),4000));
  // without the saved catalog, the copy that shipped with the app takes over
  await pg.evaluate(async()=>{const c=await caches.open('muscle-images');for(const r of await c.keys()) if(/json/.test(r.url)) await c.delete(r);});
  await pg.reload({waitUntil:'domcontentloaded'});await pg.waitForSelector('.cell');
  ok('and so does the built-in catalog copy',await pg.evaluate(()=>!!(figs[0].aka||figs[0].name)&&figs[0].colors.length>1));
  await ctx.setOffline(false);bump='99.0';
  await pg.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
  ok('a real update is announced',await until(async()=>/Update ready/.test(await toasts(pg)),8000));
  ok('pictures survive a new release',(await kept())===236,await kept());
  ok('the old shell does not',await pg.evaluate(async()=>(await caches.keys()).filter(k=>/^muscle-v/.test(k)).join()==='muscle-v99.0'),
     await pg.evaluate(async()=>(await caches.keys()).join()));
 }};
 const only=process.argv[2];
 await Promise.all(Object.keys(blocks).filter(k=>!only||k===only).map(k=>blocks[k]().catch(e=>ok(k+' ran to the end',false,e.message.slice(0,300)))));
 await b.close();srv.close();
 console.log(`\n=== ${pass} passed, ${fail} failed ===`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
