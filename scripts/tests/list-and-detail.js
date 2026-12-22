const { chromium } = require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=require('path').resolve(__dirname,'../..'),PORT=8561;
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
            '.woff2':'font/woff2','.png':'image/png','.jpg':'image/jpeg'};
const catRaw=fs.readFileSync(path.join(ROOT,'figures.json'),'utf8');
const cat=catRaw;
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/')p='/index.html';
 const f=path.join(ROOT,p);
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return;}
 r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});
 fs.createReadStream(f).pipe(r);});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
// WCAG contrast helpers, at module scope so every check can reach them —
// declared inline further down they sat in the temporal dead zone for anything
// earlier in the run.
const rgba=t=>{const m=t.match(/[\d.]+/g).map(Number);return[m[0],m[1],m[2],m.length>3?m[3]:1];};
const over=(f,b)=>[0,1,2].map(i=>f[i]*f[3]+b[i]*(1-f[3]));
const lum=c=>{const f=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4);});
  return .2126*f[0]+.7152*f[1]+.0722*f[2];};
const ratio=(a,b)=>{const l1=lum(a),l2=lum(b);return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);};
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log((c?'PASS ':'FAIL ')+n+(x&&!c?' — '+x:''));};
(async()=>{
 await new Promise(r=>srv.listen(PORT,r));
 const b=await chromium.launch();
 const ctx=await b.newContext({viewport:{width:430,height:932},isMobile:true,hasTouch:true});
 await ctx.route(/raw\.githubusercontent\.com/,rt=>{const u=rt.request().url();
   if(/figures\.json/.test(u))return rt.fulfill({status:200,contentType:'application/json; charset=utf-8',body:cat});
   return rt.fulfill({status:200,contentType:'image/png',body:PNG});});
 const pg=await ctx.newPage();const errs=[],csp=[];
 pg.on('pageerror',e=>errs.push(e.message));
 pg.on('console',m=>{const t=m.text(); if(/Content Security Policy|Refused to/i.test(t)) csp.push(t);});
 await pg.goto(`http://localhost:${PORT}/`,{waitUntil:'domcontentloaded'});
 await pg.waitForSelector('.cell',{timeout:12000});await pg.waitForTimeout(1500);

 // 1. poster untouched
 ok('poster still 236 cells',(await pg.locator('.cell').count())===236);
 const pf=await pg.evaluate(()=>getComputedStyle(document.getElementById('field')).backgroundColor);
 ok('poster field still plum',pf==='rgb(99, 49, 89)',pf);
 const posterH=await pg.evaluate(()=>document.body.scrollHeight);

 // 2. LIST: blue field, logo, dots 4-per-row, kana under name
 await pg.locator('#nav button[data-view="list"]').click();await pg.waitForTimeout(800);
 const lf=await pg.evaluate(()=>getComputedStyle(document.getElementById('field')).backgroundColor);
 ok('list field is #06B0FE',lf==='rgb(6, 176, 254)',lf);
 const bodyBg=await pg.evaluate(()=>getComputedStyle(document.body).backgroundColor);
 ok('list body matches',bodyBg==='rgb(6, 176, 254)',bodyBg);
 ok('list logo present',(await pg.locator('.listlogo').count())===1);
 const lg=await pg.locator('.listlogo').evaluate(e=>{const r=e.getBoundingClientRect();
   const tb=document.querySelector('.toolbar').getBoundingClientRect();
   return {w:Math.round(r.width),aboveToolbar:r.bottom<=tb.top+2,visible:r.width>50};});
 ok('logo sits above the toolbar',lg.aboveToolbar&&lg.visible,JSON.stringify(lg));

 // dots: 4 per row
 const dots=await pg.evaluate(()=>{
   const row=[...document.querySelectorAll('.lrow')].find(r=>r.querySelectorAll('.ldots i').length>=5);
   if(!row) return 'none';
   const is=[...row.querySelectorAll('.ldots i')];
   const tops=new Set(is.map(i=>Math.round(i.getBoundingClientRect().top)));
   const firstRow=is.filter(i=>Math.round(i.getBoundingClientRect().top)===Math.min(...tops)).length;
   return {count:is.length, rows:tops.size, perRow:firstRow};});
 ok('dots wrap 4 per row',dots!=='none'&&dots.perRow===4,JSON.stringify(dots));
 ok('dots use 2 rows when >4',dots!=='none'&&dots.rows===2,JSON.stringify(dots));

 // kana below the english name
 const jp=await pg.evaluate(()=>{
   const row=[...document.querySelectorAll('.lrow')].find(r=>r.querySelector('.ljp'));
   if(!row) return 'none';
   const n=row.querySelector('.lname').getBoundingClientRect();
   const j=row.querySelector('.ljp').getBoundingClientRect();
   return {below:j.top>=n.bottom-2, nameW:Math.round(n.width)};});
 ok('kana sits below the english name',jp!=='none'&&jp.below,JSON.stringify(jp));

 // 3. The field layer must not keep a stale inline height from the poster —
 //    that's what left thousands of pixels of dead space below the content.
 const fh=await pg.evaluate(()=>{
   const f=document.getElementById('field');
   return {inline:f.style.height||'(none)',
           rendered:Math.round(f.getBoundingClientRect().height),
           doc:document.body.scrollHeight};});
 ok('field height not stuck at poster size',fh.inline==='(none)',JSON.stringify(fh));
 ok('field covers the page it is on',Math.abs(fh.rendered-fh.doc)<fh.doc*0.25,JSON.stringify(fh));

 // 4. STATS: no huge blank tail
 await pg.locator('#nav button[data-view="stats"]').click();await pg.waitForTimeout(700);
 const sh=await pg.evaluate(()=>{
   const last=document.querySelector('#v-stats .cards:last-of-type');
   return {doc:document.body.scrollHeight,
           contentEnd:Math.round(last.getBoundingClientRect().bottom+window.scrollY)};});
 ok('stats has no dead tail',sh.doc-sh.contentEnd<260,JSON.stringify(sh));

 // 5. DETAIL: flesh back restored
 await pg.locator('#nav button[data-view="list"]').click();await pg.waitForTimeout(600);
 await pg.locator('.lrow[data-row="001"]').click();await pg.waitForTimeout(700);
 const shots=await pg.evaluate(()=>[...document.querySelectorAll('[data-shot]')].map(b=>b.dataset.shot));
 ok('flesh back is in the filmstrip',shots.includes('back'),shots.join(','));
 await pg.locator('[data-shot="back"]').click();await pg.waitForTimeout(400);
 const heroSrc=await pg.locator('.hero img').getAttribute('src');
 ok('back shot loads fbt.jpg',/fbt\.jpg$/.test(heroSrc),heroSrc);

 // 6. swipe steps figures
 const before=await pg.locator('.dtitle b').textContent();
 await pg.evaluate(()=>{
   const d=document.querySelector('.detail');
   const mk=(t,x,y)=>new TouchEvent(t,{bubbles:true,cancelable:true,
     changedTouches:[new Touch({identifier:1,target:d,clientX:x,clientY:y})]});
   d.dispatchEvent(mk('touchstart',330,500));
   d.dispatchEvent(mk('touchend',110,505));
 });
 await pg.waitForTimeout(500);
 const after=await pg.locator('.dtitle b').textContent();
 ok('swipe left goes to next figure',before!==after,`${before} -> ${after}`);
 await pg.evaluate(()=>{
   const d=document.querySelector('.detail');
   const mk=(t,x,y)=>new TouchEvent(t,{bubbles:true,cancelable:true,
     changedTouches:[new Touch({identifier:1,target:d,clientX:x,clientY:y})]});
   d.dispatchEvent(mk('touchstart',110,500));
   d.dispatchEvent(mk('touchend',330,505));
 });
 await pg.waitForTimeout(500);
 ok('swipe right goes back',(await pg.locator('.dtitle b').textContent())===before);

 // vertical swipe must NOT change figure
 const held=await pg.locator('.dtitle b').textContent();
 await pg.evaluate(()=>{
   const d=document.querySelector('.detail');
   const mk=(t,x,y)=>new TouchEvent(t,{bubbles:true,cancelable:true,
     changedTouches:[new Touch({identifier:1,target:d,clientX:x,clientY:y})]});
   d.dispatchEvent(mk('touchstart',220,300));
   d.dispatchEvent(mk('touchend',235,700));
 });
 await pg.waitForTimeout(400);
 ok('vertical scroll is not a swipe',(await pg.locator('.dtitle b').textContent())===held);
 await pg.locator('#dback').click();await pg.waitForTimeout(600);

 // 7. scroll position remembered
 // scroll-behavior:smooth means a bare scrollTo is still animating when the
 // sample below is taken, so yBefore reads short and the exact restore looks
 // wrong. Jump instantly, the way the app's own jumpTo() does.
 await pg.evaluate(()=>{const r=document.documentElement,b=r.style.scrollBehavior;
   r.style.scrollBehavior='auto';window.scrollTo(0,1400);r.style.scrollBehavior=b;});
 await pg.waitForTimeout(400);
 const yBefore=await pg.evaluate(()=>Math.round(window.scrollY));
 const target=await pg.evaluate(()=>{
   const rows=[...document.querySelectorAll('.lrow')];
   const vis=rows.find(r=>{const b=r.getBoundingClientRect();return b.top>60&&b.top<500;});
   if(vis) vis.click();
   return vis?vis.dataset.row:null;});
 await pg.waitForTimeout(700);
 ok('opened a row from mid-list',(await pg.locator('.detail').count())===1,String(target));
 await pg.locator('#dback').click();await pg.waitForTimeout(900);
 const yAfter=await pg.evaluate(()=>Math.round(window.scrollY));
 ok('returns to the same scroll spot',Math.abs(yAfter-yBefore)<60,`${yBefore} -> ${yAfter}`);

 // 8. settings sheet — links, credits, version
 await pg.locator('#gear').click();await pg.waitForTimeout(500);
 // Located by href, not by class: the coffee link moved from a standalone
 // .btn.coffee into the .lnks group in v3.2, and a class-keyed locator HUNG for
 // 30s instead of failing. Query the DOM directly so a miss is a clean FAIL.
 const coffee=await pg.evaluate(()=>{
   const a=document.querySelector('#sheetp a[href*="buymeacoffee"]');
   return a?{href:a.getAttribute('href'),rel:a.getAttribute('rel')||'',
             inLinks:!!a.closest('.lnks'),cls:a.className}:null;});
 ok('buy me a coffee link',coffee&&coffee.href==='https://buymeacoffee.com/btring',
    coffee?coffee.href:'no coffee link in the sheet');
 ok('coffee link is safe',coffee&&/noopener/.test(coffee.rel),coffee?coffee.rel:'-');
 ok('coffee sits with the other links',coffee&&coffee.inLinks,coffee?coffee.cls:'-');
 ok('coffee is visually distinguished',coffee&&/coffee/.test(coffee.cls),coffee?coffee.cls:'-');
 const ver=await pg.locator('#sheetp').textContent();
 ok('settings shows a version',/\d+\.\d+/.test(ver),ver.slice(0,80));

 // Every outbound link, checked as a set. target="_blank" without
 // rel="noopener" hands the opened page a handle back to this one, so the rule
 // is asserted across ALL of them rather than per link — a new link added
 // without it should fail here, not sit unnoticed.
 const anchors=await pg.evaluate(()=>[...document.querySelectorAll('#sheetp a')].map(a=>({
   href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')||''})));
 const want=['https://github.com/shkankin/muscle-images',
             'https://github.com/shkankin/muscle-images/issues/new',
             'https://www.wingkongtoyexchange.com'];
 want.forEach(u=>ok('links to '+u.replace(/^https:\/\//,''),
   anchors.some(a=>a.href===u),anchors.map(a=>a.href).join(' | ')));
 ok('every outbound link opens in a new tab',
    anchors.every(a=>a.target==='_blank'),
    anchors.filter(a=>a.target!=='_blank').map(a=>a.href).join(' | '));
 ok('every outbound link is rel-safe',
    anchors.every(a=>/noopener/.test(a.rel)&&/noreferrer/.test(a.rel)),
    anchors.filter(a=>!/noopener/.test(a.rel)).map(a=>a.href).join(' | '));
 ok('no link left as a bare placeholder',
    anchors.every(a=>/^https:\/\//.test(a.href||'')),
    anchors.map(a=>a.href).join(' | '));

 // Credits must name the sources. These are people's contributions, not
 // decoration — if a refactor drops them the app is taking credit it is not due.
 const cred=await pg.evaluate(()=>{const c=document.querySelector('.creds');
   return c?c.textContent.replace(/\s+/g,' ').trim():'';});
 ok('credits the Master Checklist compiler',/Brian Bonanno/.test(cred)&&/Master Checklist/i.test(cred),cred.slice(0,90));
 ok('credits the image source',/University of M\.?U\.?S\.?C\.?L\.?E/i.test(cred),cred.slice(0,90));

 // --ink-3 is the colour that has shipped invisible twice. Here it sits on the
 // link panel over the dark sheet, so it has to be measured on THAT stack, not
 // on whichever view is behind the sheet.
 // Guarded: on a tree without the link list this must report clean failures,
 // not throw and abandon the rest of the suite.
 const linkC=await pg.evaluate(()=>{
   const t=document.querySelector('.lnkt b'),i=document.querySelector('.lnkt i');
   const panel=document.querySelector('.lnks'),sheet=document.getElementById('sheetp');
   const row=document.querySelector('.lnk');
   if(!t||!i||!panel||!sheet||!row) return null;
   return {title:getComputedStyle(t).color,sub:getComputedStyle(i).color,
           panel:getComputedStyle(panel).backgroundColor,
           sheet:getComputedStyle(sheet).backgroundColor,
           tap:Math.round(row.getBoundingClientRect().height)};});
 if(!linkC){
   ok('link title readable',false,'no .lnk markup');
   ok('link subtitle readable',false,'no .lnk markup');
   ok('link rows are a comfortable tap target',false,'no .lnk markup');
 } else {
   const sheetOn=over(rgba(linkC.sheet),[26,14,24]);
   const panelOn=over(rgba(linkC.panel),sheetOn);
   const rTitle=ratio(rgba(linkC.title).slice(0,3),panelOn);
   const rSub=ratio(rgba(linkC.sub).slice(0,3),panelOn);
   console.log(`      link contrast: title ${rTitle.toFixed(2)}:1, subtitle ${rSub.toFixed(2)}:1`);
   ok('link title readable',rTitle>=4.5,`${rTitle.toFixed(2)}:1`);
   ok('link subtitle readable',rSub>=4.5,`${rSub.toFixed(2)}:1`);
   ok('link rows are a comfortable tap target',linkC.tap>=44,`${linkC.tap}px`);
 }

 // The sheet grew; Done has to still be reachable by scrolling it.
 await pg.evaluate(()=>{const s=document.getElementById('sheetp');s.scrollTop=s.scrollHeight;});
 await pg.waitForTimeout(300);
 const doneVis=await pg.evaluate(()=>{const d=document.getElementById('doneS').getBoundingClientRect();
   return d.top>=0&&d.bottom<=innerHeight+1;});
 // ── v3.2 settings layout ──
 const sheet=await pg.evaluate(()=>{
   const sp=document.getElementById('sheetp'); if(!sp) return null;
   const kids=[...sp.children];
   const idx=c=>kids.findIndex(e=>e.classList.contains(c));
   const x=document.getElementById('closeS');
   const hdr=sp.querySelector('.sh-h');
   return {hasX:!!x,
     xInHeader:!!(x&&hdr&&hdr.contains(x)),
     xBox:x?x.getBoundingClientRect().width:0,
     credsIdx:idx('creds'), linksIdx:idx('lnks'),
     doneIdx:kids.findIndex(e=>e.id==='doneS'),
     credsCount:sp.querySelectorAll('.creds').length,
     abtInCreds:!!sp.querySelector('.creds .abt'),
     expCls:(document.getElementById('expBtn')||{}).className||'',
     impCls:(document.getElementById('impBtn')||{}).className||'',
     expBg:document.getElementById('expBtn')?getComputedStyle(document.getElementById('expBtn')).backgroundColor:'',
     impBg:document.getElementById('impBtn')?getComputedStyle(document.getElementById('impBtn')).backgroundColor:''};});
 ok('settings has a close X',sheet&&sheet.hasX&&sheet.xInHeader,JSON.stringify(sheet&&{x:sheet.hasX,h:sheet.xInHeader}));
 ok('close X is a usable target',sheet&&sheet.xBox>=30,sheet?sheet.xBox+'px':'-');
 ok('prose sits below the links',sheet&&sheet.credsIdx>sheet.linksIdx,
    sheet?`creds@${sheet.credsIdx} links@${sheet.linksIdx}`:'-');
 ok('prose sits above Done',sheet&&sheet.credsIdx<sheet.doneIdx,
    sheet?`creds@${sheet.credsIdx} done@${sheet.doneIdx}`:'-');
 ok('credits and about are one block',sheet&&sheet.credsCount===1&&sheet.abtInCreds,
    sheet?`blocks=${sheet.credsCount} abtInside=${sheet.abtInCreds}`:'-');
 ok('export and import are colored differently',
    sheet&&sheet.expBg!==sheet.impBg&&sheet.expBg!=='rgba(0, 0, 0, 0)',
    sheet?`${sheet.expBg} vs ${sheet.impBg}`:'-');
 // The X must actually close it. Existence is checked first: clicking a locator
 // that never appears BLOCKS for the full timeout and then aborts the run,
 // which is useless when this suite is being used to prove the old build fails.
 if(await pg.locator('#closeS').count()){
   await pg.locator('#closeS').click();await pg.waitForTimeout(350);
   ok('the X closes the sheet',await pg.evaluate(()=>!document.getElementById('sheetp')));
   await pg.locator('#gear').click();await pg.waitForTimeout(400);
 } else {
   ok('the X closes the sheet',false,'no #closeS in the sheet');
 }

 ok('Done stays reachable in the longer sheet',doneVis);
 await pg.locator('#doneS').click();await pg.waitForTimeout(300);

 ok('no CSP violations',csp.length===0,csp.slice(0,2).join(' | '));
 // ── the list row: border carries ownership, no star ──
 // The star was dropped in v2.9 — it repeated what the border already said and
 // cost the name ~28px. That makes the border load-bearing, so its separation
 // is asserted numerically here, composited over the row's OWN background
 // (the translucent keyline sits on the row fill, not on the blue field —
 // measuring against the field gives a wrong and much worse number).

 ok('list rows carry no star',await pg.evaluate(()=>document.querySelectorAll('.lrow .lstar').length===0));
 const geom=async()=>await pg.evaluate(()=>{const r=document.querySelector('.lrow');
   const c=getComputedStyle(r);
   return {bdr:c.borderTopColor,bw:parseFloat(c.borderTopWidth),bg:c.backgroundColor,
           h:Math.round(r.getBoundingClientRect().height),
           field:getComputedStyle(document.getElementById('field')).backgroundColor};});
 const g0=await geom();
 ok('row keyline is at least 2px',g0.bw>=2,`${g0.bw}px`);
 await pg.locator('.lrow').first().click();await pg.waitForTimeout(450);
 await pg.locator('[data-dtab="own"]').click();await pg.waitForTimeout(200);
 await pg.locator('[data-chip]').first().click();await pg.waitForTimeout(250);
 await pg.locator('#dback').click();await pg.waitForTimeout(700);
 const g1=await geom();
 ok('owning a figure changes the row border',g0.bdr!==g1.bdr,`${g0.bdr} -> ${g1.bdr}`);
 ok('border width identical either way — no reflow',g0.bw===g1.bw&&g0.h===g1.h,
    `${g0.bw}/${g0.h} vs ${g1.bw}/${g1.h}`);
 const fieldC=rgba(g0.field);
 const rowBg=over(rgba(g0.bg),fieldC);          // row fill over the blue field
 const offBdr=over(rgba(g0.bdr),rowBg);         // dim keyline over the row fill
 const onBdr=rgba(g1.bdr).slice(0,3);
 const sep=ratio(offBdr,onBdr);
 console.log(`      row border separation ${sep.toFixed(2)}:1 (no star to fall back on)`);
 ok('owned/unowned border separation >=4.5:1',sep>=4.5,`${sep.toFixed(2)}:1`);
 ok('unowned keyline still visible on the row',ratio(offBdr,rowBg)>=1.5,
    `${ratio(offBdr,rowBg).toFixed(2)}:1`);

 // ── the name must actually get the space, and actually ellipsize ──
 // .lname was `display:inline` for several releases, which makes overflow and
 // text-overflow inert: long names ran past the row edge and printed under the
 // color dots instead of truncating.
 const nm=await pg.evaluate(()=>{
   const e=document.querySelector('.lname');
   const cs=getComputedStyle(e);
   let overflowing=0;
   document.querySelectorAll('.lrow').forEach(r=>{
     const n=r.querySelector('.lname'),m=r.querySelector('.lmain');
     if(n.getBoundingClientRect().width>m.getBoundingClientRect().width+1) overflowing++;});
   return {display:cs.display,overflowing,
     dotCols:[...document.querySelectorAll('.ldots')].map(d=>d.style.getPropertyValue('--dot-cols'))};});
 ok('name is a block so the ellipsis applies',nm.display!=='inline',nm.display);
 ok('no name overflows its column',nm.overflowing===0,`${nm.overflowing} rows overflow`);
 ok('dot grid is sized per figure',new Set(nm.dotCols).size>1,
    `--dot-cols values: ${[...new Set(nm.dotCols)].join(',')}`);

 // ── v3.4: the list wordmark carries no shadow ──
 await pg.locator('#nav button[data-view="list"]').click();await pg.waitForTimeout(600);
 const logo=await pg.evaluate(()=>{const l=document.querySelector('.listlogo');
   if(!l) return null; const c=getComputedStyle(l);
   return {filter:c.filter,shadow:c.boxShadow,textShadow:c.textShadow};});
 ok('list logo has no drop-shadow',
    !!logo&&(logo.filter==='none'||!/drop-shadow/.test(logo.filter)),
    logo?logo.filter:'no .listlogo');
 ok('list logo has no box-shadow either',!!logo&&logo.shadow==='none',logo?logo.shadow:'-');

 // ── v3.6: class moved from the poster cell into the list color dot ──
 // Class is PER COLOR, so showing one letter per figure on the poster was
 // lossy as well as noisy. The dot that carries the letter is the dot for
 // that exact color.
 const rowsRaw=JSON.parse(catRaw);
 const withCls=rowsRaw.find(r=>r.cls&&Object.keys(r.cls).length&&r.colors.length>1);
 await pg.locator('#nav button[data-view="poster"]').click();await pg.waitForTimeout(600);
 ok('poster cells carry no class chip',
    await pg.evaluate(()=>document.querySelectorAll('.cell .cls').length===0),
    String(await pg.evaluate(()=>document.querySelectorAll('.cell .cls').length)));
 await pg.locator('#nav button[data-view="list"]').click();await pg.waitForTimeout(700);
 if(withCls){
   const d=await pg.evaluate(id=>{
     const r=document.querySelector(`.lrow[data-row="${id}"]`);
     if(!r) return null;
     return [...r.querySelectorAll('.ldots i')].map(e=>({
       txt:e.textContent.trim(), cls:e.className,
       title:e.getAttribute('title')||'',
       bg:getComputedStyle(e).backgroundColor,
       color:getComputedStyle(e).color,
       w:Math.round(e.getBoundingClientRect().width)}));},withCls.id);
   ok('list dots exist for '+withCls.id,!!d&&d.length===withCls.colors.length,
      d?`${d.length} dots vs ${withCls.colors.length} colors`:'no row');
   if(d){
     // Only A and B are printed — C is the common case and is implied by a
     // blank dot. The tooltip still carries it either way.
     const want=withCls.colors.map(c=>{
       const k=(withCls.cls||{})[c]||'';
       return (k==='A'||k==='B')?k:'';});
     const got=d.map(x=>x.txt);
     ok('each dot shows ITS OWN color\u2019s class',got.join()===want.join(),
        `got ${got.join()} want ${want.join()}`);
     const rawCls=withCls.colors.map(c=>(withCls.cls||{})[c]||'');
     ok('class C is left blank',
        d.every((x,i)=>rawCls[i]!=='C'||x.txt===''),
        d.map((x,i)=>rawCls[i]+':'+x.txt).join(' '));
     ok('every class is still in the tooltip, including C',
        d.every((x,i)=>!rawCls[i]||/class /.test(x.title)),
        d.map(x=>x.title).join(' | '));
     ok('dots are big enough to hold a letter',d.every(x=>x.w>=14),
        d.map(x=>x.w).join());
     // the letter sits ON nine different color backgrounds — check the worst
     const rgb=t=>{const m=t.match(/[\d.]+/g).map(Number);return[m[0],m[1],m[2]];};
     const lettered=d.filter(x=>x.txt);
     if(lettered.length){
       const worst=Math.min(...lettered.map(x=>ratio(rgb(x.color),rgb(x.bg))));
       console.log(`      class letter on its dot: worst ${worst.toFixed(2)}:1`);
       ok('class letter readable on its own dot',worst>=4.5,`${worst.toFixed(2)}:1`);
     }
   }
 }
 // the swatches themselves are part of the design and get asserted
 const pal=await pg.evaluate(()=>{
   const seen={};
   document.querySelectorAll('.ldots i').forEach(e=>{
     seen[(e.getAttribute('title')||'').split(' \u00b7 ')[0]]=getComputedStyle(e).backgroundColor;});
   return seen;});
 const expect={'Green':'rgb(158, 219, 83)','Neon Orange':'rgb(251, 162, 36)',
               'Salmon':'rgb(246, 105, 49)'};
 Object.keys(expect).forEach(k=>{
   ok(k+' uses the current swatch',!pal[k]||pal[k]===expect[k],`${pal[k]} vs ${expect[k]}`);});

 // and against EVERY one of the nine colors, not just this figure's
 const allC=await pg.evaluate(()=>{
   const seen={};
   document.querySelectorAll('.ldots i').forEach(e=>{
     if(!e.textContent.trim()) return;
     const cs=getComputedStyle(e);
     seen[cs.backgroundColor]=cs.color;});
   return seen;});
 const rgb2=t=>{const m=t.match(/[\d.]+/g).map(Number);return[m[0],m[1],m[2]];};
 const pairs=Object.entries(allC);
 if(pairs.length){
   const worstAll=Math.min(...pairs.map(([bg,fg])=>ratio(rgb2(fg),rgb2(bg))));
   console.log(`      across ${pairs.length} distinct dot colors: worst ${worstAll.toFixed(2)}:1`);
   ok('class letter readable on every color in use',worstAll>=4.5,`${worstAll.toFixed(2)}:1`);
 }

 // ── v3.6: printable want list ──
 await pg.locator('#gear').click();await pg.waitForTimeout(500);
 ok('settings offers a want-list sheet',
    await pg.locator('#wantBtn').count()>0);
 await pg.locator('#doneS').click();await pg.waitForTimeout(300);

 // v3.9: click it, don't just check it exists. The popup inherits this page's
 // CSP, so the button shipped as an inline onclick and was dead for three
 // releases behind the check above.
 await pg.evaluate(()=>localStorage.setItem('muscle-collection',JSON.stringify(
   {'001':{owned:false,colors:[],want:true,want_colors:['Purple'],notes:'',ts:1}})));
 await pg.reload({waitUntil:'domcontentloaded'});
 await pg.waitForSelector('.cell',{timeout:12000});await pg.waitForTimeout(600);
 await pg.locator('#gear').click();await pg.waitForTimeout(400);
 const [wantPg]=await Promise.all([pg.waitForEvent('popup'),pg.locator('#wantBtn').click()]);
 await wantPg.waitForSelector('#bar button',{timeout:8000});
 ok('want sheet lists the wanted figure',(await wantPg.locator('article').count())===1);
 await wantPg.evaluate(()=>{window.__printed=0;window.print=()=>{window.__printed++;};});
 await wantPg.locator('#bar button').click();await wantPg.waitForTimeout(300);
 const printed=await wantPg.evaluate(()=>window.__printed);
 ok('want sheet Print button actually prints',printed===1,`print() called ${printed} times`);
 ok('want sheet carries no inline handlers',
    await wantPg.evaluate(()=>![...document.querySelectorAll('*')].some(e=>[...e.attributes].some(x=>/^on/i.test(x.name)))));
 await wantPg.close();

 ok('no JS errors',errs.length===0,errs.join(' | '));
 await b.close();console.log(`\n=== ${pass} passed, ${fail} failed ===`);process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
