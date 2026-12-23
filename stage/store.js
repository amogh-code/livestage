// store.js: talks and your own photos live in this browser (IndexedDB). Nothing is uploaded anywhere.
let dbp = null;
function db() {
  return dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('livestage', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('talks', { keyPath: 'id' }); r.result.createObjectStore('photos', { keyPath: 'name' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }).catch((e) => { dbp = null; throw e; });
}
async function run(store, mode, fn) {
  const d = await db();
  return new Promise((ok, no) => { const t = d.transaction(store, mode), rq = fn(t.objectStore(store)); t.oncomplete = () => ok(rq?.result); t.onerror = t.onabort = () => no(t.error); });
}
export const putTalk = (t) => run('talks', 'readwrite', (s) => s.put(t));
export const getTalk = (id) => run('talks', 'readonly', (s) => s.get(id));
export const dropTalk = (id) => run('talks', 'readwrite', (s) => s.delete(id));
export const allTalks = async () => (await run('talks', 'readonly', (s) => s.getAll())).sort((a, b) => b.savedAt - a.savedAt);
export const putPhoto = (p) => run('photos', 'readwrite', (s) => s.put(p));
export const dropPhoto = (name) => run('photos', 'readwrite', (s) => s.delete(name));
export const allPhotos = () => run('photos', 'readonly', (s) => s.getAll());
