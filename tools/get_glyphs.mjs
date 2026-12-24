// Takes the outlines of music symbols (font Leland by MuseScore, SIL Open Font License) from the Verovio engraver
// and writes js/glyphs.js. Run once: node tools/get_glyphs.mjs <port> <dir>
import { writeFileSync } from 'node:fs';
import { open } from '../test/chrome.mjs';
import { makeScore } from '../test/score.mjs';
const [port, dir] = process.argv.slice(2), b = await open(+port, dir);
await b.ev(`new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/verovio@4.3.1/dist/verovio-toolkit-wasm.js';s.onload=()=>{verovio.module.onRuntimeInitialized=()=>{window.tk=new verovio.toolkit();ok()}};s.onerror=no;document.head.append(s)})`);
const want = ['E050', 'E062', 'E0A2', 'E0A3', 'E0A4', 'E260', 'E261', 'E262', 'E240', 'E241', 'E242', 'E243', 'E4E3', 'E4E4', 'E4E5', 'E4E6', 'E4E7'], got = {};
for (let s = 1; s < 40 && Object.keys(got).length < want.length; s++) {
  const xml = makeScore(s, { measures: 14, level: 3 }).xml;
  const r = await b.ev(`(()=>{tk.setOptions({font:'Leland',scale:100,pageWidth:2100,pageHeight:2970,header:'none',footer:'none'});tk.loadData(${JSON.stringify(xml)});const d=new DOMParser().parseFromString(tk.renderToSVG(1),'image/svg+xml');return [...d.querySelectorAll('defs [id]')].map(e=>[e.id.slice(0,4),e.querySelector('path')?.getAttribute('d')||e.getAttribute('d')])})()`);
  for (const [k, d] of r) if (want.includes(k) && d) got[k] = d;
}
console.log(Object.keys(got).sort().join(' '), 'missing', want.filter((k) => !got[k]).join(' '), JSON.stringify(got).length);
writeFileSync(new URL('../js/glyphs.js', import.meta.url), `// Music symbols from the Leland font, copyright MuseScore BVBA, SIL Open Font License 1.1 (https://openfontlicense.org).\n// Outlines with y up; 250 units are one staff space. Made by tools/get_glyphs.mjs.\nexport const OUTLINES = ${JSON.stringify(got, null, 1)};\n`);
await b.close();
