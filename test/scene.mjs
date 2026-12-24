// Big pictures of chosen backgrounds on one sheet. node scene.mjs <port> <dir> <out.png> <id,id,...>
import { open } from './chrome.mjs';
const [port, dir, out, ids] = process.argv.slice(2), p = await open(+port, dir);
await p.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 860, deviceScaleFactor: 1, mobile: false });
await p.go('http://127.0.0.1:8765/test/gallery.html?k=none&w=8&h=8'); await p.until('window.done', 60000);
console.log(await p.ev(`(async()=>{const {createGfx}=await import('../js/gfx.js'),{BACKGROUNDS}=await import('../js/scenes.js');const g=createGfx(document.createElement('canvas'));document.body.innerHTML='<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px" id=z></div>';for(const id of ${JSON.stringify(ids.split(','))}){const c=document.createElement('canvas');c.width=990;c.height=560;c.style.width='100%';g.thumb(c,{bg:BACKGROUNDS.find(b=>b.id===id),t:11});z.append(c);}return JSON.stringify(g.errors)})()`));
await p.shot(out); await p.close();
