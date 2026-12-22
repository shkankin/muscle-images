// ════════════════════════════════════════════════════════════════════
// M.U.S.C.L.E. Collector — app.js
// Three views (poster / list / stats), a figure detail screen, and the
// collection store. No framework, no build step.
// APP_VERSION must match VERSION in sw.js — the SW cache name drives the
// update prompt, so they are bumped together every release.
// ════════════════════════════════════════════════════════════════════
const APP_VERSION='4.3';
const UPD_ASK='Check for updates',UPD_GO='Restart to update';
let updReady=false,restarting=false;     // see ── updates ──
const REPO='shkankin/muscle-images';
const RAW='https://raw.githubusercontent.com/'+REPO+'/main';
const IMG=RAW+'/images';
const TOTAL=236;
const COLL_KEY='muscle-collection';

const COLORS=[
  {k:'Flesh',hex:'#E5A594',s:'f'},{k:'Dark Blue',hex:'#31508C',s:'db'},
  {k:'Light Blue',hex:'#6FA9C9',s:'lb'},{k:'Red',hex:'#C6413A',s:'r'},
  {k:'Green',hex:'#9EDB53',s:'g'},{k:'Neon Orange',hex:'#FBA224',s:'o'},
  {k:'Salmon',hex:'#F66931',s:'s'},{k:'Purple',hex:'#7C5AA6',s:'p'},
  {k:'Magenta',hex:'#B54A83',s:'m'}
];
const HEX={},SUF={},INK={};
// Ink for a class letter printed ON a color dot. A text-shadow halo looks fine
// but measures nothing, so the letter's own color has to do the work: pick
// black or white per swatch by WCAG contrast. Computed from the palette rather
// than hardcoded, so adding a tenth color can never ship an unreadable letter.
// Worst of the nine is 4.92:1 (Magenta); best is 10.14:1 (Flesh).
function _lum(hex){
  const v=[1,3,5].map(function(i){
    const c=parseInt(hex.substr(i,2),16)/255;
    return c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4);
  });
  return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];
}
COLORS.forEach(function(c){
  HEX[c.k]=c.hex; SUF[c.k]=c.s;
  const L=_lum(c.hex);
  const onBlack=(L+0.05)/0.05, onWhite=1.05/(L+0.05);
  INK[c.k]= onBlack>=onWhite ? '#000' : '#fff';
});
const CLS_HEX={A:'#FFD700',B:'#06B0FE',C:'#B9C4D6'};

