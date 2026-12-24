// Kiểm app cài được và chạy khi mất mạng. node install.mjs <cổng> <thư mục> <địa chỉ>
import { spawn } from 'node:child_process';
const [port, dir, url] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const c = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--mute-audio', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', 'about:blank'], { stdio: 'ignore' });
let page; for (let i = 0; i < 80 && !page; i++) { await wait(150); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0; const q = new Map(), errors = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { q.get(m.id)(m.result || m.error); q.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description); };
const send = (method, params = {}) => new Promise((r) => { q.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true })).result?.value;
const ready = async () => { for (let i = 0; i < 100; i++) { if (await ev('!!window.__piano')) return true; await wait(100); } return false; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Page.navigate', { url }); console.log('tải trang:', await ready());
console.log('service worker:', await ev('Promise.race([navigator.serviceWorker.ready.then(r=>r.active.scriptURL),new Promise(r=>setTimeout(r,8000,"KHÔNG CÓ"))])')); await wait(1500);
console.log('đăng ký:', await ev('navigator.serviceWorker.register("sw.js").then(r=>[r.installing,r.waiting,r.active].map(w=>w?.state).join(),e=>e.message)'));
const m = await send('Page.getAppManifest'); console.log('tên app:', JSON.parse(m.data).name, '| lỗi manifest:', m.errors.length, '| chưa cài được vì:', JSON.stringify((await send('Page.getInstallabilityErrors')).installabilityErrors));
console.log('đã lưu:', await ev('caches.open("piano-1").then(c=>c.keys()).then(k=>k.length)'), 'file');
// ngắt mạng ở mức máy ảo mạng của trang và của service worker
const targets = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'service_worker');
for (const t of targets) { const s = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (s.onopen = r)); s.send(JSON.stringify({ id: 1, method: 'Network.enable' })); s.send(JSON.stringify({ id: 2, method: 'Network.emulateNetworkConditions', params: { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 } })); }
await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 }); await wait(300);
console.log('đang mất mạng thật:', await ev(`fetch('khong-co-'+Date.now()).then(()=>'KHÔNG',()=>'đúng')`));
await send('Page.reload'); await wait(500); console.log('mở lại khi mất mạng:', await ready());
await ev(`document.getElementById('cardGo').click()`); for (let i = 0; i < 100 && !(await ev('__piano().listening')); i++) await wait(100);
console.log('micro khi mất mạng:', await ev('__piano().listening'), '| lỗi JS:', errors.join() || 'không');
await send('Browser.close').catch(() => {}); c.kill(); process.exit();
