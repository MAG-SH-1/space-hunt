// Browser game key (phase 4): an Ed25519 WebCrypto key pair made in the browser, private key NON-EXTRACTABLE.
// Its public key goes into the ticket memo ("SHEVR-SESS1|<sid>|ED<pub>"); the cluster authenticates the player with it and every
// game input is signed with it. The wallet (Xaman) only signs the ticket Payment — never game traffic.
// Storage: IndexedDB (CryptoKey objects are structured-cloneable; the private key cannot be exported, not even by this page).
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export function idbStore(dbName = 'sh-cluster', store = 'keys') {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(dbName, 1); r.onupgradeneeded = () => r.result.createObjectStore(store); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = async (mode, f) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(store, mode), q = f(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k)) };
}
export function memoryStore() { const m = new Map(); return { get: async k => m.get(k), set: async (k, v) => { m.set(k, v); }, del: async k => { m.delete(k); } }; }
// one key per wallet address (a new key = a new ticket memo; old sessions keep working with the key they were bought with)
export async function gameKey(address, { store, subtle = globalThis.crypto.subtle, fresh = false } = {}) {
  store = store || (typeof indexedDB !== 'undefined' ? idbStore() : memoryStore());
  const name = 'game-key:' + address;
  let kp = fresh ? null : await store.get(name);
  if (!kp) { kp = await subtle.generateKey({ name: 'Ed25519' }, false, ['sign', 'verify']); await store.set(name, kp); }
  const raw = await subtle.exportKey('raw', kp.publicKey);
  return {
    address, pubHex: 'ED' + hex(raw).toUpperCase(), privateKey: kp.privateKey,
    sign: async bytes => hex(await subtle.sign({ name: 'Ed25519' }, kp.privateKey, bytes)),
  };
}