const $=function(id){return document.getElementById(id);};
const esc=function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;')
  .replace(/>/g,'&gt;').replace(/"/g,'&quot;');};
const STAR='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l2.95 6.1 6.65.92-4.85 4.63 1.2 6.6L12 17.5 6.05 20.65l1.2-6.6L2.4 9.42l6.65-.92z"/></svg>';

let figs=[],coll={},activeFig=null,detailColor='Flesh',detailTab='own',view='poster';
let filters={own:'all',color:'',cls:'',scope:'catalog'};

let lastRaw=null;      // what we last read or wrote, so other tabs' edits stand out
function loadColl(){
  try{lastRaw=localStorage.getItem(COLL_KEY);coll=JSON.parse(lastRaw||'{}')||{};}catch(e){coll={};}
  if(typeof coll!=='object'||Array.isArray(coll)) coll={};
}
function saveColl(){
  const raw=JSON.stringify(coll);
  // A failed save used to be swallowed, so the star filled in and was gone the
  // next day. Say so while there is still something to export.
  try{localStorage.setItem(COLL_KEY,raw);lastRaw=raw;saveColl.failed=false;}
  catch(e){saveColl.failed=true;toast('Could not save \u2014 storage is full or blocked. Export a backup.',5000);return;}
  // Ask the browser not to clear this under storage pressure. Once is enough.
  if(!saveColl.asked&&navigator.storage&&navigator.storage.persist){
    saveColl.asked=true;navigator.storage.persist().catch(function(){});
  }
}
// The collection is held in memory and written whole, so a second tab (or the
// installed app next to a browser tab) would overwrite this one's edits with
// its own stale copy. Pick up outside changes before the next write instead.
function refreshFromStorage(){
  let raw=null;try{raw=localStorage.getItem(COLL_KEY);}catch(e){return;}
  if(raw===lastRaw) return;
  loadColl();
  if(activeFig) syncDetail();
  renderCurrent();
}
// Accepts only what this app itself writes. Import used to take ANY JSON object
// and replace the collection with it: picking figures.json by mistake wiped
// everything and reported 136 figures owned.
function cleanColl(data){
  if(!data||typeof data!=='object'||Array.isArray(data)) return null;
  const out={};let n=0;
  const list=function(v){return Array.isArray(v)?v.map(function(c){return c==='Orange'?'Neon Orange':c;})
    .filter(function(c,i,a){return HEX[c]&&a.indexOf(c)===i;}):[];};
  Object.keys(data).forEach(function(id){
    const e=data[id];
    if(!/^\d{3}$/.test(id)||+id<1||+id>TOTAL||!e||typeof e!=='object') return;
    const own=list(e.colors);
    if(!own.length&&e.owned===true) own.push('Flesh');
    const want=list(e.want_colors).filter(function(c){return own.indexOf(c)<0;});
    out[id]={owned:own.length>0,colors:own,want:want.length>0,want_colors:want,
      notes:typeof e.notes==='string'?e.notes:'',ts:Number(e.ts)||0};n++;
  });
  return n?out:null;
}
function mergeColl(a,b){
  const out=JSON.parse(JSON.stringify(a));
  Object.keys(b).forEach(function(id){
    const x=out[id],y=b[id];
    if(!x){out[id]=y;return;}
    const uni=function(p,q){return (p||[]).concat(q||[]).filter(function(c,i,l){return l.indexOf(c)===i;});};
    x.colors=uni(x.colors,y.colors);
    x.want_colors=uni(x.want_colors,y.want_colors).filter(function(c){return x.colors.indexOf(c)<0;});
    x.owned=x.colors.length>0;x.want=x.want_colors.length>0;x.last=null;
    if(!x.notes) x.notes=y.notes;
    x.ts=Math.max(x.ts||0,y.ts||0);
  });
  return out;
}
function tally(c){
  const v=Object.keys(c).map(function(k){return c[k];});
  return {own:v.filter(function(e){return e.colors&&e.colors.length;}).length,
          want:v.filter(function(e){return e.want_colors&&e.want_colors.length;}).length};
}
function entry(id){
  if(!coll[id]) coll[id]={owned:false,colors:[],want:false,want_colors:[],notes:'',ts:0};
  if(!Array.isArray(coll[id].colors)) coll[id].colors=[];
  if(!Array.isArray(coll[id].want_colors)) coll[id].want_colors=[];
  return coll[id];
}
function ownedColors(id){return (coll[id]&&Array.isArray(coll[id].colors))?coll[id].colors:[];}
function wantColors(id){return (coll[id]&&Array.isArray(coll[id].want_colors))?coll[id].want_colors:[];}
// Owning ANY color ticks the star, so the poster and the detail screen agree.
function isOwned(id){return ownedColors(id).length>0;}
function isWanted(id){return wantColors(id).length>0;}

function toggleOwnColor(id,color){
  const e=entry(id),i=e.colors.indexOf(color);
  if(i>=0){e.colors.splice(i,1);}
  else{
    e.colors.push(color);
    const w=e.want_colors.indexOf(color);
    if(w>=0) e.want_colors.splice(w,1);   // getting one you hunted clears it
  }
  e.last=null;              // an edit here retires the poster's undo buffer
  e.owned=e.colors.length>0;e.ts=Date.now();saveColl();
}
function toggleWantColor(id,color){
  const e=entry(id),i=e.want_colors.indexOf(color);
  if(i>=0) e.want_colors.splice(i,1); else e.want_colors.push(color);
  e.want=e.want_colors.length>0;e.ts=Date.now();saveColl();
}
// The poster star is binary, so the poster tap has to be binary too.
//
// It used to add and remove Flesh and nothing else. For a figure recorded in
// any other color that left the star lit through both halves of the toggle —
// the cell read as dead to the touch while each tap quietly wrote a Flesh
// entry nobody asked for. Tap off now clears every owned color, which is the
// only reading of "off" the star can honestly show.
//
// Clearing is destructive, so the colors go into e.last and the next tap puts
// them back. A mistap costs one more tap, never the per-color detail.
function togglePosterOwn(id){
  const e=entry(id);
  if(e.colors.length){
    e.last=e.colors.slice();
    if(e.colors.length>1) toast('Cleared '+e.colors.length+' colors \u2014 tap again to restore');
    e.colors=[];
  }else{
    const back=(Array.isArray(e.last)&&e.last.length)?e.last.slice():['Flesh'];
    e.colors=back;
    for(let i=0;i<back.length;i++){           // getting one you hunted clears it
      const w=e.want_colors.indexOf(back[i]);
      if(w>=0) e.want_colors.splice(w,1);
    }
    e.want=e.want_colors.length>0;
    e.last=null;
    if(back.length>1) toast('Restored '+back.join(', '));
  }
  e.owned=e.colors.length>0;e.ts=Date.now();saveColl();
}

async function fetchRows(url){
  const r=await fetch(url,{cache:'no-cache'});
  if(!r.ok) throw new Error('http');
  const rows=await r.json();
  if(!Array.isArray(rows)||!rows.length) throw new Error('empty');
  return rows;
}
async function loadFigs(){
  let rows=null;
  try{ rows=await fetchRows(RAW+'/figures.json'); }
  catch(e){
    // The copy that shipped with the app is precached. Without this step an
    // offline start fell straight through to 236 nameless figures.
    try{ rows=await fetchRows('figures.json'); }catch(e2){}
  }
  if(!rows){
    rows=[];
    for(let i=1;i<=TOTAL;i++) rows.push({num:i});
  }
  figs=rows.map(function(f){return{
    id:f.id||String(f.num).padStart(3,'0'),
    num:f.num!=null?Number(f.num):Number(f.id),
    name:f.name||'',aka:f.aka||'',jp:f.jp||'',origin:f.origin||'',notes:f.notes||'',
    rarity:f.rarity||'common',
    colors:(Array.isArray(f.colors)&&f.colors.length)?f.colors:['Flesh'],
    cls:(f.cls&&typeof f.cls==='object')?f.cls:{}};
  }).sort(function(a,b){return a.num-b.num;});
}
function figById(id){for(let i=0;i<figs.length;i++) if(figs[i].id===id) return figs[i];return null;}
// The small copy scripts/make-thumbs.js builds: ~6KB against 160KB. A figure
// without one falls back to the .png through the error listener.
function thumb(id){return IMG+'/MUSCLEFigure'+id+'f_poster.webp';}
function dispName(f){return f.aka||f.name||('Figure '+f.num);}
function subName(f){return (f.aka&&f.name)?f.name:'';}

// The poster is the collector SHEET — a wall of silhouettes you scan for gaps.
// Class is reference data, not something you read at a glance across 236 cells,
// so it lives on the list now, inside the color dot it actually describes.
function cell(f){
  const owned=isOwned(f.id);
  return '<button class="cell '+(owned?'owned':'')+'" data-cell="'+esc(f.id)+'" aria-pressed="'+owned+'"'
    +' aria-label="No. '+f.num+' '+esc(dispName(f))+(owned?', collected':'')+'">'
    +'<span class="fig"><img src="'+thumb(f.id)+'" alt="" loading="lazy" decoding="async" draggable="false"'
    +' data-fallback="chain"></span>'
    +'<span class="num">'+f.num+'</span><span class="star">'+STAR+'</span></button>';
}
// ── poster zoom ────────────────────────────────────────────────────────
// The responsive default stands until the user chooses; after that the choice
// wins at every width and is remembered, because re-picking it on every visit
// would be worse than the media query it replaced.
// A wide screen gets the printed sheet itself, 13 across; a phone gets 4 or 6
// (8 and 10 were too cramped to read).
const WALL=13;
function zoomSteps(){return window.innerWidth>=1001?[6,WALL]:[4,6];}
let posterCols=0;                       // 0 = follow the screen width
try{ posterCols=+localStorage.getItem('muscle-zoom')||0; }catch(e){}

function effectiveCols(){
  if(zoomSteps().indexOf(posterCols)>=0) return posterCols;
  const w=window.innerWidth;
  return w<=460?4:w<=720?6:w<=1000?8:WALL;
}
// A magnifier with + or - inside. The bare column count was accurate but not
// self-explanatory — "4" does not tell you it is a control, let alone which way
// it goes. The icon shows the ACTION the tap performs: at 4 across the thumbs
// are already large, so the only move is out.
const MAG=function(sign){
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" '
    +'stroke-linecap="round" aria-hidden="true">'
    +'<circle cx="10.5" cy="10.5" r="6.5"></circle>'
    +'<path d="M15.4 15.4 L21 21"></path>'
    +'<path d="M7.4 10.5h6.2"></path>'
    +(sign==='+'?'<path d="M10.5 7.4v6.2"></path>':'')
    +'</svg>';
};
function applyZoom(){
  const g=$('grid'); if(!g) return;
  const n=effectiveCols();
  g.style.setProperty('--cols',n);
  document.body.classList.toggle('wall',n===WALL&&view==='poster');
  const b=$('zoom');
  if(b){
    const out=n<Math.max.apply(null,zoomSteps());      // more columns still available
    b.innerHTML=MAG(out?'-':'+');
    b.dataset.dir=out?'out':'in';
    b.setAttribute('aria-label',out
      ? 'Zoom out \u2014 show more figures per row'
      : 'Zoom in \u2014 show fewer, larger figures');
  }
}
// One button rather than a pair: on a phone two 44px targets in the corner is
// worse than one that toggles.
function stepZoom(){
  const z=zoomSteps();
  let i=z.indexOf(effectiveCols()); if(i<0) i=0;
  posterCols=z[(i+1)%z.length];
  try{ localStorage.setItem('muscle-zoom',String(posterCols)); }catch(e){}
  applyZoom();
  // The grid reflows first; measuring in the same frame reads the old height.
  requestAnimationFrame(function(){ renderBursts(); });
}

// The notch holds the third stepped row open around the wordmark on the wall.
function renderPoster(){
  $('grid').innerHTML=figs.map(cell).join('')+'<i class="notch" aria-hidden="true"></i>';
  applyZoom();renderProgress();
}
// Repaint ownership without rebuilding 236 pictures.
function syncPoster(){
  const cs=document.querySelectorAll('.cell');
  for(let i=0;i<cs.length;i++){
    const on=isOwned(cs[i].dataset.cell);
    cs[i].classList.toggle('owned',on);cs[i].setAttribute('aria-pressed',String(on));
  }
  renderProgress();
}
function renderProgress(){
  const n=figs.filter(function(f){return isOwned(f.id);}).length;
  $('pCount').textContent=n;
  $('pBar').style.width=(n/TOTAL*100).toFixed(1)+'%';
  clearTimeout(renderProgress.t);
  $('pText').textContent=n?'of '+TOTAL+' \u00b7 '+(TOTAL-n)+' to find':'Tap each figure you own';
}
// Name the figure just tapped. The sheet shows only a number, and this is the
// moment someone is looking at one and wondering which it is.
function namePill(f,on){
  renderProgress();
  $('pText').textContent='#'+f.num+' '+dispName(f)+(on?' \u2605':' \u2014 cleared');
  renderProgress.t=setTimeout(renderProgress,2600);
}

// Which numbers a search box entry selects, when it is a list or a range.
// "1-34" and "1, 7, 43, 76" and "1-5, 20, 30-32" all work. A BARE number is
// deliberately NOT treated this way — typing "13" keeps its old substring
// behavior so the list narrows as you type. Only an explicit comma or dash
// switches to exact matching.
function parseNumSpec(q){
  if(!/[,\-\u2013]/.test(q)) return null;
  if(!/^[\d\s,\-\u2013]+$/.test(q)) return null;
  const set=new Set(); let any=false;
  q.split(',').forEach(function(part){
    part=part.trim(); if(!part) return;
    const m=part.match(/^(\d+)\s*[-\u2013]\s*(\d+)$/);
    if(m){
      let a=+m[1],b=+m[2];
      if(a>b){const t=a;a=b;b=t;}
      if(b-a>400) return;                 // a typo like 1-99999 shouldn't hang
      for(let i=a;i<=b;i++) set.add(i);
      any=true;
    } else if(/^\d+$/.test(part)){ set.add(+part); any=true; }
  });
  return any?set:null;
}

// Color and class have to be answered TOGETHER, against one pool of colors.
// Evaluated separately — which is what they used to be — "Red" plus "Class A"
// returned every figure that was made in Red AND happened to be class A in
// some other color, which reads as OR even though both filters are set.
// The pool is either every color the sculpt was made in, or only the colors
// you actually own; that is what the scope switch chooses. Scope is irrelevant
// when neither filter is set, so it is not applied then.
function colorClassOK(f){
  if(!filters.color&&!filters.cls) return true;
  let pool=filters.scope==='mine'?ownedColors(f.id):f.colors;
  if(filters.color) pool=pool.filter(function(c){return c===filters.color;});
  if(!pool.length) return false;
  if(!filters.cls) return true;
  const cls=f.cls||{};
  return pool.some(function(c){return cls[c]===filters.cls;});
}

function visible(){
  // The box says "Search # or name", so "#80" has to work, and so does "080".
  const raw=($('search').value||'').replace(/#/g,'').trim();
  const q=raw.toLowerCase(), padded=/^0\d*$/.test(raw)&&+raw>0?+raw:0;
  const nums=parseNumSpec(raw);
  return figs.filter(function(f){
    if(nums){ if(!nums.has(f.num)) return false; }
    else if(padded){ if(f.num!==padded) return false; }
    else if(q&&!(String(f.num).indexOf(q)>=0||f.name.toLowerCase().indexOf(q)>=0
      ||f.aka.toLowerCase().indexOf(q)>=0||f.jp.indexOf(raw)>=0)) return false;
    if(filters.own==='owned'&&!isOwned(f.id)) return false;
    if(filters.own==='missing'&&isOwned(f.id)) return false;
    if(filters.own==='want'&&!isWanted(f.id)) return false;
    if(!colorClassOK(f)) return false;
    return true;
  });
}
function activeFilterCount(){return (filters.own!=='all'?1:0)+(filters.color?1:0)+(filters.cls?1:0)
  // Scope changes nothing until a color or class is picked, so it isn't one yet.
  +(filters.scope==='mine'&&(filters.color||filters.cls)?1:0);}

function listRow(f){
  const owned=isOwned(f.id),mine=ownedColors(f.id);
  // Class is PER COLOR, so the letter belongs in the dot for that color rather
  // than floating next to the row as one value for the whole figure. A figure
  // can be C in flesh and A in purple, and this is the only place that shows it.
  const cls=f.cls||{};
  const dots=f.colors.map(function(c){
    // C is the common case and is implied by the ABSENCE of a letter, so only
    // A and B are printed. Nine of ten dots would otherwise read C and the two
    // that matter would be lost in the noise. The tooltip still names it.
    const raw=cls[c]||'';
    const k=(raw==='A'||raw==='B')?raw:'';
    return '<i class="'+(mine.indexOf(c)>=0?'have':'')+(k?' lettered':'')+'"'
      +' style="background:'+(HEX[c]||'#888')+';color:'+(INK[c]||'#000')+'"'
      +' title="'+esc(c)+(raw?' \u00b7 class '+raw:'')+'">'+k+'</i>';
  }).join('');
  // The dot grid reserves one column per color, up to 4 (it wraps to a second
  // row beyond that). It used to declare 4 columns unconditionally, so the 75
  // single-color figures reserved 60px to show one dot — 48px of dead space
  // taken straight out of the name.
  const cols=Math.min(4,Math.max(1,f.colors.length));
  return '<button class="lrow '+(owned?'owned':'')+'" data-row="'+esc(f.id)+'">'
    +'<span class="lnum">'+f.num+'</span>'
    +'<span class="lthumb"><img src="'+thumb(f.id)+'" alt="" loading="lazy" decoding="async" data-fallback="chain"></span>'
    +'<span class="lmain"><span class="lname">'+((f.name||f.aka)?esc(dispName(f)):'<span class="dim">unnamed</span>')+'</span>'
    +(f.jp?'<span class="ljp" lang="ja">'+esc(f.jp)+'</span>':'')+'</span>'
    +'<span class="ldots" style="--dot-cols:'+cols+'">'+dots+'</span></button>';
}
function renderList(){
  const rows=visible(),n=activeFilterCount(),fb=$('filterBtn');
  fb.classList.toggle('on',n>0);
  fb.innerHTML='Filters'+(n?' <span class="badge">'+n+'</span>':'');
  $('listCount').textContent=rows.length+' of '+TOTAL+(n?' (filtered)':'');
  $('rows').innerHTML=rows.length?rows.map(listRow).join(''):'<div class="empty">No figures match.<br><button class="btn" id="showAll">Show all '+TOTAL+'</button></div>';
}

function backupText(){
  let t=0;try{t=+localStorage.getItem('muscle-backup')||0;}catch(e){}
  if(!t) return 'Never backed up.';
  const d=Math.floor((Date.now()-t)/864e5);
  return 'Last backup '+(d<1?'today':d===1?'yesterday':d+' days ago')+'.';
}
function renderStats(){
  const owned=figs.filter(function(f){return isOwned(f.id);});
  const pct=(owned.length/TOTAL*100).toFixed(1);
  let variants=0;
  figs.forEach(function(f){variants+=ownedColors(f.id).length;});
  const wanted=figs.filter(function(f){return isWanted(f.id);}).length;
  const perColor=COLORS.map(function(c){
    const made=figs.filter(function(f){return f.colors.indexOf(c.k)>=0;}).length;
    const have=figs.filter(function(f){return ownedColors(f.id).indexOf(c.k)>=0;}).length;
    return {k:c.k,hex:c.hex,made:made,have:have};
  });
  function clsRow(L){
    const made=figs.filter(function(f){return Object.values(f.cls||{}).indexOf(L)>=0;}).length;
    const have=figs.filter(function(f){
      const mine=ownedColors(f.id);
      return Object.keys(f.cls||{}).some(function(c){return f.cls[c]===L&&mine.indexOf(c)>=0;});
    }).length;
    return {L:L,made:made,have:have};
  }
  // Targets #statsBody, NOT #v-stats — the ring hero above it is static markup
  // in index.html and would be wiped by a re-render.
  // No "Completion" heading here: the hero already titles the page, and the
  // completion card is what overlaps the artwork, so it has to come first.
  $('statsBody').innerHTML=
    '<div class="bigstat"><div class="pct">'+pct+'%</div>'
    +'<div class="sub">'+owned.length+' of '+TOTAL+' sculpts \u00b7 '+(TOTAL-owned.length)+' to find</div>'
    +'<div class="meter"><i style="width:'+pct+'%"></i></div></div>'
    +'<div class="sec">Show it off</div><div class="pair">'
    +'<button class="btn gold" id="shareBtn">Share my poster</button>'
    +'<button class="btn" id="wantShareBtn">Share want list</button></div>'
    +'<div class="backup"><span>Saved only on this device.<b>'+backupText()+'</b></span>'
    +'<button class="btn out" id="expBtn">Back up</button></div>'
    +'<div class="sec">Collection</div><div class="cards">'
    +'<div class="card"><b>'+owned.length+'</b><span>SCULPTS</span></div>'
    +'<div class="card"><b>'+variants+'</b><span>COLOR COPIES</span></div>'
    +'<div class="card"><b>'+wanted+'</b><span>ON WANT LIST</span></div></div>'
    +'<div class="sec">By color</div>'
    +perColor.map(function(c){return '<div class="cbar"><span class="dot" style="background:'+c.hex+'"></span>'
      +'<span class="nm">'+esc(c.k)+'</span><span class="tr"><i style="width:'
      +(c.made?(c.have/c.made*100).toFixed(1):0)+'%;background:'+c.hex+'"></i></span>'
      +'<span class="vl">'+c.have+'/'+c.made+'</span></div>';}).join('')
    +'<div class="sec">By class</div>'
    +['A','B','C'].map(function(L){const r=clsRow(L);
      return '<div class="cbar"><span class="dot" style="background:'+CLS_HEX[L]+'"></span>'
      +'<span class="nm">Class '+L+'</span><span class="tr"><i style="width:'
      +(r.made?(r.have/r.made*100).toFixed(1):0)+'%;background:'+CLS_HEX[L]+'"></i></span>'
      +'<span class="vl">'+r.have+'/'+r.made+'</span></div>';}).join('')
    +'<div class="sec">Catalog</div><div class="cards">'
    +'<div class="card"><b>'+figs.filter(function(f){return f.name||f.aka;}).length+'</b><span>NAMED</span></div>'
    +'<div class="card"><b>'+figs.filter(function(f){return f.jp;}).length+'</b><span>JAPANESE</span></div>'
    +'<div class="card"><b>'+figs.filter(function(f){return Object.keys(f.cls||{}).length;}).length+'</b><span>CLASSED</span></div></div>';
}

function shotsFor(f){
  const out=[{k:'group',label:'Group',url:IMG+'/MUSCLEFigure'+f.id+'t.jpg'}];
  const seen={};
  const all=['Flesh'].concat(f.colors);
  for(let i=0;i<all.length;i++){
    const c=all[i];
    if(seen[c]||!SUF[c]) continue;
    seen[c]=1;
    out.push({k:c,label:c,url:IMG+'/MUSCLEFigure'+f.id+SUF[c]+'t.jpg'});
    // The flesh BACK shot sits right beside the flesh front — they are a pair,
    // and it's the only reverse view that exists for most figures.
    if(c==='Flesh') out.push({k:'back',label:'Flesh \u2014 back',url:IMG+'/MUSCLEFigure'+f.id+'fbt.jpg'});
  }
  return out;
}
// Overlay scroll lock. Pinning the body with position:fixed is the only
// approach that reliably stops scroll chaining on iOS Safari and Android
// Chrome both; the saved offset makes the restore exact rather than
// approximate, which is what the old rAF-and-hope restore was doing.
// Programmatic jumps must not inherit the page's smooth scrolling — the
// restore-on-close would otherwise sail down from the top every time.
//
// Flipping the inline scroll-behavior is NOT enough on its own: the property
// is read when the scroll is initiated, and an inline style change hasn't been
// recalculated yet at that point, so scrollTo saw the stale 'smooth' and
// animated anyway. That silently defeated every jump in the app — most
// visibly, switching poster -> list glided up from wherever you were. The
// behavior argument is honoured immediately, so it does the real work; the
// inline flip stays as the fallback path for engines that reject the argument.
function jumpTo(y){
  const r=document.documentElement, prev=r.style.scrollBehavior;
  r.style.scrollBehavior='auto';
  try{ window.scrollTo({top:y,left:0,behavior:'instant'}); }
  catch(e){ window.scrollTo(0,y); }
  requestAnimationFrame(function(){ r.style.scrollBehavior=prev; });
}
// Same story for scrollIntoView — it takes the same argument.
function jumpIntoView(el,opts){
  const o={};
  for(const k in opts) o[k]=opts[k];
  const r=document.documentElement, prev=r.style.scrollBehavior;
  r.style.scrollBehavior='auto';
  o.behavior='instant';
  try{ el.scrollIntoView(o); }
  catch(e){ delete o.behavior; el.scrollIntoView(o); }
  requestAnimationFrame(function(){ r.style.scrollBehavior=prev; });
}

let lockY=0, lockDepth=0;
function lockScroll(){
  if(lockDepth++) return;
  lockY=window.scrollY||document.documentElement.scrollTop||0;
  const b=document.body;
  b.style.position='fixed'; b.style.top=(-lockY)+'px';
  b.style.left='0'; b.style.right='0'; b.style.width='100%';
  b.classList.add('locked');
}
function unlockScroll(){
  if(lockDepth===0) return;
  if(--lockDepth) return;
  const b=document.body;
  b.style.position=''; b.style.top=''; b.style.left='';
  b.style.right=''; b.style.width='';
  b.classList.remove('locked');
  jumpTo(lockY);
}

// The figure you were last looking at, so the list can point it out when you
// come back — after swiping through a few, you land somewhere you never
// scrolled to, and finding your place again is otherwise guesswork.
let lastSeenId=null;

function openDetail(id){
  activeFig=null;
  for(let i=0;i<figs.length;i++) if(figs[i].id===id) activeFig=figs[i];
  if(!activeFig) return;
  lockScroll();
  // detailTab persists on purpose. It is a working mode ("I'm marking wants
  // right now"), and silently snapping it back to OWN meant a tap intended
  // as a want was recorded as ownership.
  detailColor='Flesh';
  history.pushState({detail:id},'');
  renderDetail();
}
function closeDetail(){
  lastSeenId=activeFig?activeFig.id:null;
  activeFig=null;
  const d=$('detail'); if(d) d.remove();
  unlockScroll();
  if(view==='poster') syncPoster(); else renderCurrent();
  revealLastSeen();
}

// Mark the row you just came from and, if it's off-screen (because you swiped
// to a different figure), bring it into view.
function revealLastSeen(){
  if(!lastSeenId||view==='stats') return;
  const row=document.querySelector(view==='list'?'.lrow[data-row="'+lastSeenId+'"]':'.cell[data-cell="'+lastSeenId+'"]');
  if(!row) return;
  row.classList.add('just-seen');
  const r=row.getBoundingClientRect();
  const pad=90;
  if(r.top<pad||r.bottom>window.innerHeight-pad){
    jumpIntoView(row,{block:'center'});
  }
  setTimeout(function(){ row.classList.remove('just-seen'); },2600);
}

// Step to the next/previous figure. Follows the list you came from, so a
// filtered or searched list steps within those results rather than jumping
// to figures you've filtered out.
function stepFigure(dir){
  if(!activeFig) return;
  let pool=(view==='list')?visible():figs;
  if(!pool.length) pool=figs;
  let i=-1;
  for(let n=0;n<pool.length;n++) if(pool[n].id===activeFig.id) i=n;
  if(i<0){ pool=figs; for(let n=0;n<pool.length;n++) if(pool[n].id===activeFig.id) i=n; }
  const j=i+dir;
  if(j<0||j>=pool.length) return;
  activeFig=pool[j];
  detailColor='Flesh';   // the tab is deliberately NOT reset — see openDetail
  history.replaceState({detail:activeFig.id},'');
  renderDetail();
  const d=$('detail'); if(d) d.scrollTop=0;
}
// ── the parts of the detail screen that change without changing figure ──
// Switching tab, logging a color and picking a shot all repaint these. They
// live in their own builders so renderDetail() (full build) and syncDetail()
// (in-place repaint) can never drift apart.
function chipsHTML(f){
  const mine=ownedColors(f.id),want=wantColors(f.id);
  const list=detailTab==='own'?mine:want;
  // Anything logged in a color the catalog has since dropped still gets a chip,
  // or it could never be cleared.
  return f.colors.concat(mine,want).filter(function(c,i,a){return a.indexOf(c)===i;}).map(function(c){
    const on=list.indexOf(c)>=0;
    const alsoOwned=detailTab==='want'&&mine.indexOf(c)>=0;
    const k=(f.cls||{})[c];
    return '<button class="chip '+(on?'on':'')+' '+(alsoOwned?'dim':'')+'" data-chip="'+esc(c)+'">'
      +'<i style="background:'+(HEX[c]||'#888')+'"></i>'+esc(c)
      +(k?'<span class="k" style="background:'+CLS_HEX[k]+'">'+k+'</span>':'')
      +(alsoOwned?'<span style="font-size:11px">\u2713 owned</span>':'')+'</button>';
  }).join('');
}
function hintText(){
  return detailTab==='own'
    ?'Tap each color you own. Owning any color fills the poster star.'
    :'Tap the colors you are still hunting.';
}
function tabLabel(which,f){
  const n=(which==='own'?ownedColors(f.id):wantColors(f.id)).length;
  return (which==='own'?'OWN':'WANT')+(n?' ('+n+')':'');
}
function activeShot(f){
  const shots=shotsFor(f);
  let a=shots[0];
  for(let i=0;i<shots.length;i++) if(shots[i].k===detailColor) a=shots[i];
  return a;
}

// Repaint the tab, the chips and the hero WITHOUT rebuilding the overlay.
// Rebuilding drops #detail and re-inserts it, which resets its scrollTop —
// so switching to WANT, or logging a color from halfway down the screen,
// threw you back to the top. The scroll position is the user's place in the
// screen and nothing they didn't ask for should move it.
function syncDetail(){
  const f=activeFig,d=$('detail');
  if(!f||!d) return;
  const shot=activeShot(f);
  const img=d.querySelector('.hero img');
  if(img&&img.getAttribute('src')!==shot.url){
    // A previous shot may have 404'd and been hidden by the fallback
    // listener; clear that state or the slot stays blank for a good image.
    img.dataset.upper=''; delete img.dataset.tried; img.style.display='';
    img.parentNode.classList.remove('nophoto','sim');
    img.setAttribute('src',shot.url); img.alt=dispName(f);
  }
  const hn=d.querySelector('.heroname'); if(hn) hn.textContent=shot.label;
  const fb=d.querySelectorAll('.film button');
  for(let i=0;i<fb.length;i++) fb[i].classList.toggle('on',fb[i].dataset.shot===detailColor);
  ['own','want'].forEach(function(t){
    const b=d.querySelector('[data-dtab="'+t+'"]');
    if(!b) return;
    b.classList.toggle('on',detailTab===t);
    b.textContent=tabLabel(t,f);
  });
  const cw=d.querySelector('.chips');
  if(cw){cw.className='chips '+(detailTab==='want'?'want-mode':'');cw.innerHTML=chipsHTML(f);}
  const h=d.querySelector('.hint'); if(h) h.textContent=hintText();
}

function renderDetail(){
  const f=activeFig; if(!f) return;
  const shots=shotsFor(f);
  const chips=chipsHTML(f);
  const active=activeShot(f);
  const html='<div class="detail" id="detail" role="dialog" aria-modal="true" aria-label="'+esc(dispName(f))+'"><div class="dtop">'
    +'<button class="back" id="dback" aria-label="Back"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg></button>'
    +'<div class="dtitle"><b>'+esc(dispName(f))+'</b><span>No. '+f.num
    +((f.rarity&&f.rarity!=='common')?' \u00b7 '+esc(f.rarity):'')+'</span></div></div>'
    +'<div class="dbody"><div class="hero">'
    +'<img src="'+esc(active.url)+'" alt="'+esc(dispName(f))+'" data-fallback="hide">'
    +'<span class="heroname">'+esc(active.label)+'</span></div>'
    +'<div class="film">'+shots.map(function(s){
      return '<button class="'+(s.k===detailColor?'on':'')+'" data-shot="'+esc(s.k)+'">'
        +'<img src="'+esc(s.url)+'" alt="'+esc(s.label)+'" loading="lazy" data-fallback="drop"></button>';
    }).join('')+'</div>'
    // The original name and the kana line are ALWAYS emitted, empty or not.
    // Only 114 of 236 figures carry a Japanese name and 24 a US release name,
    // so letting those lines appear and disappear moved the OWN/WANT buttons
    // up and down on every swipe. The slots are reserved in CSS instead and
    // fill in as the catalog does.
    +'<div class="dmeta">'
    +'<div class="orig">'+esc(subName(f))+'</div>'
    +'<div class="kana" lang="ja">'+esc(f.jp)+'</div>'
    +(f.origin?'<div class="note">'+esc(f.origin)+'</div>':'')
    +(f.notes?'<div class="note">'+esc(f.notes)+'</div>':'')
    +'</div><div class="tabs">'
    +'<button class="'+(detailTab==='own'?'on':'')+'" data-dtab="own">'+tabLabel('own',f)+'</button>'
    +'<button class="want '+(detailTab==='want'?'on':'')+'" data-dtab="want">'+tabLabel('want',f)+'</button>'
    +'</div><div class="chips '+(detailTab==='want'?'want-mode':'')+'">'+chips+'</div>'
    +'<div class="hint">'+hintText()+'</div></div></div>';
  const old=$('detail'); if(old) old.remove();
  document.body.insertAdjacentHTML('beforeend',html);
}

// Sheets sit in the browser history like the detail screen does. Without that,
// Android's Back button — the natural way to dismiss one — left the app.
let skipPop=false;
function showSheet(html){
  const had=!!$('sheetp');
  $('toast').classList.remove('on');      // or it floats over the sheet's buttons
  if(had) dropSheet();
  lockScroll();
  document.body.insertAdjacentHTML('beforeend','<div class="scrim" id="scrim"></div>'
    +'<div class="sheet-p" id="sheetp" role="dialog" aria-modal="true" tabindex="-1"><div class="grab"></div>'+html+'</div>');
  if(!had) history.pushState({sheet:1},'');
  $('sheetp').focus({preventScroll:true});
}
function dropSheet(){
  const s=$('scrim');if(s)s.remove();
  const p=$('sheetp');if(p)p.remove();
  unlockScroll();
}
function closeSheet(){
  if(!$('sheetp')) return;
  dropSheet();
  skipPop=true;history.back();
}
function scopeNote(){
  return filters.scope==='mine'
    ? 'Colors you have logged. "Green + Class B" finds figures where YOUR green one is a B.'
    : 'Every color the figure was made in, owned or not.';
}
// Repaint the chips in place. Rebuilding the sheet resets its scrollTop, and
// this sheet is long enough that tapping a class chip near the bottom would
// throw you back to the top — the same fault fixed on the detail screen.
function syncFilters(){
  const sp=$('sheetp'); if(!sp) return;
  const bs=sp.querySelectorAll('[data-f]');
  for(let i=0;i<bs.length;i++) bs[i].classList.toggle('on',filters[bs[i].dataset.f]===bs[i].dataset.v);
  const n=$('scopeNote'); if(n) n.textContent=scopeNote();
}

function openFilters(){
  function seg(name,val,label){
    return '<button class="chip '+(filters[name]===val?'on':'')+'" data-f="'+name+'" data-v="'+esc(val)+'">'+esc(label)+'</button>';
  }
  showSheet('<div class="sh-h">Filters</div>'
    +'<div class="fld">Ownership</div><div class="chips">'
    +seg('own','all','All')+seg('own','owned','Owned')+seg('own','missing','Missing')+seg('own','want','Want list')+'</div>'
    +'<div class="fld">Color and class apply to</div><div class="chips">'
    +seg('scope','catalog','The whole catalog')+seg('scope','mine','Only what I own')+'</div>'
    +'<div class="fnote" id="scopeNote">'+scopeNote()+'</div>'
    +'<div class="fld">Color</div><div class="chips">'+seg('color','','Any')
    +COLORS.map(function(c){return '<button class="chip '+(filters.color===c.k?'on':'')+'" data-f="color" data-v="'+esc(c.k)+'">'
      +'<i style="background:'+c.hex+'"></i>'+esc(c.k)+'</button>';}).join('')+'</div>'
    +'<div class="fld">Class</div><div class="chips">'+seg('cls','','Any')
    +['A','B','C'].map(function(L){return '<button class="chip '+(filters.cls===L?'on':'')+'" data-f="cls" data-v="'+L+'">'
      +'<span class="k" style="background:'+CLS_HEX[L]+'">'+L+'</span>Class '+L+'</button>';}).join('')+'</div>'
    +'<div class="fnote">Color and class are answered together \u2014 both must be true of the '
    +'SAME color, not of the figure in general.</div>'
    +'<button class="btn" id="clearF" style="margin-top:18px">Clear all filters</button>'
    +'<button class="btn gold" id="doneF">Done</button>');
}
// Small outbound-link glyph. Inline rather than an <img> so it inherits
// currentColor and costs no request — the settings sheet is opened rarely and
// should not wait on the network to look finished.
const EXT='<svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
  +'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  +'<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
// Every outbound link goes through here so none can ship without
// rel="noopener noreferrer" — target="_blank" without it hands the opened page
// a handle back to this one.
function extLink(href,title,sub,accent){
  return '<a class="lnk '+(accent||'')+'" href="'+href+'" target="_blank" rel="noopener noreferrer">'
    +'<span class="lnkt"><b>'+title+'</b><i>'+sub+'</i></span>'+EXT+'</a>';
}

// ── want list, as a printable sheet ────────────────────────────────────
// Opens a self-contained page and calls print(); the phone's own print dialog
// saves it as a PDF or shares it. No PDF library: the CSP is script-src 'self'
// and vendoring jsPDF would mean shipping ~300KB and relaxing it, to produce a
// worse-looking page than the browser's own print engine already makes.
//
// Images are the 450x450 ft.jpg files — the largest that exist for these
// figures. There is no higher-resolution tier to reach for.
function wantSheet(){
  const rows=figs.filter(function(f){return isWanted(f.id);});
  if(!rows.length){ toast('Nothing on your want list yet.'); return; }

  const card=rows.map(function(f){
    const cs=wantColors(f.id);
    const cls=f.cls||{};
    const chips=cs.map(function(c){
      const k=cls[c]||'';
      return '<span class="c"><i style="background:'+(HEX[c]||'#888')+'"></i>'
        +esc(c)+(k?' <b>'+k+'</b>':'')+'</span>';
    }).join('');
    return '<article>'
      +'<div class="ph"><img src="'+IMG+'/MUSCLEFigure'+f.id+'ft.jpg" alt=""></div>'
      +'<div class="no">#'+f.num+'</div>'
      +'<div class="nm">'+esc(dispName(f))+'</div>'
      +(f.jp?'<div class="jp" lang="ja">'+esc(f.jp)+'</div>':'')
      +'<div class="cc">'+chips+'</div></article>';
  }).join('');

  const total=rows.reduce(function(n,f){return n+wantColors(f.id).length;},0);
  const when=new Date().toLocaleDateString(undefined,{year:'numeric',month:'long',day:'numeric'});

  const doc='<!doctype html><html lang="en"><head><meta charset="utf-8">'
    +'<title>M.U.S.C.L.E. want list</title>'
    +'<meta name="viewport" content="width=device-width,initial-scale=1">'
    +'<style>'
    +'@page{margin:12mm}'
    +'*{box-sizing:border-box;margin:0}'
    +'body{font:13px/1.4 -apple-system,system-ui,"Segoe UI",Roboto,sans-serif;color:#111;background:#fff;padding:16px}'
    +'header{border-bottom:3px solid #111;padding-bottom:8px;margin-bottom:14px}'
    +'h1{font-size:21px;letter-spacing:.4px}'
    +'header p{color:#555;font-size:12.5px;margin-top:3px}'
    +'.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}'
    // break-inside avoids a figure being sliced across a page break
    +'article{border:1px solid #bbb;border-radius:8px;padding:9px;text-align:center;'
      +'break-inside:avoid;page-break-inside:avoid}'
    +'.ph{aspect-ratio:1/1;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden}'
    +'.ph img{max-width:100%;max-height:100%;object-fit:contain}'
    +'.no{font-weight:700;font-size:12px;color:#666;margin-top:5px}'
    +'.nm{font-weight:700;font-size:13.5px;line-height:1.25}'
    +'.jp{font-size:12px;color:#444;margin-top:1px}'
    +'.cc{margin-top:5px;display:flex;flex-wrap:wrap;gap:3px;justify-content:center}'
    +'.c{font-size:10.5px;border:1px solid #bbb;border-radius:20px;padding:1px 6px;'
      +'display:inline-flex;align-items:center;gap:3px;white-space:nowrap}'
    +'.c i{width:8px;height:8px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.4)}'
    +'.c b{font-size:9.5px}'
    +'footer{margin-top:16px;border-top:1px solid #bbb;padding-top:7px;color:#666;font-size:11.5px}'
    // The toolbar is screen-only: it must never appear on the printed page.
    +'#bar{position:sticky;top:0;background:#111;color:#fff;padding:10px;margin:-16px -16px 14px;'
      +'display:flex;gap:8px;align-items:center;font-size:13px}'
    +'#bar button{font:inherit;font-weight:700;border:0;border-radius:8px;padding:8px 14px;'
      +'background:#FFD700;color:#241713;cursor:pointer}'
    +'#bar span{color:#bbb}'
    +'@media print{#bar{display:none}body{padding:0}}'
    +'</style></head><body>'
    +'<div id="bar"><button type="button">Save as PDF / Print</button>'
    +'<span>or use your browser\u2019s share menu</span></div>'
    +'<header><h1>M.U.S.C.L.E. \u2014 still hunting</h1>'
    +'<p>'+rows.length+' figure'+(rows.length===1?'':'s')+' \u00b7 '+total+' color'
    +(total===1?'':'s')+' wanted \u00b7 '+when+'</p></header>'
    +'<div class="grid">'+card+'</div>'
    +'<footer>Generated by M.U.S.C.L.E. Collector \u00b7 musclemen.app</footer>'
    +'</body></html>';

  const w=window.open('','_blank');
  if(!w){ toast('Allow pop-ups to build the sheet.'); return; }
  w.document.open(); w.document.write(doc); w.document.close();
  // Wired from here, not with an onclick: the popup inherits this page's CSP,
  // which silently blocks inline handlers there as well.
  w.document.querySelector('#bar button').addEventListener('click',function(){ w.print(); });
}

function openSettings(){
  showSheet('<div class="sh-h">Settings<button class="sh-x" id="closeS" aria-label="Close">'
    +'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" '
    +'stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'
    +'<div class="fld">Your collection</div>'
    +'<button class="btn out" id="expBtn">Export collection</button>'
    +'<button class="btn in" id="impBtn">Import collection</button>'
    +'<input type="file" id="impFile" accept="application/json" hidden>'
    +'<div class="fnote">Saved only on this device. '+backupText()+'</div>'
    +'<div class="fld">Share</div>'
    +'<button class="btn" id="shareBtn">Share my poster</button>'
    +'<button class="btn want" id="wantShareBtn">Share want list as text</button>'
    +'<button class="btn want" id="wantBtn">Want list \u2192 printable sheet</button>'
    +'<div class="fld">Catalog</div><button class="btn" id="reloadBtn">Reload catalog and pictures</button>'
    +'<button class="btn" id="updBtn">'+(updReady?UPD_GO:UPD_ASK)+'</button>'
    // Coffee lives with the links now — it is a destination like the rest, and a
    // lone solid yellow button below them read as a second "Done".
    +'<div class="fld">Links</div><div class="lnks">'
    +extLink('https://buymeacoffee.com/btring','Buy me a coffee',
             'Keeps this free and ad-free','coffee')
    +extLink('https://github.com/shkankin/muscle-images','Source on GitHub',
             'The app and every image live in this repo')
    +extLink('https://github.com/shkankin/muscle-images/issues/new','Report a bug',
             'Open an issue \u2014 a GitHub account is needed')
    +extLink('https://wingkongtoyexchange.com','Wing Kong Toy Exchange',
             'Buying &amp; selling vintage toys')
    +'</div>'
    // Every block of prose sits together at the foot of the sheet, so the
    // things you can DO are all above the things you merely read.
    +'<div class="fld">Credits &amp; about</div><div class="creds">'
    +'<p>Catalog data is based on the <b>Master Checklist</b> compiled by '
    +'<b>Brian Bonanno</b>.</p>'
    +'<p>Figure photography came from <b>University of M.U.S.C.L.E.</b>, '
    +'now defunct \u2014 thanks to everyone who documented this line before the '
    +'sites went dark.</p>'
    +'<p class="abt">All 236 figures of the first-generation M.U.S.C.L.E. line. '
    +'A free, non-commercial fan project, not affiliated with Mattel or Bandai.'
    +'<br><span style="opacity:.7">Version '+APP_VERSION+'</span></p></div>'
    +'<button class="btn gold" id="doneS" style="margin-top:16px">Done</button>');
}
function toast(msg,ms){
  const t=$('toast');t.textContent=msg;t.classList.add('on');
  clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove('on');},ms||1800);
}

