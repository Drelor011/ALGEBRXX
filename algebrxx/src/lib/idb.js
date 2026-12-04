// Тонкая обёртка над IndexedDB: данные локального режима (аккаунты, чаты,
// сообщения с вложениями) хранятся здесь, а не в localStorage, чтобы не упираться
// в лимит 5 МБ и держать блобы изображений и аудио без кодирования в base64.

const DB_NAME = 'algebrxx-local';
const DB_VERSION = 1;

let dbPromise = null;

function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        const accounts = db.createObjectStore('accounts', { keyPath: 'id' });
        accounts.createIndex('username', 'username', { unique: true });
        db.createObjectStore('conversations', { keyPath: 'id' });
        const messages = db.createObjectStore('messages', { keyPath: 'id' });
        messages.createIndex('byCreated', ['conversationId', 'createdAt']);
        messages.createIndex('byUpdated', ['conversationId', 'updatedAt']);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Не удалось открыть локальную базу'));
    });
  }
  return dbPromise;
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Выполняет fn над хранилищем и ждёт завершения транзакции. fn возвращает IDBRequest. */
async function run(store, mode, fn) {
  const db = await openDB();
  const tx = db.transaction(store, mode);
  const result = request(fn(tx.objectStore(store)));
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const value = await result;
  await done;
  return value;
}

/** Транзакция чтения-записи с произвольной логикой (нужна для правки одного сообщения). */
async function runTx(store, mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const objectStore = tx.objectStore(store);
    let output;
    tx.oncomplete = () => resolve(output);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
    output = fn(objectStore);
  });
}

export const idb = {
  get: (store, key) => run(store, 'readonly', (s) => s.get(key)),
  getAll: (store, query) => run(store, 'readonly', (s) => s.getAll(query)),
  put: (store, value) => run(store, 'readwrite', (s) => s.put(value)),
  delete: (store, key) => run(store, 'readwrite', (s) => s.delete(key)),
  getByIndex: (store, index, key) => run(store, 'readonly', (s) => s.index(index).get(key)),

  /** Диапазон по составному индексу [conversationId, поле]. */
  range: (store, index, lower, upper, options = {}) =>
    run(store, 'readonly', (s) => s.index(index).getAll(IDBKeyRange.bound(lower, upper, !!options.lowerOpen, !!options.upperOpen))),

  /** Последние limit записей диапазона в порядке возрастания (курсор с конца). */
  tail: async (store, index, lower, upper, limit) => {
    const db = await openDB();
    const tx = db.transaction(store, 'readonly');
    const out = [];
    return new Promise((resolve, reject) => {
      const dir = 'prev';
      const req = tx.objectStore(store).index(index).openCursor(IDBKeyRange.bound(lower, upper), dir);
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || out.length >= limit) return;
        out.push(cursor.value);
        cursor.continue();
      };
      tx.oncomplete = () => resolve(out.reverse());
      tx.onerror = () => reject(tx.error);
    });
  },

  /** Читает запись, передаёт её в mutate и записывает результат, если он возвращён. */
  update: (store, key, mutate) =>
    runTx(store, 'readwrite', (objectStore) => {
      const req = objectStore.get(key);
      req.onsuccess = () => {
        const next = mutate(req.result);
        if (next !== undefined && next !== null) objectStore.put(next);
      };
      return req;
    }),
};
