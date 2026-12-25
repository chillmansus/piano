// Keeps the pictures of the sheets on the device, beside the songs. Every call is safe to fail: without pictures the app still works.
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('piano', 1); r.onupgradeneeded = () => r.result.createObjectStore('sheets', { keyPath: 'id' }); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked'));
  r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; r.result.onclose = () => { db = null; }; ok(r.result); };
}).catch((e) => { db = null; throw e; }));
async function run(mode, work) {
  const d = await open(); return new Promise((ok, no) => { const t = d.transaction('sheets', mode), r = work(t.objectStore('sheets')); t.oncomplete = () => ok(r?.result); t.onabort = t.onerror = () => no(t.error || new Error('not saved')); });
}
// pages: [{ w, h, jpg: ArrayBuffer } or null]
export const putSheet = (id, pages) => run('readwrite', (s) => s.put({ id, pages })).then(() => true, () => false);
export const getSheet = (id) => run('readonly', (s) => s.get(id)).then((r) => r?.pages || null, () => null);
export const dropSheet = (id) => run('readwrite', (s) => s.delete(id)).catch(() => {});
export const sheetIds = () => run('readonly', (s) => s.getAllKeys()).then((r) => r || [], () => []);
// ask the browser not to clear the songs when the device runs low on space
export const holdOn = () => { try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not offered here */ } };