// ── sharing ────────────────────────────────────────────────────────────
function wantText(){
  const rows=figs.filter(function(f){return isWanted(f.id);});
  if(!rows.length) return '';
  return 'M.U.S.C.L.E. figures I\u2019m hunting:\n'+rows.map(function(f){
    return '#'+f.num+' '+dispName(f)+' \u2014 '+wantColors(f.id).map(function(c){
      const k=(f.cls||{})[c];return c+(k&&k!=='C'?' (class '+k+')':'');}).join(', ');
  }).join('\n')+'\n\nmusclemen.app';
}
async function shareWants(){
  const text=wantText();
  if(!text){toast('Nothing on your want list yet. Open a figure and tap WANT.',3200);return;}
  if(navigator.share&&matchMedia('(pointer:coarse)').matches){
    try{await navigator.share({text:text});return;}
    catch(e){if(e&&e.name==='AbortError') return;}
  }
  try{await navigator.clipboard.writeText(text);toast('Want list copied');}
  catch(e){toast('Could not copy the list');}
}
function loadPic(src){
  return new Promise(function(done){
    const im=new Image();im.crossOrigin='anonymous';
    im.onload=function(){done(im);};im.onerror=function(){done(null);};im.src=src;
  });
}
// The whole sheet as one picture, laid out like the printed poster: 13 across,
// the first three rows stepped around the wordmark, found figures lit up.
async function drawPoster(){
  const W=1150,k=W/836,H=Math.round(1284*k),cv=document.createElement('canvas');
  cv.width=W;cv.height=H;const x=cv.getContext('2d');
  const lw=512*k,lh=lw*943/1924,lx=160*k,ly=-12*k;
  const art=await loadPic('data:image/svg+xml;charset=utf-8,'
    +encodeURIComponent(posterArt(W,H,{cx:lx+lw/2,cy:ly+lh*.45,w:lw})));
  if(art) x.drawImage(art,0,0,W,H);
  const logo=await loadPic('images/muscle_burst.webp');
  if(logo) x.drawImage(logo,lx,ly,lw,lh);
  const pics=await Promise.all(figs.map(async function(f){
    return (await loadPic(thumb(f.id)))||loadPic(IMG+'/MUSCLEFigure'+f.id+'f_poster.png');}));
  try{await document.fonts.load('40px Anton');}catch(e){}
  const slots=[];
  for(let r=0;slots.length<figs.length;r++) for(let c=0;c<13;c++){
    if(r<3&&c>r&&c<12-r) continue;
    slots.push([30+c*60.4,38+r*57.1]);
  }
  const star=new Path2D('M12 2.4l2.95 6.1 6.65.92-4.85 4.63 1.2 6.6L12 17.5 6.05 20.65l1.2-6.6L2.4 9.42l6.65-.92z');
  const S=46*k;let n=0;
  figs.forEach(function(f,i){
    const on=isOwned(f.id),X=slots[i][0]*k,Y=slots[i][1]*k;if(on) n++;
    x.fillStyle='#060607';x.fillRect(X,Y,S,S);
    if(pics[i]){x.globalAlpha=on?1:.3;x.drawImage(pics[i],X+S*.08,Y+S*.04,S*.84,S*.84);x.globalAlpha=1;}
    x.lineWidth=2.2*k;x.strokeStyle=on?'#FFD700':'#6B5F45';x.strokeRect(X,Y,S,S);
    x.fillStyle='#fff';x.font='italic '+Math.round(8.5*k)+'px Georgia,serif';x.fillText(f.num,X+3*k,Y+S-3.5*k);
    const q=(on?13:8)*k;x.save();x.translate(X+S-q-2*k,Y+S-q-2*k);x.scale(q/24,q/24);
    x.fillStyle=on?'#FFD700':'#fff';x.fill(star);x.restore();
  });
  x.fillStyle='#2A0E06';x.font=Math.round(30*k)+'px Anton,sans-serif';
  const big=n+' of '+TOTAL;x.fillText(big,30*k,H-20*k);
  const bw=x.measureText(big).width;
  x.font='600 '+Math.round(14*k)+'px "Barlow Semi Condensed",sans-serif';x.fillText('figures found',30*k+bw+9*k,H-21*k);
  x.fillStyle='#fff';x.textAlign='right';x.fillText('musclemen.app',806*k,H-21*k);
  return {canvas:cv,n:n};
}
async function sharePoster(){
  showSheet('<div class="sh-h">My poster</div><div class="pshot" id="pshot"><p>Building your poster\u2026</p></div>'
    +'<div class="pair" id="pbtns" hidden><button class="btn gold" id="pShare">Share</button>'
    +'<button class="btn" id="pSave">Save picture</button></div><button class="btn" id="doneF">Done</button>');
  let r=null;
  try{r=await drawPoster();}catch(e){}
  const box=$('pshot');if(!box) return;                  // closed while drawing
  const blob=r&&await new Promise(function(ok){try{r.canvas.toBlob(ok,'image/jpeg',.9);}catch(e){ok(null);}});
  if(!blob){box.innerHTML='<p>Could not build the picture. Check your connection and try again.</p>';return;}
  r.canvas.setAttribute('role','img');
  r.canvas.setAttribute('aria-label','Your poster: '+r.n+' of '+TOTAL+' figures found');
  box.textContent='';box.appendChild(r.canvas);
  const file=new File([blob],'my-muscle-poster.jpg',{type:'image/jpeg'});
  const can=!!(navigator.canShare&&navigator.canShare({files:[file]}));
  $('pShare').hidden=!can;$('pSave').classList.toggle('gold',!can);$('pbtns').hidden=false;
  // Sharing has to start from a fresh tap; by the time the picture is drawn the
  // browser no longer counts the first one.
  $('pShare').addEventListener('click',function(){
    navigator.share({files:[file],text:r.n+' of '+TOTAL+' M.U.S.C.L.E. figures found'}).catch(function(){});});
  $('pSave').addEventListener('click',function(){saveFile(blob,file.name);});
}
function saveFile(blob,name){
  const a=document.createElement('a'),u=URL.createObjectURL(blob);
  a.href=u;a.download=name;a.click();setTimeout(function(){URL.revokeObjectURL(u);},20000);
}

