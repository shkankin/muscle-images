// Makes a stand-in picture for every catalogued color that has no photo, by
// recoloring that figure's flesh photo.
//
//   MUSCLEFigure###ft.jpg  ->  MUSCLEFigure###<c>t_sim.webp
//
// This is not a tint. The reference is every color photo shot on the plain white
// backdrop, whose flesh twin has the same sculpt, camera and light. Comparing each
// pair from darkest to lightest gives the color that plastic turns at every depth
// of shadow, and that curve is applied to the figure being recolored. Tested blind
// (each figure made without its own photo as a reference), the results came out
// closer to the real photo than two real photos of the same color are to each
// other. Green, Salmon and Magenta have a single reference, so could not be.
//
// A real photo always wins: the app only asks for a _sim file when there is no
// photo, and labels it. Re-run after adding photos; it rebuilds everything and
// removes stand-ins that are no longer needed.
//
//   node scripts/make-simulated.js        (needs playwright, see make-thumbs.js)
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const ROOT=path.resolve(__dirname,'..'),DIR=path.join(ROOT,'images');
const SUF={'Dark Blue':'db','Light Blue':'lb',Red:'r',Green:'g','Neon Orange':'o',Salmon:'s',Purple:'p',Magenta:'m'};
const figs=JSON.parse(fs.readFileSync(path.join(ROOT,'figures.json'),'utf8'));
const files={};fs.readdirSync(DIR).forEach(n=>files[n.toLowerCase()]=n);
const photo=(id,s)=>files[('MUSCLEFigure'+id+s+'t.jpg').toLowerCase()];
const uri=n=>'data:image/jpeg;base64,'+fs.readFileSync(path.join(DIR,n)).toString('base64');

