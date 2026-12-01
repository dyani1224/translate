export type Doc = {
  key: string;
  url?: string;
  title: string;
  lines: string[];
  keep: boolean[];
  tr: (string | null)[];
  prev?: string;
  next?: string;
  gt?: (string | null)[];
  gp?: (string | null)[];
  ts: number;
};

export type Meta = { key: string; url?: string; title: string; ts: number; done: number; total: number };

let opened: Promise<IDBDatabase> | null = null;

function open() {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("translator", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("docs", { keyPath: "key" });
      req.result.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opened;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const getDoc = (key: string) => tx<Doc | undefined>("docs", "readonly", s => s.get(key)).catch(() => undefined);

export function countDone(doc: Doc) {
  let done = 0;
  for (let i = 0; i < doc.lines.length; i++) if (!doc.keep[i] && doc.tr[i] != null) done++;
  return done;
}

export async function saveDoc(doc: Doc) {
  doc.ts = Date.now();
  const meta: Meta = { key: doc.key, url: doc.url, title: doc.title, ts: doc.ts, done: countDone(doc), total: doc.keep.filter(k => !k).length };
  try {
    await tx("docs", "readwrite", s => s.put(doc));
    await tx("meta", "readwrite", s => s.put(meta));
  } catch {}
}

export async function listHistory() {
  const all = await tx<Meta[]>("meta", "readonly", s => s.getAll()).catch(() => [] as Meta[]);
  return all.sort((a, b) => b.ts - a.ts);
}

export async function removeDoc(key: string) {
  await tx("docs", "readwrite", s => s.delete(key)).catch(() => {});
  await tx("meta", "readwrite", s => s.delete(key)).catch(() => {});
}

export async function clearAll() {
  await tx("docs", "readwrite", s => s.clear()).catch(() => {});
  await tx("meta", "readwrite", s => s.clear()).catch(() => {});
}