// ── poster art ─────────────────────────────────────────────────────────
// The printed 1985 mail-away poster is ONE airbrushed scene, not scattered
// starbursts: a cream-to-pink glow behind the wordmark, dark speed lines
// fanning down out of it over mauve, a green burst cropped by the right edge a
// third of the way down, and a huge fire burst climbing out of the bottom-left
// corner. Drawn here as SVG from the poster's own proportions and sampled
// colors, so it costs no download and stays sharp at any size.
//
// Coordinates are in units of the printed sheet, 836 x 1284. A phone's sheet
// is up to ten times taller than that, so nothing is simply stretched: each
// piece keeps its share of the HEIGHT, while its spikes scale with the WIDTH.
//   W,H   size of the sheet in px
//   logo  {cx,cy,w} — where the wordmark really is; the glow hugs it
function posterArt(W,H,logo){
  const U=836,V=1284,k=W/U,tall=Math.max(1,H/(V*k)),grow=Math.pow(tall,.36);
  const n=function(v){return Math.round(v*10)/10;};
  const poly=function(p){return 'M'+p.map(function(q){return n(q[0])+' '+n(q[1]);}).join('L')+'Z';};

  // Speed lines. x = cx + slope * f(y): straight on the real proportions, and
  // on a tall sheet easing toward vertical so the fan lasts the whole page.
  const cx=logo.cx,y0=logo.cy+logo.w*.10,bend=1/(1+.55*Math.log(tall)),span=V*k;
  const fx=function(s,y){return cx+s*span*Math.pow(Math.max(0,(y-y0)/(H-y0)),bend);};
  const edge=function(s){const o=[];for(let i=0;i<=16;i++){const y=y0+(H-y0)*Math.pow(i/16,1.6);o.push([fx(s,y),y]);}return o;};
  const RAYS=[[-2.5,.62],[-1.25,.2],[-.68,.13],[-.36,.075],[-.165,.075],[.03,.035],[.19,.085],[.335,.06],[.5,.1],[.98,.17],[2.2,.55]];
  let rays='',lines='';
  RAYS.forEach(function(r,i){
    [1,.68,.36].forEach(function(f){          // nested bands read as a soft edge
      rays+='<path d="'+poly(edge(r[0]-r[1]*f/2).concat(edge(r[0]+r[1]*f/2).reverse()))+'"/>';});
    for(let j=0;j<5;j++){
      const s=r[0]+r[1]*(((j*37+i*17)%50)/50-.5);
      lines+='<path d="M'+edge(s).map(function(q){return n(q[0])+' '+n(q[1]);}).join('L')+'"/>';}
  });

  // Green burst: distances in from the right edge, and up/down from its middle.
  const g=k*grow*(tall>1.6?1.15:1),gy=H*.366;
  const green=poly([[-30,-150],[3,-130],[71,-78],[126,-123],[150,-68],[208,-85],[168,-32],[268,5],[162,28],
    [186,120],[101,76],[-4,182],[-30,190]].map(function(q){return [W-q[0]*g,gy+q[1]*g];}));

  // Fire burst: three spikes on top, then spikes down its right flank for as
  // long as the sheet runs.
  const f=k*grow,top=H*.497,fy=function(y){return top+(y-638)*f;};
  const fire=[[-20,fy(850)],[0,fy(835)],[14,fy(772)],[82,fy(890)],[190,fy(638)],[262,fy(920)],[350,fy(800)],[366,fy(948)]];
  const tips=[630,604,572,642,590],dips=[460,503,478,520,470],gap=[282,76,150,70,190],run=[75,76,84,72,80];
  let y=775;fire.push([tips[0],fy(y)]);
  for(let i=0;i<60;i++){
    y+=gap[i%5]*(i===0?1:.95);fire.push([dips[i%5],fy(y)]);if(fy(y)>H+40) break;
    y+=run[i%5];fire.push([tips[(i+1)%5],fy(y)]);if(fy(y)>H+40) break;
  }
  fire.push([fire[fire.length-1][0],H+60],[-20,H+60]);
  const fireD=poly(fire.map(function(q){return [q[0]*k,q[1]];}));
  const sw=n(6.5*k*Math.min(grow,1.7));

  return '<svg xmlns="http://www.w3.org/2000/svg" width="'+n(W)+'" height="'+n(H)+'" viewBox="0 0 '+n(W)+' '+n(H)+'" preserveAspectRatio="none">'
   +'<defs>'
   +'<linearGradient id="paBase" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8F627B"/><stop offset=".2" stop-color="#A0708A"/>'
     +'<stop offset=".42" stop-color="#97698A"/><stop offset=".56" stop-color="#7C4F74"/><stop offset=".74" stop-color="#63395F"/><stop offset="1" stop-color="#563659"/></linearGradient>'
   +'<linearGradient id="paEdge"><stop offset="0" stop-color="#2A1D30" stop-opacity=".5"/><stop offset=".17" stop-color="#2A1D30" stop-opacity="0"/>'
     +'<stop offset=".84" stop-color="#2A1D30" stop-opacity="0"/><stop offset="1" stop-color="#2A1D30" stop-opacity=".5"/></linearGradient>'
   +'<linearGradient id="paRay" gradientUnits="userSpaceOnUse" x1="0" y1="'+n(y0)+'" x2="0" y2="'+n(H)+'"><stop offset="0" stop-color="#2C2134" stop-opacity="0"/>'
     +'<stop offset="'+(.16/Math.sqrt(tall)).toFixed(3)+'" stop-color="#2C2134" stop-opacity=".2"/><stop offset=".45" stop-color="#271D2F" stop-opacity=".33"/><stop offset="1" stop-color="#231A2B" stop-opacity=".36"/></linearGradient>'
   +'<radialGradient id="paGlow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate('+n(logo.cx)+' '+n(logo.cy)+') scale('+n(logo.w*.63)+' '+n(logo.w*.43)+')">'
     +'<stop offset="0" stop-color="#FFF8EE"/><stop offset=".5" stop-color="#FFEBDD"/><stop offset=".66" stop-color="#FCBDB2" stop-opacity=".95"/>'
     +'<stop offset=".82" stop-color="#E08F98" stop-opacity=".6"/><stop offset="1" stop-color="#C47A8C" stop-opacity="0"/></radialGradient>'
   +'<linearGradient id="paGreen" x1="0" y1=".2" x2="1" y2=".6"><stop offset="0" stop-color="#4C8A44"/><stop offset=".45" stop-color="#58984A"/><stop offset="1" stop-color="#93BB6E"/></linearGradient>'
   +'<radialGradient id="paFire" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(0 '+n(H)+') scale('+n(W*.62)+' '+n(H*.27)+')">'
     +'<stop offset="0" stop-color="#FDBA3C"/><stop offset=".42" stop-color="#FCB038"/><stop offset=".66" stop-color="#F68A31"/><stop offset=".84" stop-color="#DB572D"/><stop offset="1" stop-color="#BC3C2E"/></radialGradient>'
   +'</defs>'
   +'<rect width="100%" height="100%" fill="url(#paBase)"/>'
   +'<g fill="url(#paRay)">'+rays+'</g>'
   +'<g fill="none" stroke="url(#paRay)" stroke-width="'+n(Math.max(1,1.5*k))+'">'+lines+'</g>'
   +'<rect width="100%" height="100%" fill="url(#paEdge)"/>'
   +'<rect width="100%" height="'+n(logo.cy+logo.w*.45)+'" fill="url(#paGlow)"/>'
   +'<path d="'+green+'" fill="url(#paGreen)" stroke="#8CC878" stroke-width="'+n(4*k*Math.min(grow,1.7))+'" stroke-miterlimit="12"/>'
   +'<path d="'+fireD+'" fill="url(#paFire)" stroke="#EC7430" stroke-width="'+sw+'" stroke-miterlimit="12"/>'
   +'</svg>';
}

