const { chromium } = require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=require('path').resolve(__dirname,'../..'),PORT=8541;
const cat=fs.readFileSync(path.join(ROOT,'figures.json'),'utf8');
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
 const f=path.join(ROOT,p);if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}
 const M={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
 r.writeHead(200,{'Content-Type':M[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r);});
const BURST=fs.readFileSync(path.join(ROOT,'images/muscle_burst.webp'));
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x&&!c?' — '+x:''));};
(async()=>{
 await new Promise(r=>srv.listen(PORT,r));
 const b=await chromium.launch();
 for(const w of [390,430,820]){
  const ctx=await b.newContext({viewport:{width:w,height:900},isMobile:true,hasTouch:true});
  // The wordmark is deliberately slow here: its box must already be reserved
  // before the file lands, or the whole sheet gets shoved down when it does.
  // It is a local file now, so it has to be held back separately.
  await ctx.route(/images\/muscle_burst/,async rt=>{await new Promise(r=>setTimeout(r,900));
    return rt.fulfill({status:200,contentType:'image/webp',body:BURST});});
  await ctx.route(/raw\.githubusercontent\.com/,async rt=>{const u=rt.request().url();
    if(/figures\.json/.test(u))return rt.fulfill({status:200,contentType:'application/json; charset=utf-8',body:cat});
    return rt.fulfill({status:200,contentType:'image/png',body:PNG});});
  // real layout-shift accounting, straight from the browser
  await ctx.addInitScript(()=>{window.__cls=0;
    new PerformanceObserver(l=>{for(const e of l.getEntries())
      if(!e.hadRecentInput) window.__cls+=e.value;}).observe({type:'layout-shift',buffered:true});
    window.__gridTop=[];const t0=performance.now();
    const tick=()=>{const g=document.getElementById('grid');
      if(g&&g.children.length) window.__gridTop.push(Math.round(g.getBoundingClientRect().top+window.scrollY));
      if(performance.now()-t0<3200) requestAnimationFrame(tick);};requestAnimationFrame(tick);});
  const pg=await ctx.newPage();
  await pg.goto(`http://localhost:${PORT}/`,{waitUntil:'domcontentloaded'});
  await pg.waitForSelector('.cell',{timeout:12000});await pg.waitForTimeout(250);
  // ── the wordmark's box must exist BEFORE the image does ──
  const pre=await pg.evaluate(()=>{const i=document.querySelector('.masthead img');
    return {h:Math.round(i.getBoundingClientRect().height),complete:i.complete,
            ratio:getComputedStyle(i).aspectRatio};});
  ok(`w${w}: wordmark declares an aspect-ratio`,/\d/.test(pre.ratio)&&pre.ratio!=='auto',pre.ratio);
  await pg.waitForTimeout(1800);
  const g=await pg.evaluate(()=>{
    const img=document.querySelector('.masthead img').getBoundingClientRect();
    const cells=[...document.querySelectorAll('.cell')].map(e=>e.getBoundingClientRect());
    const under=cells.filter(r=>r.top<img.bottom && r.left+r.width/2>img.left && r.left+r.width/2<img.right);
    const cz=Number(getComputedStyle(document.querySelector('.sheet')).zIndex);
    const mz=Number(getComputedStyle(document.querySelector('.masthead')).zIndex);
    return {overlap:under.length?Math.round(img.bottom-under[0].top):0,
            bleed:Math.round(-img.left), onTop:cz>mz,
            fieldSolid:getComputedStyle(document.getElementById('field')).backgroundColor};});
  // ── nothing may move once the art lands ──
  const shift=await pg.evaluate(()=>({cls:+window.__cls.toFixed(4),
    tops:[...new Set(window.__gridTop)],
    doc:document.body.scrollHeight,
    field:Math.round(document.getElementById('field').getBoundingClientRect().height),
    bursts:Math.round(document.getElementById('bursts').getBoundingClientRect().height),
    art:(document.querySelector('#bursts svg')||document.body).getAttribute('viewBox')||''}));
  const drift=Math.max(...shift.tops)-Math.min(...shift.tops);
  console.log(`  ${w}px: logo bleeds ${g.bleed}px | grid overlaps ${g.overlap}px | cells above ${g.onTop} | CLS ${shift.cls} | grid drift ${drift}px`);
  ok(`w${w}: grid does not move when the wordmark loads`,drift===0,`drift ${drift}px through ${shift.tops.join('->')}`);
  ok(`w${w}: layout shift stays negligible`,shift.cls<0.01,`CLS ${shift.cls}`);
  // the art is drawn for one exact page size — a stale drawing gets stretched,
  // or leaves a seam where it stops partway down the sheet
  ok(`w${w}: the art was drawn for this page height`,Math.abs(Number(shift.art.split(' ')[3])-shift.doc)<=2,
     `${shift.art} vs doc ${shift.doc}`);
  ok(`w${w}: burst layer covers the whole sheet`,Math.abs(shift.bursts-shift.doc)<=2,
     `bursts ${shift.bursts}px vs doc ${shift.doc}px`);
  ok(`w${w}: field layer covers the whole sheet`,Math.abs(shift.field-shift.doc)<=2,
     `field ${shift.field}px vs doc ${shift.doc}px`);
  ok(`w${w}: logo bleeds off edge`,g.bleed>0,JSON.stringify(g));
  ok(`w${w}: grid overlaps logo`,g.overlap>0,JSON.stringify(g));
  ok(`w${w}: cells above logo`,g.onTop);
  ok(`w${w}: field solid #633159`,g.fieldSolid==='rgb(99, 49, 89)',g.fieldSolid);
  // ── the art layer must be decoration and nothing else ──
  // .burst.hero once collided with the detail screen's .hero, inheriting a
  // black background, a cream border, aspect-ratio:1/1 and position:relative —
  // a rotated dark square painted across the poster field, which read as an
  // inexplicable seam between two purples.
  const bl=await pg.evaluate(()=>[...document.querySelectorAll('#bursts *')].map(e=>{
    const c=getComputedStyle(e);
    return {tag:e.tagName,bg:c.backgroundColor,bw:parseFloat(c.borderTopWidth)||0};}));
  const opaque=bl.filter(e=>e.bg!=='rgba(0, 0, 0, 0)'&&e.bg!=='transparent');
  const bordered=bl.filter(e=>e.bw>0);
  ok(`w${w}: no burst paints a background`,opaque.length===0,JSON.stringify(opaque.slice(0,2)));
  ok(`w${w}: no burst draws a border`,bordered.length===0,JSON.stringify(bordered.slice(0,2)));
  ok(`w${w}: the art is there and takes no taps`,await pg.evaluate(()=>{
    const s=document.querySelector('#bursts svg');
    return !!s&&s.children.length>3&&getComputedStyle(document.getElementById('bursts')).pointerEvents==='none';}));
  // The scene only exists in the gaps, so they have to be wide enough to see it.
  const gapPc=await pg.evaluate(()=>{const c=[...document.querySelectorAll('.cell')].slice(0,2).map(e=>e.getBoundingClientRect());
    return (c[1].left-c[0].right)/c[0].width;});
  ok(`w${w}: gaps are wide enough to show the art`,gapPc>.15,gapPc.toFixed(3));
  await ctx.close();
 }
 // ── v3.2 poster zoom ─────────────────────────────────────────────────
 // Its own context: the width loop above closes each one as it goes.
 {
  const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await ctx.route(/raw\.githubusercontent\.com/,rt=>{const u=rt.request().url();
    if(/figures\.json/.test(u))return rt.fulfill({status:200,contentType:'application/json; charset=utf-8',body:cat});
    return rt.fulfill({status:200,contentType:'image/png',body:PNG});});
  const pg=await ctx.newPage();
  await pg.goto(`http://localhost:${PORT}/`,{waitUntil:'domcontentloaded'});
  await pg.waitForSelector('.cell',{timeout:12000});await pg.waitForTimeout(1200);
  const colsNow=()=>pg.evaluate(()=>
    getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length);
  const zb=await pg.evaluate(()=>{const b=document.getElementById('zoom');
    return b?{visible:getComputedStyle(b).display!=='none',label:b.textContent.trim(),
              w:Math.round(b.getBoundingClientRect().width)}:null;});
  ok('poster has a zoom button',!!zb&&zb.visible,JSON.stringify(zb));
  if(zb&&zb.visible){
    ok('zoom is a usable tap target',zb.w>=40,zb.w+'px');
    // v3.7: a magnifier showing the ACTION, not the column count. "4" was
    // accurate but did not read as a control.
    const zi=await pg.evaluate(()=>{const b=document.getElementById('zoom');
      return {svg:!!b.querySelector('svg'), dir:b.dataset.dir,
              label:b.getAttribute('aria-label')||'',
              plus:b.querySelectorAll('svg path').length,
              digits:/\d/.test(b.textContent||'')};});
    ok('zoom shows a magnifier icon',zi.svg,'no svg');
    ok('zoom shows no bare number',!zi.digits,'still has digits');
    ok('at 4 across the action is zoom OUT',zi.dir==='out',zi.dir);
    ok('and says so',/zoom out/i.test(zi.label),zi.label);
    ok('narrow default is 4 across',(await colsNow())===4,String(await colsNow()));
    const seq=[];
    for(let i=0;i<4;i++){
      await pg.locator('#zoom').click();await pg.waitForTimeout(320);
      seq.push(await colsNow());
    }
    // 8 and 10 were dropped in v3.3 — too cramped to read on a phone.
    ok('zoom toggles 4 and 6 only',seq.join()==='6,4,6,4',seq.join());
    // the icon must FLIP when the state does
    await pg.locator('#zoom').click();await pg.waitForTimeout(320);
    const flipped=await pg.evaluate(()=>{const b=document.getElementById('zoom');
      return {dir:b.dataset.dir,label:b.getAttribute('aria-label')||'',
              cols:getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length};});
    ok('at 6 across the action flips to zoom IN',
       flipped.cols!==6||flipped.dir==='in',`${flipped.cols} cols, dir=${flipped.dir}`);
    ok('label flips too',flipped.cols!==6||/zoom in/i.test(flipped.label),flipped.label);
    ok('zoom never goes past 6',Math.max(...seq)<=6,seq.join());
    // sit on the wider step and check the cells still behave
    if((await colsNow())!==6){ await pg.locator('#zoom').click();await pg.waitForTimeout(320); }
    const wide=await pg.evaluate(()=>{
      const cs=[...document.querySelectorAll('.cell')].slice(0,10).map(c=>c.getBoundingClientRect());
      const g=document.getElementById('grid').getBoundingClientRect();
      return {cols:getComputedStyle(document.getElementById('grid')).gridTemplateColumns.split(' ').length,
              minW:Math.min(...cs.map(r=>r.width)),
              over:Math.max(...cs.map(r=>r.right))-g.right,
              ratio:cs[0].height/cs[0].width,
              star:document.querySelector('.cell .star').getBoundingClientRect().width};});
    console.log(`      at ${wide.cols} across: cell ${wide.minW.toFixed(1)}px, star ${wide.star.toFixed(1)}px, ratio ${wide.ratio.toFixed(2)}`);
    ok('cells stay legible at the widest step',wide.minW>=46,wide.minW.toFixed(1)+'px');
    ok('cells stay inside the sheet at max zoom',wide.over<=1,wide.over.toFixed(1)+'px over');
    ok('cells keep their aspect at max zoom',Math.abs(wide.ratio-1.12)<0.08,wide.ratio.toFixed(3));
    ok('star is still visible at max zoom',wide.star>=8,wide.star.toFixed(1)+'px');
    const want=wide.cols;
    await pg.reload({waitUntil:'domcontentloaded'});
    await pg.waitForSelector('.cell');await pg.waitForTimeout(1100);
    ok('zoom choice survives a reload',(await colsNow())===want,`${await colsNow()} vs ${want}`);
    // the burst layer is sized from the document height, which the zoom changes
    const layer=await pg.evaluate(()=>({doc:document.body.scrollHeight,
      bursts:Number(document.querySelector('#bursts svg').getAttribute('viewBox').split(' ')[3])}));
    ok('burst layer still covers the sheet after zooming',Math.abs(layer.bursts-layer.doc)<=2,
       `bursts ${layer.bursts} vs doc ${layer.doc}`);

    // ── the page must SHRINK when the grid does ──
    // The background layers once carried a height set by script, which counted
    // toward the document height it was measured from, so the page could only
    // ever grow: zooming out to a shorter grid left
    // thousands of px of empty field below the last row.
    const gap=async()=>await pg.evaluate(async()=>{
      window.scrollTo({top:document.body.scrollHeight,behavior:'instant'});
      await new Promise(r=>setTimeout(r,200));
      const cells=document.querySelectorAll('.cell');
      const last=cells[cells.length-1].getBoundingClientRect();
      const bar=document.querySelector('.progress').getBoundingClientRect();
      return {dead:Math.round(document.body.scrollHeight-(last.bottom+scrollY)),
              clear:Math.round(bar.top-last.bottom),
              doc:document.body.scrollHeight};});
    // Start from 4 explicitly, so the direction of the change is known: 4 -> 6
    // is FEWER rows and must make the document shorter.
    if((await colsNow())!==4){ await pg.locator('#zoom').click();await pg.waitForTimeout(400); }
    const at4=await gap();
    await pg.locator('#zoom').click();await pg.waitForTimeout(450);
    const at6=await gap();
    console.log(`      4 across: doc ${at4.doc}, dead ${at4.dead}px, clears bar by ${at4.clear}px`);
    console.log(`      6 across: doc ${at6.doc}, dead ${at6.dead}px, clears bar by ${at6.clear}px`);
    ok('zooming out actually shortens the page',at6.doc<at4.doc-500,`${at4.doc} -> ${at6.doc}`);
    ok('no runaway dead space at 6 across',at6.dead<400,`${at6.dead}px`);
    ok('no runaway dead space at 4 across',at4.dead<400,`${at4.dead}px`);
    // ── the floating progress pill must not sit on the last row ──
    ok('last row clears the pill at 6 across',at6.clear>=12,`${at6.clear}px`);
    ok('last row clears the pill at 4 across',at4.clear>=12,`${at4.clear}px`);
  }
  // the zoom control belongs to the poster only
  // Guarded: with no #zoom in the DOM this used to throw inside the timeout, so
  // the promise never resolved and the whole suite died with "promise was
  // garbage collected" instead of reporting a failure.
  const onList=await pg.evaluate(()=>{
    const lv=document.querySelector('#nav button[data-view="list"]');
    if(lv) lv.click();
    return new Promise(r=>setTimeout(()=>{
      const z=document.getElementById('zoom');
      r(z?getComputedStyle(z).display:'absent');},400));});
  ok('zoom is hidden off the poster',onList==='none',onList);
  await ctx.close();
 }

 await b.close();console.log(`\n=== ${pass} passed, ${fail} failed ===`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
