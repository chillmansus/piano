// Chạy app trong Chrome ẩn với micro giả phát tiếng piano. node e2e.mjs <bài hiển thị> <bài được đánh> <cổng> <thư mục tạm>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { SONGS } from '../js/songs.js';
import { loadProgram } from './piano-samples.mjs';
const [shown, played, port, dir] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const SR = 48000, play = loadProgram(0), notes = SONGS[played].notes, slow = 1.15;
const len = Math.max(...notes.map((n) => n.t + n.d)) * slow + 5, x = new Float32Array(Math.ceil((len + 1) * SR));
for (const n of notes) { const s = play(n.midi, SR, n.d * slow, 0.2), o = Math.floor((n.t * slow + 2) * SR); for (let i = 0; i < s.length && o + i < x.length; i++) x[o + i] += s[i]; }
const wav = Buffer.alloc(44 + x.length * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + x.length * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(x.length * 2, 40);
for (let i = 0; i < x.length; i++) wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i] + (Math.random() - 0.5) * 0.002)) * 32767), 44 + i * 2);
writeFileSync(`${dir}/in.wav`, wav);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}/profile`, '--no-first-run',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${dir}/in.wav%noloop`, '--window-size=1280,760', '--mute-audio', 'http://localhost:8765/'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let code = 0;
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) { await wait(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page' && p.url.includes('8765')); } catch {} }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const waiting = new Map(), errors = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)(m.result); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); };
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true })).result.value;
  const shot = async (name) => writeFileSync(`${dir}/${name}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  await send('Runtime.enable'); for (let i = 0; i < 50 && !(await ev('!!window.__piano')); i++) await wait(100);
  await ev(`(()=>{const s=document.getElementById('song');s.value='${shown}';s.onchange({target:s})})()`);
  await wait(200); await shot('intro');
  await ev(`document.getElementById('cardGo').click()`);
  const t0 = Date.now(); const stuck = []; let s, stall = 0, mark = 0, before = 0, mid = false;
  while (Date.now() - t0 < len * 1000) {
    await wait(100); s = await ev('__piano()');
    if (!mid && Date.now() - t0 > len * 450) { mid = true; await shot('mid'); }
    if (s.ended) break;
    if (s.stepIdx !== before) { before = s.stepIdx; mark = Date.now(); } else if (mark) { if (Date.now() - mark > 700 && !stuck.includes(s.stepIdx)) stuck.push(s.stepIdx); stall = Math.max(stall, Date.now() - mark); }
  }
  await wait(200); await shot('end');
  console.log(`hiện "${SONGS[shown].title}", đánh "${SONGS[played].title}": ${s.stepIdx}/${s.steps} bước, xong=${s.ended}, sai=${s.wrong}, đứng lâu nhất ${stall}ms, nghe=${s.listening}, nhịp nghe ms: ${JSON.stringify(s.gaps)}, lỗi JS: ${errors.length ? errors : 'không'}`);
  console.log('  đứng ở bước:', stuck.join(' ') || 'không');
  console.log('  nốt bị coi là sai:', s.wrongLog.map((q) => `#${q.step} nghe ${q.heard} chờ ${q.want}`).join(' | ') || 'không');
  await send('Browser.close');
} catch (e) { console.log('hỏng:', e); code = 1; } finally { chrome.kill(); process.exit(code); }
