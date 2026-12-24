// Bấm thử các nút trong Chrome ẩn. node ui.mjs <cổng> <thư mục tạm>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const [port, dir] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}/profile`, '--no-first-run', '--mute-audio', '--window-size=1280,760', 'http://localhost:8765/'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) { await wait(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('8765')); } catch {} }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const w = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { w.get(m.id)(m.result); w.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); };
  const send = (method, params = {}) => new Promise((r) => { w.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
  const shot = async (n) => writeFileSync(`${dir}/${n}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  const click = (sel) => ev(`document.querySelector('${sel}').click()`), st = () => ev('__piano()');
  const mouse = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) { await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1 }); await wait(60); } };
  await send('Runtime.enable'); for (let i = 0; i < 50 && !(await ev('!!window.__piano')); i++) await wait(100);
  // không có micro: phải báo, không được hỏng; bấm chuột vẫn luyện được (Twinkle, tay phải)
  await click('#hand [data-v=R]'); await click('#cardGo'); await wait(1800);
  console.log(JSON.stringify(await st()), await ev(`document.getElementById('card').hidden+' '+document.readyState+' '+document.visibilityState`));
  const mic = await ev(`document.getElementById('sourceText').textContent`); console.log('chưa có micro ->', mic); assert.notEqual(mic, 'Micro đang nghe');
  const rect = await ev(`(()=>{const r=document.getElementById('stage').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()`);
  const pos = await ev(`(async()=>{const {SONGS}=await import('./js/songs.js');const n=SONGS[0].notes.map(x=>x.midi);return [Math.min(...n),Math.max(...n)]})()`);
  console.log('dải nốt', pos.join('-'), 'khung', rect.map(Math.round).join(','));
  let before = (await st()).stepIdx;
  // quét qua các phím trắng cho tới khi trúng nốt đang chờ
  for (let x = rect[0] + 10; x < rect[0] + rect[2] && (await st()).stepIdx === before; x += 22) await mouse(x, rect[1] + rect[3] - 25);
  assert.equal((await st()).stepIdx, before + 1); console.log('bấm chuột đúng nốt -> qua bước');
  await click('#skip'); assert.equal((await st()).stepIdx, before + 2); await click('#back'); assert.equal((await st()).stepIdx, before + 1); console.log('bỏ qua / lùi: đạt');
  // lặp đoạn: từ bước hiện tại tới 3 bước sau
  await click('#loop'); for (let i = 0; i < 3; i++) await click('#skip'); await click('#loop');
  const a = before + 1; await click('#skip'); await wait(1500);
  assert.equal((await st()).stepIdx, a); console.log('lặp đoạn quay về đầu: đạt'); await click('#loop'); assert.equal((await st()).loop, null);
  // nghe mẫu
  await click('#mode [data-v=demo]'); await click('#restart'); await click('#cardGo'); const s0 = (await st()).songT; await wait(1500);
  const s1 = await st(); assert(s1.songT > s0 + 0.8 && s1.playing); await shot('demo'); console.log('nghe mẫu: đạt');
  // mở file MIDI
  await ev(`(()=>{const b=[0x4d,0x54,0x68,0x64,0,0,0,6,0,0,0,1,0,96,0x4d,0x54,0x72,0x6b,0,0,0,12,0,0x90,60,80,96,0x80,60,0,0,0xff,0x2f,0];const d=new DataTransfer();d.items.add(new File([new Uint8Array(b)],'bai cua toi.mid'));const f=document.getElementById('file');f.files=d.files;f.onchange({target:f})})()`);
  await wait(300); assert.equal(await ev(`document.getElementById('cardTitle').textContent`), 'bai cua toi'); console.log('mở file MIDI: đạt');
  await ev(`(()=>{const d=new DataTransfer();d.items.add(new File(['xin chào đây là chữ thôi'],'x.mid'));const f=document.getElementById('file');f.files=d.files;f.onchange({target:f})})()`);
  await wait(300); console.log('file hỏng ->', await ev(`document.getElementById('cardText').textContent`));
  // đánh tự do
  await click('#mode [data-v=free]'); await click('#cardGo'); await wait(200);
  for (const f of [0.45, 0.52, 0.6]) await mouse(rect[0] + rect[2] * f, rect[1] + rect[3] - 5); await wait(300); await shot('free');
  assert(await ev(`document.getElementById('heard').textContent`)); console.log('đánh tự do hiện tên:', await ev(`document.getElementById('heard').textContent`));
  await click('#mode [data-v=practice]'); await click('#openSettings'); await wait(200); await shot('settings');
  await ev(`document.getElementById('settings').close()`);
  await send('Page.reload'); await wait(500); for (let i = 0; i < 50 && !(await ev('!!window.__piano')); i++) await wait(100); assert.equal((await st()).mode, 'practice'); console.log('tải lại trang: đạt');
  console.log('lỗi JS:', errors.length ? errors : 'không'); if (errors.length) code = 1;
  await send('Browser.close');
} catch (e) { console.log('HỎNG:', e.message); code = 1; } finally { chrome.kill(); process.exit(code); }