let artKey='';
// .bursts is stretched over the whole page by CSS, so this only has to redraw
// when that box really changes. Mobile browsers fire resize every time the URL
// bar slides away, and rebuilding on each one made scrolling stutter.
function renderBursts(){
  const el=$('bursts');
  if(view!=='poster'){el.innerHTML='';artKey='';return;}
  const W=el.clientWidth,H=el.clientHeight,im=document.querySelector('.masthead img');
  if(!W||!H||!im) return;
  const a=im.getBoundingClientRect(),o=el.getBoundingClientRect();
  const key=[W,H,Math.round(a.width)].join();
  if(key===artKey) return;
  artKey=key;
  el.innerHTML=posterArt(W,H,{cx:a.left+a.width/2-o.left,cy:a.top+a.height*.45-o.top,w:a.width});
}

function setView(v){
  view=v;
  document.body.className='v-'+v;
  ['poster','list','stats'].forEach(function(k){$('v-'+k).classList.toggle('on',k===v);});
  const kids=$('nav').children;
  for(let i=0;i<kids.length;i++) kids[i].classList.toggle('on',kids[i].dataset.view===v);
  if(v==='list') renderList();
  if(v==='stats') renderStats();
  if(v==='poster') renderPoster();
  renderBursts();        // draws the art, or clears it off the poster
  jumpTo(0);
}
function renderCurrent(){
  if(view==='poster'){renderPoster();renderBursts();}
  else if(view==='list') renderList();
  else renderStats();
}

