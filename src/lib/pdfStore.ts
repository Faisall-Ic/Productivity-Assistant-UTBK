/**
 * Local IndexedDB storage for user-uploaded E-Modul PDF / document files.
 * Keeps large PDFs (tens of MBs) 100% free & offline-ready without needing paid cloud storage.
 */

const DB_NAME = 'fpa_emodul_files_v1';
const STORE_NAME = 'files';
const DB_VERSION = 1;

export interface StoredModuleFile {
  bookId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  savedAt: string;
}

function openFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser ini tidak mendukung penyimpanan file lokal (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'bookId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka database file lokal.'));
  });
}

export async function saveModuleFile(bookId: string, file: File): Promise<{
  fileName: string;
  sizeKb: number;
  mimeType: string;
}> {
  const db = await openFileDb();
  const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
  const record: StoredModuleFile = {
    bookId,
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    blob: file,
    savedAt: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve({
        fileName: file.name,
        sizeKb: Math.max(1, Math.round(file.size / 1024)),
        mimeType,
      });
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan file e-modul ke perangkat.'));
    };
  });
}

export async function getModuleFile(bookId: string): Promise<StoredModuleFile | null> {
  const db = await openFileDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(bookId);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as StoredModuleFile | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Gagal membaca file e-modul.'));
    };
  });
}

export async function deleteModuleFile(bookId: string): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(bookId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore cleanup failures
  }
}

export async function clearAllModuleFiles(): Promise<void> {
  try {
    const db = await openFileDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore cleanup failures
  }
}

export function formatFileSize(kb?: number): string {
  if (!kb || kb <= 0) return '';
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}
