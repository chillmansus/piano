// Presses every button in a hidden Chrome. node ui.mjs <port> <dir>
import assert from 'node:assert/strict';
import { open, wait } from './chrome.mjs';
const [port, dir] = process.argv.slice(2), p = await open(+port, dir), { ev } = p;
const click = (s) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)throw Error('no ${s.replace(/'/g, '')}');e.click()})()`), st = () => ev('__piano()'), text = (id) => ev(`document.getElementById('${id}').textContent`);
const tap = async (m) => { const k = (await st()).keys.find((x) => x[0] === m); for (const type of ['mousePressed', 'mouseReleased']) { await p.send('Input.dispatchMouseEvent', { type, x: k[1], y: k[2], button: 'left', buttons: 1, clickCount: 1 }); await wait(30); } };
const ok = (s) => console.log('ok', s), song = (n) => ev(`[...document.querySelectorAll('.song .open')].find(b=>b.textContent.includes(${JSON.stringify(n)})).click()`);
try {
  await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
  await p.go('http://127.0.0.1:8765/'); assert(await p.until('window.__piano')); await ev('localStorage.clear();location.reload()'); await wait(500); await p.until('window.__piano');
  await song('Twinkle'); await click('#hand [data-v=R]'); await click('#cardGo'); await p.until('__piano().songT>=0', 5000); await wait(150);
  assert.notEqual(await text('sourceText'), 'Listening'); ok(`without a microphone it says: ${await text('sourceText')}`); if (!(await ev(`document.getElementById('card').hidden`))) { await ev(`document.getElementById('card').hidden=true`); if (!(await st()).playing) await click('#play'); await wait(200); }
  let s = await st(); await tap(s.waiting[0]); assert.equal((await st()).stepIdx, s.stepIdx + 1); ok('right key moves on');
  await wait(900); s = await st(); await tap(s.waiting[0] + 1); assert.equal((await st()).stepIdx, s.stepIdx); assert.equal((await st()).wrong, 1); ok('wrong key does not move and is counted');
  await click('#skip'); assert.equal((await st()).stepIdx, s.stepIdx + 1); await click('#back'); assert.equal((await st()).stepIdx, s.stepIdx); ok('skip and back');
  await click('#loop'); for (let i = 0; i < 3; i++) await click('#skip'); await click('#loop'); await click('#skip'); assert(await p.until(`__piano().stepIdx===${s.stepIdx}`, 4000)); await click('#loop'); assert.equal((await st()).loop, null); ok('loop');
  await click('#view'); assert.equal((await st()).view, 'staff'); await wait(700); s = await st(); await tap(s.waiting[0]); assert.equal((await st()).stepIdx, s.stepIdx + 1); ok('sheet view waits and moves on too');
  await click('#notes'); assert.match(await text('aboutText'), /Mozart/); await click('#about .close'); await click('#goHome'); await p.until(`__piano().screen==='home'`); ok('song notes, back to the shelf');
  await song('Für Elise'); await click('#cardAlt'); assert.match(await text('techs'), /Broken chords/); await ev(`[...document.querySelectorAll('#techs button')].find(b=>b.textContent.startsWith('Practise')).click()`); s = await st(); assert(s.playing && s.loop); ok(`practise a technique: loop ${s.loop.a.toFixed(1)} to ${s.loop.b.toFixed(1)} s`);
  await click('#notes'); await ev(`[...document.querySelectorAll('#techs button')].find(b=>b.textContent==='Exercise').click()`); await wait(100); ok(`exercise opens: ${(await st()).title}`); await click('#goHome'); await p.until(`__piano().screen==='home'`);
  await song('Slides'); s = await st(); assert.equal(s.steps, 4); ok('slides only wait for their first and last note'); await click('#mode [data-v=demo]'); await click('#cardGo'); const t0 = (await st()).songT; await wait(1500); assert((await st()).songT > t0 + 0.8); ok('listen first'); await click('#goHome'); await p.until(`__piano().screen==='home'`);
  await click('#home .themes'); await wait(300); await ev(`document.querySelector('#grid [data-id=halloween-night]').click()`); await click('#kind [data-v=skin]'); await wait(200); await ev(`document.querySelector('#grid [data-id=lava]')?.click()`); s = await st(); assert.equal(s.theme[0], 'halloween-night'); ok(`theme picked: ${s.theme}`);
  for (const k of ['bg', 'skin']) { await click(`#kind [data-v=${k}]`); await wait(100); console.log('  ', k, await ev(`document.querySelectorAll('#grid button').length`)); } await click('#auto'); assert((await st()).theme[0] !== 'halloween-night'); await click('#themes .close'); ok('automatic theme comes back');
  await ev(`(()=>{const b=[0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0,96,0x4d,0x54,0x72,0x6b,0,0,0,12,0,0x90,60,80,96,0x80,60,0,0,0xff,0x2f,0];const d=new DataTransfer();d.items.add(new File([new Uint8Array(b)],'my_song.mid'));dispatchEvent(new DragEvent('drop',{dataTransfer:d,cancelable:true}))})()`);
  assert(await p.until(`document.getElementById('cardTitle').textContent==='Your song is ready'`)); await ev(`document.getElementById('name').value='Renamed'`); await click('#cardGo'); await click('#goHome'); await p.until(`__piano().screen==='home'`); assert.match(await text('mine'), /Renamed/); ok('MIDI file dropped in, renamed');
  await ev(`(()=>{const d=new DataTransfer();d.items.add(new File(['just words'],'x.mid'));dispatchEvent(new DragEvent('drop',{dataTransfer:d,cancelable:true}))})()`); await p.until(`document.getElementById('cardTitle').textContent.includes('did not work')`); ok(`broken file: ${await text('cardText')}`); await click('#cardAlt'); await p.until(`__piano().screen==='home'`);
  await click('#free'); await click('#cardGo'); await wait(150); await tap(60); await wait(100); assert.match(await text('heard'), /C4/); ok('free play names the note');
  await ev('location.reload()'); await wait(600); await p.until('window.__piano'); assert.match(await text('mine'), /Renamed/); assert.equal((await st()).screen, 'home'); ok('songs are still there after a reload');
  await ev(`window.confirm=()=>true;document.querySelector('#mine .icon').click()`); assert.equal(await ev('document.querySelectorAll("#mine .song").length'), 0); ok('delete a song');
  assert.deepEqual(p.errors, []); console.log('ALL PASS');
} catch (e) { console.log('FAILED', e.message, p.errors.join('\n')); process.exitCode = 1; await p.shot(`${dir}/fail.png`); }
await p.close();
