// Small helper: start a hidden Chrome and talk to one page.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open(port, dir, args = []) {
  mkdirSync(dir, { recursive: true });
  const c = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${resolve(dir)}/profile`, '--no-first-run', '--mute-audio', ...args, 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => c.kill()); // never leave a hidden browser behind when a test fails
  let page;
  for (let i = 0; i < 100 && !page; i++) { await wait(150); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === 'page'); } catch {} }
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const q = new Map(), errors = [], logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { q.get(m.id)(m.result || m.error); q.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  let over = false; ws.onclose = () => { if (!over) { console.log('Chrome closed by itself'); process.exit(3); } };
  const send = (method, params = {}) => new Promise((r) => { q.set(++id, r); ws.send(JSON.stringify({ id, method, params })); const mine = id, t = setTimeout(() => { if (!over && q.has(mine)) console.log(`still waiting for ${method}`, JSON.stringify(params).slice(0, 160)); }, 15000); t.unref(); });
  const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; };
  await send('Runtime.enable'); await send('Page.enable');
  return { send, ev, errors, logs,
    shot: async (f, clip) => writeFileSync(f, Buffer.from((await send('Page.captureScreenshot', clip ? { clip: { ...clip, scale: 1 } } : {})).data, 'base64')),
    until: async (x, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await Promise.race([ev(x).catch(() => false), wait(2500)])) return true; await wait(50); } return false; },
    go: async (url) => { await send('Page.navigate', { url }); },
    close: async () => { over = true; await Promise.race([send('Browser.close'), wait(800)]); c.kill(); } };
}
