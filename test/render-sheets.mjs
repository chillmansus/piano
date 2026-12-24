// Engraves random scores to images with Verovio (loaded from a CDN, test only). node render-sheets.mjs <port> <out> <from> <to> [real|hard|signs|times]
import { writeFileSync, mkdirSync } from 'node:fs';
import { open } from './chrome.mjs';
import { makeScore } from './score.mjs';
import { makeReal } from './score-real.mjs';
import { makeHard } from './score-hard.mjs';
import { makeSigns, makeTimes } from './score-signs.mjs';
const [port, out, from, to, real] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await open(+port, `${out}/chrome${port}`);
await b.ev(`new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/verovio@4.3.1/dist/verovio-toolkit-wasm.js';s.onload=()=>{verovio.module.onRuntimeInitialized=()=>{window.tk=new verovio.toolkit();ok()}};s.onerror=no;document.head.append(s)})`);
await b.ev(`window.draw=async(xml,font,scale)=>{
  tk.setOptions({font,scale:100,pageWidth:2100,pageHeight:2970,adjustPageHeight:false,header:'none',footer:'none',breaks:'auto',pageMarginLeft:100,pageMarginRight:100,pageMarginTop:120});
  tk.loadData(xml);const pages=[];
  for(let p=1;p<=tk.getPageCount();p++){
    const svg=tk.renderToSVG(p);document.body.innerHTML=svg;const el=document.body.firstElementChild,o=el.getBoundingClientRect(),W=Math.round(o.width*scale),H=Math.round(o.height*scale);
    const boxes=[];for(const c of ['clef','keyAccid','accid','rest','meterSig','notehead','dots','tie','octave'])for(const g of el.querySelectorAll(c==='meterSig'?'g.meterSig use':'g.'+c)){const r=g.getBoundingClientRect();if(!r.width)continue;const u=(g.tagName==='use'?[g]:[...g.querySelectorAll('use')]).map(u=>(u.getAttribute('xlink:href')||u.getAttribute('href')||'').slice(1,5));boxes.push([c,u.join('+'),(r.left-o.left)*scale,(r.top-o.top)*scale,r.width*scale,r.height*scale].map(v=>typeof v==='number'?Math.round(v*10)/10:v))}
    const im=new Image();im.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(el));await im.decode();
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,W,H);g.drawImage(im,0,0,W,H);
    const d=g.getImageData(0,0,W,H).data,a=new Uint8Array(W*H);for(let i=0;i<a.length;i++)a[i]=d[i*4];
    const z=new Uint8Array(await new Response(new Blob([a]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());let s='';for(let i=0;i<z.length;i+=8192)s+=String.fromCharCode(...z.subarray(i,i+8192));
    pages.push({w:W,h:H,boxes,gz:btoa(s)});
  }return pages}`);
const FONTS = ['Bravura', 'Leipzig', 'Leland', 'Gootville', 'Petaluma'];
for (let s = +from; s <= +to; s++) {
  const sc = real === 'times' ? makeTimes(s) : real === 'signs' ? makeSigns(s) : real === 'hard' ? makeHard(s) : real ? makeReal(s) : makeScore(s, { measures: 14, level: s % 4 ? 2 : 1 }), font = FONTS[s % 5], pages = await b.ev(`draw(${JSON.stringify(sc.xml)},'${font}',${[1, 0.8, 1.2][s % 3]})`);
  writeFileSync(`${out}/s${s}.json`, JSON.stringify({ font, key: sc.key, beats: sc.beats, up: sc.up, starts: sc.starts, has: sc.has, truth: sc.truth, pages }));
}
console.log('done', from, to, b.errors.join());
await b.close(); process.exit();