// ── hold a poster cell to open it ──────────────────────────────────────
// Tap stays the one-touch star. Before this the sheet had no way at all to
// show a name or log a color: you had to find the same figure in the list.
let hold=null,held=false;
function dropHold(){if(hold){clearTimeout(hold.t);hold=null;}}
document.addEventListener('pointerdown',function(e){
  dropHold();held=false;
  const c=e.target.closest&&e.target.closest('[data-cell]');
  if(!c||e.button||activeFig) return;
  hold={x:e.clientX,y:e.clientY,t:setTimeout(function(){
    hold=null;held=true;noteHint();
    try{if(navigator.vibrate)navigator.vibrate(18);}catch(err){}
    openDetail(c.dataset.cell);},480)};
});
document.addEventListener('pointermove',function(e){
  if(hold&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>10) dropHold();});
['pointerup','pointercancel','scroll'].forEach(function(t){document.addEventListener(t,dropHold,{passive:true});});
// Right-click does the same with a mouse. On Android this event IS the long
// press, so the default image menu has to be suppressed either way.
document.addEventListener('contextmenu',function(e){
  const c=e.target.closest&&e.target.closest('[data-cell]');
  if(!c) return;
  e.preventDefault();dropHold();
  if(!activeFig){held=e.pointerType==='touch';noteHint();openDetail(c.dataset.cell);}
});
function noteHint(){try{localStorage.setItem('muscle-hint','1');}catch(e){}}
function hinted(){try{return !!localStorage.getItem('muscle-hint');}catch(e){return true;}}