function inPage(){
  // Colors are handled in Lab, where distances match what eyes see.
  const lin=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);},unl=v=>255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055);
  const ff=t=>t>.008856?Math.cbrt(t):7.787*t+16/116,fi=t=>t>.206893?t*t*t:(t-16/116)/7.787;
  const toLab=(r,g,b)=>{r=lin(r);g=lin(g);b=lin(b);const x=ff((.4124*r+.3576*g+.1805*b)/.95047),y=ff(.2126*r+.7152*g+.0722*b),z=ff((.0193*r+.1192*g+.9505*b)/1.08883);return[116*y-16,500*(x-y),200*(y-z)];};
  const toRgb=(L,a,b)=>{const y=(L+16)/116,X=.95047*fi(y+a/500),Y=fi(y),Z=1.08883*fi(y-b/200);return[3.2406*X-1.5372*Y-.4986*Z,-.9689*X+1.8758*Y+.0415*Z,.0557*X-.2040*Y+1.0570*Z].map(v=>unl(Math.max(0,Math.min(1,v))));};
  async function load(u){const bm=await createImageBitmap(await(await fetch(u)).blob()),c=new OffscreenCanvas(bm.width,bm.height),x=c.getContext('2d',{willReadFrequently:true});x.drawImage(bm,0,0);const W=bm.width,H=bm.height,d=x.getImageData(0,0,W,H).data,lab=new Float32Array(W*H*3);for(let i=0;i<W*H;i++){const q=toLab(d[i*4],d[i*4+1],d[i*4+2]);lab.set(q,i*3);}return{W,H,d,lab};}
  // how much of each pixel is plastic: the backdrop is neutral gray, plastic is not
  function mask(im,lo=7,hi=17){const{W,H,lab}=im,a=new Float32Array(W*H);for(let i=0;i<W*H;i++){const c=Math.hypot(lab[i*3+1],lab[i*3+2]),t=Math.max(0,Math.min(1,(c-lo)/(hi-lo)));a[i]=t*t*(3-2*t);}
   // fill small washed-out highlights: anything not reachable from the frame through backdrop, and small
   const seen=new Uint8Array(W*H);for(let s=0;s<W*H;s++){if(seen[s]||a[s]>.5)continue;const st=[s],r=[];seen[s]=1;let edge=false;while(st.length){const i=st.pop();r.push(i);const x=i%W,y=(i/W)|0;if(!x||!y||x===W-1||y===H-1)edge=true;for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const j=Y*W+X;if(!seen[j]&&a[j]<=.5){seen[j]=1;st.push(j);}}}if(!edge&&r.length<60)for(const i of r)a[i]=1;}
   return a;}
  function inside(im,a){const{W,H}=im,o=[];for(let y=3;y<H-3;y++)for(let x=3;x<W-3;x++){const i=y*W+x;if(a[i]>.98&&a[i-3]>.98&&a[i+3]>.98&&a[i-3*W]>.98&&a[i+3*W]>.98)o.push(i);}return o;}
  const N=40;
  // photo -> its plastic, sorted dark to light in N equal slices
  function ramp(im){const a=mask(im),px=inside(im,a).sort((p,q)=>im.lab[p*3]-im.lab[q*3]),r=[];for(let k=0;k<N;k++){const s=px.slice(Math.floor(k*px.length/N),Math.floor((k+1)*px.length/N)),m=[0,0,0];for(const i of s)for(let c=0;c<3;c++)m[c]+=im.lab[i*3+c]/s.length;r.push(m);}return{r,mid:(r[N/2-1][0]+r[N/2][0])/2,n:px.length,a};}
  // curve: flesh brightness relative to that figure's own middle tone -> color
  function learn(pairs){const X=[];for(let x=-34;x<=24;x+=2)X.push(x);return X.map(x=>{const m=[0,0,0];let w=0;for(const p of pairs){const f=p.f.r.map(v=>v[0]-p.f.mid);let k=0;while(k<N-1&&f[k+1]<x)k++;const k2=Math.min(N-1,k+1),t=f[k2]===f[k]?0:Math.max(0,Math.min(1,(x-f[k])/(f[k2]-f[k])));let L=p.c.r[k][0]*(1-t)+p.c.r[k2][0]*t;if(x<f[0])L+=(x-f[0])*.9;if(x>f[N-1])L+=(x-f[N-1])*.9;m[0]+=L;for(const c of[1,2])m[c]+=p.c.r[k][c]*(1-t)+p.c.r[k2][c]*t;w++;}return{x,v:m.map(q=>q/w)};});}
  const at=(cv,x)=>{if(x<=cv[0].x)return cv[0].v;const e=cv[cv.length-1];if(x>=e.x)return e.v;const k=Math.floor((x-cv[0].x)/2),t=(x-cv[k].x)/2;return cv[k].v.map((v,c)=>v*(1-t)+cv[k+1].v[c]*t);};
  function paint(im,R,cv){const{W,H,lab}=im,o=new Uint8ClampedArray(W*H*4),out=new Float32Array(W*H*3);for(let i=0;i<W*H;i++){const a=R.a[i],L=lab[i*3];let v;const g=[L,lab[i*3+1]*(1-a)*.15,lab[i*3+2]*(1-a)*.15];if(a>0){const q=at(cv,L-R.mid);v=[g[0]*(1-a)+q[0]*a,g[1]*(1-a)+q[1]*a,g[2]*(1-a)+q[2]*a];}else v=g;out.set(v,i*3);const r=toRgb(...v);o[i*4]=r[0];o[i*4+1]=r[1];o[i*4+2]=r[2];o[i*4+3]=255;}return{W,H,d:o,lab:out};}
  async function url(im,t='image/png',q){const c=new OffscreenCanvas(im.W,im.H);c.getContext('2d').putImageData(new ImageData(im.d,im.W,im.H),0,0);const u=new Uint8Array(await(await c.convertToBlob({type:t,quality:q})).arrayBuffer());let s='';for(let n=0;n<u.length;n+=8192)s+=String.fromCharCode.apply(null,u.subarray(n,n+8192));return`data:${t};base64,`+btoa(s);}
  window.isStudio=im=>{const{W,H,d}=im;let n=0,w=0;const add=(X,Y)=>{const o=(Y*W+X)*4,hi=Math.max(d[o],d[o+1],d[o+2]),lo=Math.min(d[o],d[o+1],d[o+2]);n++;if(lo>200&&hi-lo<22)w++;};
    for(let X=0;X<W;X+=2){add(X,1);add(X,H-2);}for(let Y=0;Y<H;Y+=2){add(1,Y);add(W-2,Y);}return w/n>.9;};
  window.reference=async(fu,cu)=>{const c=await load(cu);return isStudio(c)?{f:slim(ramp(await load(fu))),c:slim(ramp(c))}:null;};
  const slim=r=>({r:r.r,mid:r.mid});
  window.curveFrom=learn;
  window.recolor=async(fu,curves)=>{const im=await load(fu),R=ramp(im),o={};for(const c in curves)o[c]=(await url(paint(im,R,curves[c]),'image/webp',.84)).split(',')[1];return o;};
}
(async()=>{
  const b=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
  const pages=await Promise.all([0,1,2,3].map(async()=>{const p=await b.newPage();await p.evaluate(inPage);return p;}));
  const pool=async(jobs,fn)=>{let i=0;await Promise.all(pages.map(async p=>{while(i<jobs.length) await fn(p,jobs[i++]);}));};
  const refs={},checks=[];
  for(const f of figs) for(const c in SUF){const n=photo(f.id,SUF[c]);if(n) checks.push({id:f.id,c,n});}
  await pool(checks,async(p,j)=>{const r=await p.evaluate(([f,c])=>reference(f,c),[uri(photo(j.id,'f')),uri(j.n)]);if(r)(refs[j.c]=refs[j.c]||[]).push(r);});
  const curves={};for(const c in SUF) if(refs[c]) curves[c]=await pages[0].evaluate(r=>curveFrom(r),refs[c]);
  console.log('references: '+Object.keys(SUF).map(c=>c+' '+(refs[c]||[]).length).join(', '));
  const jobs=figs.map(f=>({id:f.id,want:f.colors.filter(c=>SUF[c]&&curves[c]&&!photo(f.id,SUF[c]))})).filter(j=>j.want.length);
  const made=new Set();let bytes=0;
  await pool(jobs,async(p,j)=>{const cv={};j.want.forEach(c=>cv[c]=curves[c]);
    const o=await p.evaluate(([f,cv])=>recolor(f,cv),[uri(photo(j.id,'f')),cv]);
    for(const c in o){const n='MUSCLEFigure'+j.id+SUF[c]+'t_sim.webp',d=Buffer.from(o[c],'base64');fs.writeFileSync(path.join(DIR,n),d);made.add(n);bytes+=d.length;}});
  const old=fs.readdirSync(DIR).filter(n=>/^MUSCLEFigure\d{3}[a-z]{1,2}t_sim\.webp$/.test(n)&&!made.has(n));old.forEach(n=>fs.unlinkSync(path.join(DIR,n)));
  await b.close();
  console.log(`${made.size} pictures made (${(bytes/1e6).toFixed(1)}MB), ${old.length} no longer needed and removed`);
})().catch(e=>{console.error(e);process.exit(1);});
