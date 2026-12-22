// Файл SQLite хранится в IndexedDB, поэтому правки не пропадают после перезагрузки страницы.
const STORE = 'files'

export async function loadBytes(key) {
  return withStore('readonly', (store) => store.get(key))
}

export async function saveBytes(key, bytes) {
  return withStore('readwrite', (store) => store.put(bytes, key))
}

async function withStore(mode, action) {
  const database = await promisify(Object.assign(indexedDB.open('expim-analytics', 1), {
    onupgradeneeded: (event) => event.target.result.createObjectStore(STORE),
  }))
  try {
    return await promisify(action(database.transaction(STORE, mode).objectStore(STORE)))
  } finally {
    database.close()
  }
}

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