document.addEventListener('click',function(e){
  if(held){held=false;e.preventDefault();return;}      // the finger lifting after a hold
  const nav=e.target.closest('#nav button');
  if(nav){setView(nav.dataset.view);return;}

  const c=e.target.closest('[data-cell]');
  if(c){
    togglePosterOwn(c.dataset.cell);
    const on=isOwned(c.dataset.cell);
    c.classList.toggle('owned',on);c.setAttribute('aria-pressed',String(on));
    namePill(figById(c.dataset.cell),on);
    if(on&&!saveColl.failed&&!hinted()){noteHint();toast('Star filled. Hold any figure for its name, colors and class.',4200);}
    try{if(navigator.vibrate)navigator.vibrate(8);}catch(err){}
    return;
  }
  const r=e.target.closest('[data-row]');
  if(r){openDetail(r.dataset.row);return;}

  if(e.target.closest('#dback')){history.back();return;}
  // These three repaint in place — a full renderDetail() would reset the
  // overlay's scrollTop and bounce you to the top of the screen mid-task.
  const dt=e.target.closest('[data-dtab]');
  if(dt){detailTab=dt.dataset.dtab;syncDetail();return;}
  const sh=e.target.closest('[data-shot]');
  if(sh){detailColor=sh.dataset.shot;syncDetail();return;}
  const ch=e.target.closest('[data-chip]');
  if(ch&&activeFig){
    const col=ch.dataset.chip;
    if(detailTab==='own') toggleOwnColor(activeFig.id,col); else toggleWantColor(activeFig.id,col);
    syncDetail();return;
  }

  if(e.target.closest('#filterBtn')){openFilters();return;}
  if(e.target.closest('#zoom')){stepZoom();return;}
  if(e.target.closest('#gear')){openSettings();return;}
  const fx=e.target.closest('[data-f]');
  if(fx){filters[fx.dataset.f]=fx.dataset.v;syncFilters();renderList();return;}
  
  if(e.target.closest('#clearF')){filters={own:'all',color:'',cls:'',scope:'catalog'};closeSheet();renderList();return;}
  if(e.target.closest('#showAll')){filters={own:'all',color:'',cls:'',scope:'catalog'};$('search').value='';renderList();return;}
  if(e.target.closest('#doneF')||e.target.closest('#doneS')||e.target.closest('#closeS')||e.target.id==='scrim'){closeSheet();return;}

  if(e.target.closest('#shareBtn')){sharePoster();return;}
  if(e.target.closest('#wantShareBtn')){shareWants();return;}
  if(e.target.closest('#wantBtn')){closeSheet();wantSheet();return;}
  if(e.target.closest('#expBtn')){
    saveFile(new Blob([JSON.stringify(coll,null,1)],{type:'application/json'}),
      'muscle-collection-'+new Date().toISOString().slice(0,10)+'.json');
    try{localStorage.setItem('muscle-backup',String(Date.now()));}catch(err){}
    if(view==='stats') renderStats();
    toast('Collection exported');return;
  }
  if(e.target.closest('#impBtn')){$('impFile').click();return;}
  const im=e.target.closest('[data-imp]');
  if(im){finishImport(im.dataset.imp==='merge'?mergeColl(coll,pending):pending);return;}
  if(e.target.closest('#updGo')){restartToUpdate();return;}
  if(e.target.closest('#updLater')){showUpdate('');return;}
  if(e.target.closest('#updBtn')){if(updReady) restartToUpdate(); else checkForUpdate();return;}
  if(e.target.closest('#reloadBtn')){
    if(!navigator.onLine){toast('You are offline \u2014 keeping the saved copy.',2600);return;}
    // Drops the saved pictures too: they are kept for a day before the app looks
    // for a newer one, and this button is how you skip that wait.
    const go=function(){location.reload();};
    if(window.caches) caches.delete('muscle-images').then(go,go); else go();
    return;
  }
});

