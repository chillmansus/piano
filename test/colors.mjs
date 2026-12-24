// The player's own colours: the arithmetic, then the Colors tab at one size. node colors.mjs <port> <dir> <w> <h>
import assert from 'node:assert/strict';
import { open, wait } from './chrome.mjs';
import { SKINS } from '../js/skins.js';
import { SWATCHES, toHsl, fromHsl, recolor, readable, contrast, mixer, mixed } from '../js/colors.js';
for (const [, c] of SWATCHES) {
  const back = fromHsl(toHsl(c)); for (const i of [1, 3, 5]) assert(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(c.slice(i, i + 2), 16)) < 2, c);
  for (const paper of ['#faf6ec', '#0b0f16']) assert(contrast(readable(c, paper), paper) >= 4.5, `${c} on ${paper}`);
  assert.equal(mixed(c, mixer()), c); const g = mixed(c, mixer({ sat: 0 })); assert(toHsl(g)[1] < 0.03, g);
  for (const s of SKINS) { const [m, a] = recolor(s.R.map((x) => `#${x}`), c); assert.equal(m, c); assert.match(a, /^#[0-9a-f]{6}$/); }
}
assert.equal(readable('#000000', '#faf6ec'), '#000000'); assert(contrast(readable('#000000', '#0b0f16'), '#0b0f16') >= 4.5);
console.log('arithmetic ok');
const [port, dir, w = 390, h = 844] = process.argv.slice(2), p = await open(+port, dir, ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']), ev = (s) => p.ev(s), click = (s) => ev(`document.querySelector(${JSON.stringify(s)}).click()`);
await p.send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: +w < 1000 });
await p.go('http://127.0.0.1:8765/'); await p.until('window.__piano'); await ev('localStorage.clear()'); await p.go('http://127.0.0.1:8765/'); await wait(600); await p.until('window.__piano');
const accent = () => ev("getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()"), saved = () => ev("JSON.parse(localStorage.getItem('piano')).paint"), was = await accent();
await wait(500); await p.shot(`${dir}/home.png`);
await click('#home .themes'); await wait(500); await click('#kind [data-v=color]'); await wait(900); await p.shot(`${dir}/plain.png`);
await click('[data-k=R] [data-c="#22c7c0"]'); await click('[data-k=L] [data-c="#ff8a1f"]'); assert.equal((await saved()).R, '#22c7c0'); assert.notEqual(await accent(), was);
await click('[data-k=ui] [data-c="#7d5cff"]'); const mine = await accent();
await ev("(()=>{for(const [i,v] of [['hue',120],['sat',140]]){const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input'))}})()");
await wait(2600); await p.shot(`${dir}/own.png`);
const fit = await ev("(()=>{const d=document.getElementById('themes'),bad=[];for(const b of d.querySelectorAll('button,input,label')){if(!b.offsetParent||b.closest('#groups,#grid'))continue;const r=b.getBoundingClientRect();if(r.left<0||r.right>innerWidth+1)bad.push(b.id||b.title);if(b.matches('.swatches>*')&&(r.width<40||r.height<40))bad.push('small '+b.title)}return [d.scrollWidth-d.clientWidth<=3,bad,document.querySelectorAll('.swatches [aria-pressed=true]').length]})()");
await ev("(()=>{const e=document.querySelector('[data-k=L] input');e.value='#123456';e.dispatchEvent(new Event('input'))})()"); assert.equal((await saved()).L, '#123456'); assert(await ev("document.querySelector('[data-k=L] .any').classList.contains('on')"));
await click('#kind [data-v=skin]'); await wait(700); assert(await ev("!document.getElementById('ownNote').hidden")); await p.shot(`${dir}/notes.png`); await click('#grid button:nth-child(5)'); assert.equal((await saved()).R, '#22c7c0'); await click('#themes .close');
await click('#songs .open'); await wait(300); await click('#cardGo'); await p.until('__piano().listening'); await wait(1500); await p.shot(`${dir}/fall.png`); await click('#view'); await wait(700); await p.shot(`${dir}/staff.png`);
await p.go('http://127.0.0.1:8765/'); await wait(500); await p.until('window.__piano'); assert.equal(await accent(), mine); // kept after a restart
await click('#home .settings'); await wait(200); await p.shot(`${dir}/settings.png`); await click('#settings .themes'); await wait(300); assert(await ev("document.getElementById('themes').open && !document.getElementById('settings').open"));
await click('#kind [data-v=color]'); await click('#random'); assert((await saved()).R); await click('#plain'); assert.equal((await saved()).R, ''); assert.notEqual(await accent(), mine); assert(await ev("document.getElementById('plain').disabled"));
console.log(`${w}x${h}`, 'fits', JSON.stringify(fit), 'errors:', p.errors.join() || 'none'); await p.close();
