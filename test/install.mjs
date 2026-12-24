// Can it be installed, and does it work offline? node install.mjs <port> <dir> <address>
import { open, wait } from './chrome.mjs';
const [port, dir, url] = process.argv.slice(2), p = await open(+port, dir, ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']), { send, ev } = p;
await send('Network.enable'); await p.go(url); console.log('page loads:', await p.until('window.__piano', 20000));
console.log('service worker:', await ev('Promise.race([navigator.serviceWorker.ready.then(r=>r.active.scriptURL),new Promise(r=>setTimeout(r,15000,"NONE"))])')); await wait(1500);
const m = await send('Page.getAppManifest'); console.log('app name:', JSON.parse(m.data).name, '| manifest errors:', m.errors.length, '| cannot install because:', JSON.stringify((await send('Page.getInstallabilityErrors')).installabilityErrors));
console.log('saved:', await ev('caches.keys().then(async k=>k.join()+" "+(await (await caches.open(k[0])).keys()).length+" files")'));
const off = { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 };
for (const t of (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'service_worker')) { const s = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (s.onopen = r)); s.send(JSON.stringify({ id: 1, method: 'Network.enable' })); s.send(JSON.stringify({ id: 2, method: 'Network.emulateNetworkConditions', params: off })); }
await send('Network.emulateNetworkConditions', off); await wait(300); console.log('really offline:', await ev(`fetch('none-'+Date.now()).then(()=>'NO',()=>'yes')`));
await send('Page.reload'); await wait(500); console.log('opens offline:', await p.until('window.__piano', 20000));
await ev(`document.querySelector('#songs .open').click();document.getElementById('cardGo').click()`); console.log('microphone offline:', await p.until('__piano().listening', 8000)); await wait(500); await p.shot(`${dir}/offline.png`);
console.log('title:', await ev('__piano().title'), '| theme:', await ev('__piano().theme.join()'), '| errors:', p.errors.join() || 'none'); await p.close();