let pending=null;
function finishImport(next){
  coll=next;pending=null;saveColl();closeSheet();renderCurrent();toast('Collection imported');
}
document.addEventListener('change',async function(e){
  if(e.target.id!=='impFile'||!e.target.files||!e.target.files[0]) return;
  const file=e.target.files[0];e.target.value='';
  let data=null;
  try{data=cleanColl(JSON.parse(await file.text()));}catch(err){}
  if(!data){toast('That is not a collection backup. Nothing was changed.',3600);return;}
  const a=tally(data),b=tally(coll);
  if(!b.own&&!b.want){finishImport(data);return;}
  // Import overwrites the only copy there is, so it never does that unasked.
  pending=data;
  showSheet('<div class="sh-h">Import collection</div>'
    +'<div class="creds"><p>The file has <b>'+a.own+' owned</b> and <b>'+a.want+' wanted</b>.</p>'
    +'<p>This device has <b>'+b.own+' owned</b> and <b>'+b.want+' wanted</b>.</p></div>'
    +'<button class="btn gold" data-imp="merge">Combine both</button>'
    +'<button class="btn in" data-imp="replace">Replace what is on this device</button>'
    +'<button class="btn" id="doneF">Cancel</button>');
});
// Swipe across the detail screen to walk the set. Ignored on the filmstrip
// (it scrolls horizontally itself) and on anything that scrolls sideways.
let swx=0,swy=0,swt=0,swok=false;
document.addEventListener('touchstart',function(e){
  if(!activeFig||!e.changedTouches.length){swok=false;return;}
  if(e.target.closest('.film')){swok=false;return;}
  const t=e.changedTouches[0];
  swx=t.clientX;swy=t.clientY;swt=Date.now();swok=true;
},{passive:true});
document.addEventListener('touchend',function(e){
  if(!swok||!activeFig||!e.changedTouches.length) return;
  swok=false;
  const t=e.changedTouches[0];
  const dx=t.clientX-swx, dy=t.clientY-swy;
  if(Date.now()-swt>700) return;                 // a slow drag isn't a swipe
  if(Math.abs(dx)<60) return;                    // too short to be deliberate
  if(Math.abs(dx)<Math.abs(dy)*1.5) return;      // that was a scroll
  stepFigure(dx<0?1:-1);
},{passive:true});

// Arrow keys do the same thing on a desktop.
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&$('sheetp')){closeSheet();return;}
  if(!activeFig) return;
  if(e.key==='ArrowRight') stepFigure(1);
  else if(e.key==='ArrowLeft') stepFigure(-1);
  else if(e.key==='Escape') history.back();
});

$('search').addEventListener('input',renderList);
window.addEventListener('popstate',function(){
  if(skipPop){skipPop=false;return;}
  if($('sheetp')) dropSheet(); else if(activeFig) closeDetail();
});
let rt,lastW=window.innerWidth;
window.addEventListener('resize',function(){
  clearTimeout(rt);rt=setTimeout(function(){
    if(window.innerWidth!==lastW){lastW=window.innerWidth;if(view==='poster') applyZoom();}
    renderBursts();},200);
});
// Anything else that changes the page's size (a font swap, late art) redraws too.
if(window.ResizeObserver) new ResizeObserver(function(){renderBursts();}).observe($('bursts'));
window.addEventListener('storage',function(e){if(e.key===COLL_KEY||e.key===null) refreshFromStorage();});
document.addEventListener('visibilitychange',function(){if(!document.hidden) refreshFromStorage();});

// ── image fallbacks ───────────────────────────────────────────────
// The CSP blocks inline handlers, and 'error' does not bubble, so this
// listens in the capture phase. data-fallback says what to do:
//   chain → poster cell, list thumb: .webp → .png → 'ft' photo → keshi ghost
//   hide  → drop the image out of the layout (the detail hero says "No photo yet")
//   drop  → remove the whole filmstrip button; an empty frame helps nobody
// Before hide or drop, a color with no photo tries its _sim picture: the flesh
// photo recolored by scripts/make-simulated.js. Asking for the real one first
// means a new photo takes over the moment it is uploaded.
// A few files in the repo use an uppercase .JPG, so every mode retries
// that once before giving up — GitHub Pages is case-sensitive.
document.addEventListener('error',function(e){
  const t=e.target;
  if(!t||t.tagName!=='IMG'||!t.dataset.fallback||restarting) return;
  if(!t.dataset.upper&&/\.jpg$/i.test(t.src)&&t.src.indexOf('.JPG')<0){
    t.dataset.upper='1'; t.src=t.src.replace(/\.jpg$/i,'.JPG'); return;
  }
  const mode=t.dataset.fallback;
  if(/f_poster\.webp$/.test(t.src)){ t.src=t.src.replace(/\.webp$/,'.png'); return; }
  const sim=(mode==='hide'||mode==='drop')&&t.src.match(/(MUSCLEFigure\d{3}(?:db|lb|r|g|o|s|p|m)t)\.JPG$/);
  if(sim){ t.src=IMG+'/'+sim[1]+'_sim.webp'; return; }
  if(mode==='chain'){
    if(!t.dataset.tried){
      t.dataset.tried='1'; t.dataset.upper='';
      const m=t.src.match(/MUSCLEFigure(\d{3})f_poster\.png$/);
      if(m){ t.src=IMG+'/MUSCLEFigure'+m[1]+'ft.jpg'; return; }
    }
    const g=document.createElement('span'); g.className='ghost';
    if(t.parentNode) t.replaceWith(g);
    return;
  }
  if(mode==='hide'){
    t.style.display='none';
    if(t.parentNode.classList.contains('hero')) t.parentNode.classList.add('nophoto');
    return;
  }
  if(mode==='drop'){ const b=t.closest('button'); if(b) b.hidden=true; return; }
},true);

// People buy from these pictures, so a stand-in always says that it is one.
document.addEventListener('load',function(e){
  const t=e.target;
  if(t.tagName!=='IMG'||!t.parentNode.classList.contains('hero')) return;
  const sim=/_sim\.webp$/.test(t.src);
  t.parentNode.classList.toggle('sim',sim);
  t.alt=t.alt.replace(/ \(simulated color\)$/,'')+(sim?' (simulated color)':'');
},true);

// ── updates ───────────────────────────────────────────────────────
// Brought over from the MOTU Collector app. A new version waits until the bar is
// tapped; nothing else restarts the app, because a file picker or the share
// screen also hides the page and a restart there would lose your place.
function showUpdate(text,busy){
  document.body.classList.toggle('updon',!!text);
  $('upd').innerHTML=text?'<div class="upd"><button id="updGo"'+(busy?' disabled':'')+'>'+text+'</button>'
    +(busy?'':'<button id="updLater">Later</button>')+'</div>':'';
}
function offerUpdate(){
  if(restarting) return;
  updReady=true;showUpdate('Update ready \u2014 tap to restart');
  if($('updBtn')) $('updBtn').textContent=UPD_GO;
}
async function restartToUpdate(){
  if(restarting) return;
  if(saveColl.failed&&!restartToUpdate.warned){
    restartToUpdate.warned=true;
    toast('Your latest changes could not be saved here. Export your collection before you restart.',5000);return;
  }
  restarting=true;showUpdate('Updating\u2026',true);
  if($('updBtn')){$('updBtn').disabled=true;$('updBtn').textContent='Updating\u2026';}
  const reg=await navigator.serviceWorker.getRegistration().catch(function(){});
  if(!reg||!reg.waiting){location.reload();return;}
  navigator.serviceWorker.addEventListener('controllerchange',function(){location.reload();},{once:true});
  // The new version can't take over while the old one has a download open, so ask
  // the old one to end them. Never window.stop() or clear an <img> here: that is
  // what makes the switch hang (see sw.js).
  if(navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({type:'FINISH'});
  reg.waiting.postMessage({type:'SKIP_WAITING'});
  setTimeout(function(){
    const t='Finishing a download. It will restart by itself.';
    showUpdate(t,true);if($('updBtn')) $('updBtn').textContent=t;
  },6000);
}
async function checkForUpdate(){
  const b=$('updBtn'),sw=navigator.serviceWorker;
  const reg=sw&&await sw.getRegistration().catch(function(){});
  if(!reg){toast('Reload the page to get the newest version.',3200);return;}
  b.disabled=true;b.textContent='Checking\u2026';
  try{
    await reg.update();
    if(reg.installing) toast('New version found. Downloading it now.',3200);
    else if(!reg.waiting) toast('You have the latest version. A new release can take about 10 minutes to show up.',4000);
  }catch(e){toast('Could not check for updates. Are you online?',3200);}
  b.disabled=false;b.textContent=updReady?UPD_GO:UPD_ASK;
}

// ── service worker ────────────────────────────────────────────────
if('serviceWorker' in navigator){
  window.addEventListener('load',function(){
    // 'none': never let the browser's own cache answer for sw.js.
    navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(function(reg){
      const offer=function(){if(reg.waiting&&navigator.serviceWorker.controller) offerUpdate();};
      offer();
      reg.addEventListener('updatefound',function(){
        const w=reg.installing;
        if(w) w.addEventListener('statechange',function(){if(w.state==='installed') offer();});
      });
      // Browsers only look for a new version when a page LOADS. An installed app
      // brought back from the background just resumes, so it has to ask.
      const look=function(){if(!document.hidden) reg.update().catch(function(){});};
      document.addEventListener('visibilitychange',look);
      setInterval(look,30*60*1000);
    }).catch(function(){});
  });
  // Another window already switched over: this one is still the old version.
  navigator.serviceWorker.addEventListener('message',function(e){
    if(e.data&&e.data.type==='UPDATE_AVAILABLE'&&e.data.version!==APP_VERSION) offerUpdate();
  });
  // Save the whole sheet for offline use: about 1.5MB, once, after things have
  // settled. "Works offline" used to mean "whatever you had already scrolled
  // past", which is no help in a hall with no signal.
  navigator.serviceWorker.ready.then(function(){setTimeout(savePictures,5000);});
}
async function savePictures(){
  if(!window.caches||!navigator.onLine||(navigator.connection&&navigator.connection.saveData)) return;
  if(!navigator.serviceWorker.controller) return;
  try{
    const cache=await caches.open('muscle-images'),todo=[];
    for(let i=0;i<figs.length;i++) if(!await cache.match(thumb(figs[i].id))) todo.push(thumb(figs[i].id));
    const next=async function(){while(todo.length&&!restarting){try{await fetch(todo.shift());}catch(e){return;}}};
    await Promise.all([next(),next(),next()]);
  }catch(e){}
}

(async function init(){
  loadColl();
  await loadFigs();
  // The poster is the app's face, so it always opens there. Desktop is the
  // one exception: the poster is a phone-shaped artifact and a wide screen
  // carries far more in list form. Deliberately NOT remembered — a single tap
  // on List used to pin the app to it permanently.
  history.scrollRestoration='manual';
  setView(window.innerWidth>=1001?'list':'poster');
})();
