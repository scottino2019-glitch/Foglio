export interface StoredPdfDoc {
  id: string;
  name: string;
  size: number;
  lastOpenedAt: number;
  lastPage: number;
  totalPages: number;
  data: ArrayBuffer;
}

export type RecentPdfSummary = Omit<StoredPdfDoc, 'data'>;

const DB_NAME = 'foglio-pdf-db';
const DB_VERSION = 1;
const STORE_NAME = 'recent_pdfs';
const MAX_RECENT_DOCS = 10;

const SHARE_CACHE_NAME = 'foglio-share-cache-v1';
const SHARED_PDF_KEY = '/_foglio_shared_pdf';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponibile'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('lastOpenedAt', 'lastOpenedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Errore apertura archivio locale'));
  });
}

export function buildDocId(name: string, size: number): string {
  return `${name.toLowerCase()}__${size}`;
}

export async function saveRecentPdf(doc: StoredPdfDoc): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(doc);

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Keep only the most recent MAX_RECENT_DOCS items
    const summaries = await listRecentPdfs();
    if (summaries.length > MAX_RECENT_DOCS) {
      const toDelete = summaries.slice(MAX_RECENT_DOCS);
      const delTx = db.transaction(STORE_NAME, 'readwrite');
      const delStore = delTx.objectStore(STORE_NAME);
      for (const item of toDelete) {
        delStore.delete(item.id);
      }
    }
    db.close();
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function updateRecentPdfProgress(
  id: string,
  lastPage: number,
  totalPages?: number
): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const existing = req.result as StoredPdfDoc | undefined;
      if (existing) {
        existing.lastPage = lastPage;
        existing.lastOpenedAt = Date.now();
        if (totalPages && totalPages > 0) {
          existing.totalPages = totalPages;
        }
        store.put(existing);
      }
    };
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore errors
  }
}

export async function listRecentPdfs(): Promise<RecentPdfSummary[]> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    const records = await new Promise<StoredPdfDoc[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as StoredPdfDoc[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records
      .map(({ id, name, size, lastOpenedAt, lastPage, totalPages }) => ({
        id,
        name,
        size,
        lastOpenedAt,
        lastPage,
        totalPages,
      }))
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  } catch {
    return [];
  }
}

export async function loadRecentPdf(id: string): Promise<StoredPdfDoc | null> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    const result = await new Promise<StoredPdfDoc | undefined>((resolve, reject) => {
      req.onsuccess = () => resolve(req.result as StoredPdfDoc | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result ?? null;
  } catch {
    return null;
  }
}

export async function deleteRecentPdf(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function consumeSharedPdfFromCache(): Promise<{
  name: string;
  size: number;
  data: ArrayBuffer;
} | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(SHARE_CACHE_NAME);
    const response = await cache.match(SHARED_PDF_KEY);
    if (!response) return null;

    const rawName = response.headers.get('X-File-Name');
    const name = rawName ? decodeURIComponent(rawName) : 'Documento_condiviso.pdf';
    const data = await response.arrayBuffer();
    await cache.delete(SHARED_PDF_KEY);

    return {
      name,
      size: data.byteLength,
      data,
    };
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

export function formatRelativeDate(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Adesso';
  if (mins < 60) return `${mins} min fa`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h fa`;
  return new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: 'short',
  }).format(new Date(timestamp));
}
