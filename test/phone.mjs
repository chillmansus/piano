// Chụp và kiểm bố cục ở cỡ điện thoại. node phone.mjs <cổng> <thư mục> <rộng> <cao>
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const [port, dir, w, h] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(dir, { recursive: true });
const c = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}/profile`, '--no-first-run', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', 'about:blank'], { stdio: 'ignore' });
let page; for (let i = 0; i < 80 && !page; i++) { await wait(150); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const q = new Map(), errors = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { q.get(m.id)(m.result); q.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); };
const send = (method, params = {}) => new Promise((r) => { q.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); return r.exceptionDetails ? 'LỖI ' + r.exceptionDetails.exception.description : r.result.value; };
const shot = async (n) => writeFileSync(`${dir}/${n}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
const check = (name) => ev(`(()=>{const bad=[];for(const e of document.querySelectorAll('header button,header select,footer button,#bar,dialog[open] button,dialog[open] select,dialog[open] input')){const r=e.getBoundingClientRect();if(!r.width)continue;if(r.left<-1||r.right>innerWidth+1)bad.push(e.id+' tràn');if(e.scrollWidth>e.clientWidth+1&&e.tagName==='BUTTON')bad.push(e.id+' cắt chữ')}const s=document.getElementById('stage').getBoundingClientRect();return '${name}: vùng đàn '+Math.round(s.width)+'x'+Math.round(s.height)+', lỗi bố cục: '+(bad.join(', ')||'không')})()`);
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 2, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url: 'http://localhost:8765/' }); for (let i = 0; i < 80 && (await ev('!!window.__piano')) !== true; i++) await wait(100);
console.log(`== ${w}x${h}`); await shot('intro');
await ev(`document.getElementById('cardGo').click()`); for (let i = 0; i < 80 && !(await ev('__piano().listening')); i++) await wait(100); await wait(1500); await shot('play'); console.log(await check('luyện'), '| nghe:', JSON.stringify(await ev('({nghe:__piano().listening,loi:__piano().inputError})')));
await ev(`document.getElementById('openSettings').click()`); await wait(200); await shot('settings'); console.log(await check('cài đặt'));
await ev(`document.querySelector('#hand [data-v=R]').click();document.getElementById('settings').close()`); await wait(200); await shot('right');
// chạm đúng phím đang chờ
const r = await ev(`(()=>{const r=document.getElementById('stage').getBoundingClientRect();return [r.left,r.right,r.bottom]})()`), b = await ev('__piano().stepIdx');
for (let x = r[0] + 4; x < r[1] && (await ev('__piano().stepIdx')) === b; x += 9) { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: r[2] - 12 }] }); await wait(25); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(25); }
console.log('chạm phím qua bước:', (await ev('__piano().stepIdx')) > b ? 'đạt' : 'HỎNG');
await ev(`document.querySelector('#mode [data-v=free]').click();document.getElementById('cardGo').click()`); await wait(300); await shot('free'); console.log(await check('tự do'), '| lỗi JS:', errors.join() || 'không');
await send('Browser.close').catch(() => {}); c.kill(); process.exit();
