let opening;
function openDb() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('elite-shop-manuals-v1', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('pdfs', { keyPath: ['owner', 'id'] });
      store.createIndex('owner', 'owner');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { opening = undefined; throw error; });
  return opening;
}
async function transact(mode, action) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('pdfs', mode);
    const req = action(tx.objectStore('pdfs'));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error || req.error || new Error('Local storage error'));
  });
}
export const loadManuals = owner => transact('readonly', s => s.index('owner').getAll(owner));
export const saveManual = manual => transact('readwrite', s => s.put(manual));
export const removeManual = (owner, id) => transact('readwrite', s => s.delete([owner,id]));
