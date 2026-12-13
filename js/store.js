// Stockage local sur l'appareil (IndexedDB) : l'état de l'appli + les fichiers de cours.
// Rien ne quitte l'appareil, sauf si l'élève exporte une sauvegarde ou branche un connecteur.

const DB_NAME = 'pengu-desk';
const DB_VERSION = 1;
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(store, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function kvGet(key) { return tx('kv', 'readonly', s => reqP(s.get(key))); }
export async function kvSet(key, value) { return tx('kv', 'readwrite', s => { s.put(value, key); }); }

// ---- Fichiers de cours (PDF, images, documents…) ----
export async function putFile(file) {
  const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const blob = file instanceof Blob ? file : new Blob([file]);
  await tx('files', 'readwrite', s => { s.put({blob, name: file.name || 'fichier', type: file.type || '', size: blob.size, added: new Date().toISOString()}, id); });
  return id;
}
export async function getFile(id) { return tx('files', 'readonly', s => reqP(s.get(id))); }
export async function deleteFile(id) { return tx('files', 'readwrite', s => { s.delete(id); }); }
export async function listFileIds() { return tx('files', 'readonly', s => reqP(s.getAllKeys())); }

// ---- État de l'appli (sauvegarde différée pour ne pas écrire à chaque frappe) ----
let saveTimer = null, pending = null;
export function saveStateSoon(state) {
  pending = state;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
export async function flush() {
  if (!pending) return;
  const s = pending; pending = null;
  await kvSet('state', JSON.parse(JSON.stringify(s)));
}
window.addEventListener('pagehide', () => { flush(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

export async function loadState() { return kvGet('state'); }

// Demande au navigateur de ne pas effacer les données en cas de manque de place (important sur iPhone)
export async function askPersistence() {
  try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) {}
  return false;
}
export async function storageInfo() {
  try {
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
    return {used: est ? est.usage : null, quota: est ? est.quota : null, persisted};
  } catch (e) { return {used: null, quota: null, persisted: false}; }
}

// ---- Sauvegarde complète (export / import) ----
const toB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
const fromB64 = (b64, type) => { const bin = atob(b64); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], {type}); };

export async function exportBackup(state, withFiles) {
  const out = {app: 'pengu-desk', format: 1, exported: new Date().toISOString(), state, files: {}};
  if (withFiles) {
    for (const id of await listFileIds()) {
      const f = await getFile(id);
      if (f) out.files[id] = {name: f.name, type: f.type, added: f.added, data: await toB64(f.blob)};
    }
  }
  return new Blob([JSON.stringify(out)], {type: 'application/json'});
}
export async function importBackup(text) {
  const data = JSON.parse(text);
  if (data.app !== 'pengu-desk' || !data.state) throw new Error('Ce fichier n’est pas une sauvegarde Pengu Desk.');
  for (const [id, f] of Object.entries(data.files || {})) {
    await tx('files', 'readwrite', s => { const blob = fromB64(f.data, f.type); s.put({blob, name: f.name, type: f.type, size: blob.size, added: f.added}, id); });
  }
  await kvSet('state', data.state);
  return data.state;
}
