// Makes the small .webp copies the app actually loads. The originals stay put.
//
//   MUSCLEFigure###f_poster.png  ->  MUSCLEFigure###f_poster.webp   (300px)
//   muscle_burst / muscle_logo / kinnikuman .png  ->  .webp         (same size)
//
// The poster art PNGs average 160KB, so one scroll down the sheet was a 38MB
// download. A cell is at most ~100 CSS px wide, so 300px covers a 3x phone.
//
// Only makes what is missing or older than its .png. Pass --all to redo them
// all (needed after a fresh clone if you replaced a .png somewhere else, since
// git does not keep file dates).
//
//   npm i playwright            (outside the repo; point NODE_PATH at it)
//   node scripts/make-thumbs.js [--all]
const fs=require('fs'),path=require('path'),{chromium}=require('playwright');
const DIR=path.resolve(__dirname,'../images'),ALL=process.argv.includes('--all');
const ART=['muscle_burst.png','muscle_logo.png','kinnikuman.png'];
const jobs=fs.readdirSync(DIR).filter(f=>/^MUSCLEFigure\d{3}f_poster\.png$/.test(f)||ART.includes(f))
  .map(f=>({src:path.join(DIR,f),out:path.join(DIR,f.replace(/\.png$/,'.webp')),max:ART.includes(f)?0:300,q:ART.includes(f)?.9:.82}))
  .filter(j=>ALL||!fs.existsSync(j.out)||fs.statSync(j.out).mtimeMs<fs.statSync(j.src).mtimeMs);
(async()=>{
  if(!jobs.length){console.log('Everything is up to date.');return;}
  const b=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
  let i=0,before=0,after=0;
  await Promise.all([0,1,2,3].map(async()=>{
    const pg=await b.newPage();
    while(i<jobs.length){
      const j=jobs[i++],raw=fs.readFileSync(j.src);
      const out=await pg.evaluate(async({d,max,q})=>{
        const bm=await createImageBitmap(await(await fetch('data:image/png;base64,'+d)).blob());
        const k=max?Math.min(1,max/Math.max(bm.width,bm.height)):1;
        const c=new OffscreenCanvas(Math.round(bm.width*k),Math.round(bm.height*k)),x=c.getContext('2d');
        x.imageSmoothingQuality='high';x.drawImage(bm,0,0,c.width,c.height);
        const u=new Uint8Array(await(await c.convertToBlob({type:'image/webp',quality:q})).arrayBuffer());
        let s='';for(let n=0;n<u.length;n+=8192) s+=String.fromCharCode.apply(null,u.subarray(n,n+8192));
        return btoa(s);},{d:raw.toString('base64'),max:j.max,q:j.q});
      const buf=Buffer.from(out,'base64');fs.writeFileSync(j.out,buf);before+=raw.length;after+=buf.length;
    }}));
  await b.close();
  console.log(`${jobs.length} files: ${(before/1e6).toFixed(1)}MB -> ${(after/1e6).toFixed(1)}MB`);
})().catch(e=>{console.error(e);process.exit(1);});
