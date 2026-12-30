import { getCoreArchiveUrl, resolveLatestCoreBuild } from './cores';
import type {
  CachedBiosRecord,
  CachedCoreRecord,
  CachedRomRecord,
  CachedSaveRecord,
  LibretroCoreId,
} from '../types';

const DB_NAME = 'xbox-retrodeck-cache';
const DB_VERSION = 1;

const STORE_ROMS = 'roms';
const STORE_SAVES = 'saves';
const STORE_CORES = 'cores';
const STORE_BIOS = 'bios';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ROMS)) {
        const roms = db.createObjectStore(STORE_ROMS, { keyPath: 'id' });
        roms.createIndex('driveId', 'driveId', { unique: false });
        roms.createIndex('lastPlayedAt', 'lastPlayedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SAVES)) {
        const saves = db.createObjectStore(STORE_SAVES, { keyPath: 'id' });
        saves.createIndex('romId', 'romId', { unique: false });
        saves.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CORES)) {
        db.createObjectStore(STORE_CORES, { keyPath: 'coreId' });
      }
      if (!db.objectStoreNames.contains(STORE_BIOS)) {
        db.createObjectStore(STORE_BIOS, { keyPath: 'name' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB cache'));
  });
  return dbPromise;
}

function txGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error);
      })
  );
}

function txGetAll<T>(storeName: string): Promise<T[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve((req.result as T[]) || []);
        req.onerror = () => reject(req.error);
      })
  );
}

function txPut<T>(storeName: string, value: T): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(value);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function txDelete(storeName: string, key: IDBValidKey): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function txClear(storeName: string): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      })
  );
}

function txGetAllSummaries<TRecord extends Record<string, any>, TSummary>(
  storeName: string,
  stripKeys: string[]
): Promise<TSummary[]> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).openCursor();
        const out: TSummary[] = [];
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve(out);
            return;
          }
          const value = cursor.value as TRecord;
          const summary: Record<string, any> = {};
          for (const key of Object.keys(value)) {
            if (!stripKeys.includes(key)) {
              summary[key] = value[key];
            }
          }
          out.push(summary as TSummary);
          cursor.continue();
        };
        req.onerror = () => reject(req.error);
      })
  );
}

// --- Persistent Storage Request (protects Xbox Edge IndexedDB saves from eviction) ---
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) {
      return true;
    }
    if (navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // ignore unsupported environments
  }
  return false;
}

// --- ROM Cache ---
export async function getAllCachedRoms(): Promise<CachedRomRecord[]> {
  const list = await txGetAll<CachedRomRecord>(STORE_ROMS);
  return list.sort((a, b) => (b.lastPlayedAt || b.cachedAt) - (a.lastPlayedAt || a.cachedAt));
}

export async function getAllCachedRomSummaries(): Promise<import('../types').CachedRomSummary[]> {
  const list = await txGetAllSummaries<CachedRomRecord, import('../types').CachedRomSummary>(
    STORE_ROMS,
    ['blob']
  );
  return list.sort((a, b) => (b.lastPlayedAt || b.cachedAt) - (a.lastPlayedAt || a.cachedAt));
}

export async function getCachedRom(id: string): Promise<CachedRomRecord | undefined> {
  return txGet<CachedRomRecord>(STORE_ROMS, id);
}

export async function putCachedRom(record: CachedRomRecord): Promise<void> {
  void requestPersistentStorage();
  return txPut(STORE_ROMS, record);
}

export async function toggleRomFavorite(id: string): Promise<boolean | undefined> {
  const existing = await getCachedRom(id);
  if (existing) {
    const nextFavorite = !existing.favorite;
    await putCachedRom({ ...existing, favorite: nextFavorite });
    return nextFavorite;
  }
  return undefined;
}

export async function updateCachedRomCore(
  id: string,
  coreId: LibretroCoreId
): Promise<void> {
  const existing = await getCachedRom(id);
  if (existing && existing.coreId !== coreId) {
    await putCachedRom({ ...existing, coreId });
  }
}

export async function deleteCachedRom(id: string): Promise<void> {
  return txDelete(STORE_ROMS, id);
}

export async function touchRomPlayed(id: string): Promise<void> {
  const existing = await getCachedRom(id);
  if (existing) {
    await putCachedRom({ ...existing, lastPlayedAt: Date.now() });
  }
}

// --- Save Cache (SRAM & Save States) ---
export async function getAllCachedSaves(): Promise<CachedSaveRecord[]> {
  const list = await txGetAll<CachedSaveRecord>(STORE_SAVES);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getAllCachedSaveSummaries(): Promise<import('../types').CachedSaveSummary[]> {
  const list = await txGetAllSummaries<CachedSaveRecord, import('../types').CachedSaveSummary>(
    STORE_SAVES,
    ['blob', 'thumbnailBlob']
  );
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getSavesForRom(romId: string): Promise<CachedSaveRecord[]> {
  const all = await getAllCachedSaves();
  return all.filter((s) => s.romId === romId);
}

export async function getCachedSave(id: string): Promise<CachedSaveRecord | undefined> {
  return txGet<CachedSaveRecord>(STORE_SAVES, id);
}

export async function putCachedSave(record: CachedSaveRecord): Promise<void> {
  void requestPersistentStorage();
  return txPut(STORE_SAVES, record);
}

export async function deleteCachedSave(id: string): Promise<void> {
  return txDelete(STORE_SAVES, id);
}

// --- BIOS Cache ---
export async function getAllCachedBios(): Promise<CachedBiosRecord[]> {
  return txGetAll<CachedBiosRecord>(STORE_BIOS);
}

export async function getAllCachedBiosSummaries(): Promise<import('../types').CachedBiosSummary[]> {
  return txGetAllSummaries<CachedBiosRecord, import('../types').CachedBiosSummary>(
    STORE_BIOS,
    ['blob']
  );
}

export async function putCachedBios(record: CachedBiosRecord): Promise<void> {
  return txPut(STORE_BIOS, record);
}

export async function deleteCachedBios(name: string): Promise<void> {
  return txDelete(STORE_BIOS, name);
}

// --- Core Cache ---
export async function getAllCachedCores(): Promise<CachedCoreRecord[]> {
  const list = await txGetAll<CachedCoreRecord>(STORE_CORES);
  return list.sort((a, b) => b.cachedAt - a.cachedAt);
}

export async function getAllCachedCoreSummaries(): Promise<import('../types').CachedCoreSummary[]> {
  const list = await txGetAllSummaries<CachedCoreRecord, import('../types').CachedCoreSummary>(
    STORE_CORES,
    ['jsBlob', 'wasmBlob']
  );
  return list.sort((a, b) => b.cachedAt - a.cachedAt);
}

export async function getCachedCore(coreId: LibretroCoreId): Promise<CachedCoreRecord | undefined> {
  return txGet<CachedCoreRecord>(STORE_CORES, coreId);
}

export async function deleteCachedCore(coreId: LibretroCoreId): Promise<void> {
  return txDelete(STORE_CORES, coreId);
}

/**
 * Safely trim oldest non-favorite cached ROMs and unused cores when total cache exceeds budget.
 * Never deletes battery SRAM saves, unsynced saves, BIOS files, or the currently active ROM.
 */
export async function enforceCacheBudget(
  limitMb: number,
  options?: { protectRomId?: string; protectCoreId?: LibretroCoreId; extraBytes?: number }
): Promise<{ evictedRoms: number; evictedCores: number; freedBytes: number }> {
  const limitBytes = Math.max(128, limitMb) * 1024 * 1024;
  const [roms, saves, cores, bios] = await Promise.all([
    getAllCachedRomSummaries(),
    getAllCachedSaveSummaries(),
    getAllCachedCoreSummaries(),
    getAllCachedBiosSummaries(),
  ]);

  const protectedRomIds = new Set<string>();
  if (options?.protectRomId) protectedRomIds.add(options.protectRomId);
  // Protect ROMs that have unsynced local-only or local-ahead saves? Actually saves are stored
  // separately so evicting the ROM blob never deletes saves, but we still protect favorites & active ROM.
  for (const r of roms) {
    if (r.favorite) protectedRomIds.add(r.id);
  }

  let totalBytes =
    (options?.extraBytes || 0) +
    roms.reduce((acc, r) => acc + r.size, 0) +
    saves.reduce((acc, s) => acc + s.size, 0) +
    cores.reduce((acc, c) => acc + c.size, 0) +
    bios.reduce((acc, b) => acc + b.size, 0);

  let evictedRoms = 0;
  let evictedCores = 0;
  let freedBytes = 0;

  if (totalBytes <= limitBytes) {
    return { evictedRoms, evictedCores, freedBytes };
  }

  // Evict least-recently-played non-favorite ROMs first
  const evictableRoms = [...roms]
    .filter((r) => !protectedRomIds.has(r.id))
    .sort((a, b) => (a.lastPlayedAt || a.cachedAt) - (b.lastPlayedAt || b.cachedAt));

  for (const rom of evictableRoms) {
    if (totalBytes <= limitBytes) break;
    await deleteCachedRom(rom.id);
    totalBytes -= rom.size;
    freedBytes += rom.size;
    evictedRoms += 1;
  }

  // If still over budget, evict oldest unused WASM cores
  if (totalBytes > limitBytes) {
    const evictableCores = [...cores]
      .filter((c) => c.coreId !== options?.protectCoreId)
      .sort((a, b) => a.cachedAt - b.cachedAt);

    for (const core of evictableCores) {
      if (totalBytes <= limitBytes) break;
      await deleteCachedCore(core.coreId);
      totalBytes -= core.size;
      freedBytes += core.size;
      evictedCores += 1;
    }
  }

  return { evictedRoms, evictedCores, freedBytes };
}

async function decompressRawDeflate(compressed: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(copy);
  writer.close();
  const ab = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(ab);
}

async function extractRetroArchCoreZip(zipBuffer: ArrayBuffer): Promise<{ jsBlob: Blob; wasmBlob: Blob }> {
  const bytes = new Uint8Array(zipBuffer);
  const view = new DataView(zipBuffer);

  // Locate End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid core archive: EOCD header not found');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder();

  let jsBlob: Blob | null = null;
  let wasmBlob: Blob | null = null;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) {
      throw new Error('Invalid core archive: Central Directory header mismatch');
    }
    const compressionMethod = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen));
    cdOffset += 46 + fileNameLen + extraLen + commentLen;

    if (!fileName.endsWith('.js') && !fileName.endsWith('.wasm')) {
      continue;
    }

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error('Invalid core archive: Local file header mismatch');
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    let ownedBuffer: Uint8Array<ArrayBuffer>;
    if (compressionMethod === 0) {
      ownedBuffer = new Uint8Array(compressedSlice.byteLength);
      ownedBuffer.set(compressedSlice);
    } else if (compressionMethod === 8) {
      ownedBuffer = (await decompressRawDeflate(compressedSlice)) as Uint8Array<ArrayBuffer>;
    } else {
      throw new Error(`Unsupported ZIP compression method ${compressionMethod}`);
    }

    if (fileName.endsWith('.js')) {
      jsBlob = new Blob([ownedBuffer], { type: 'application/javascript' });
    } else if (fileName.endsWith('.wasm')) {
      wasmBlob = new Blob([ownedBuffer], { type: 'application/wasm' });
    }
  }

  if (!jsBlob || !wasmBlob) {
    throw new Error('Core archive did not contain both JS and WASM files');
  }

  return { jsBlob, wasmBlob };
}

const inFlightCoreFetches = new Map<LibretroCoreId, Promise<CachedCoreRecord>>();

export async function importCoreFromZip(
  coreId: LibretroCoreId,
  zipBuffer: ArrayBuffer
): Promise<CachedCoreRecord> {
  const { jsBlob, wasmBlob } = await extractRetroArchCoreZip(zipBuffer);
  const record: CachedCoreRecord = {
    coreId,
    jsBlob,
    wasmBlob,
    size: jsBlob.size + wasmBlob.size,
    cachedAt: Date.now(),
  };
  await txPut(STORE_CORES, record);
  return record;
}

export async function getOrDownloadCore(
  coreId: LibretroCoreId,
  onStatus?: (message: string) => void,
  options?: {
    persist?: boolean;
    forceRedownload?: boolean;
    onProgress?: (loaded: number, total: number) => void;
  }
): Promise<CachedCoreRecord> {
  const shouldPersist = options?.persist !== false;
  const cached = await getCachedCore(coreId);
  const latestBuild = await resolveLatestCoreBuild(Boolean(options?.forceRedownload));
  const cacheMatchesLatest =
    Boolean(cached) &&
    (latestBuild.source === 'fallback' ||
      (cached?.buildRef && cached.buildRef === latestBuild.ref));

  if (!options?.forceRedownload && cached && cacheMatchesLatest) {
    onStatus?.(`Loaded latest ${coreId} core (${cached.buildLabel || latestBuild.label}) from cache`);
    return cached;
  }

  const existingPromise = inFlightCoreFetches.get(coreId);
  if (existingPromise && !options?.forceRedownload) {
    return existingPromise;
  }

  const promise = (async () => {
    const actionLabel = cached ? 'Updating' : shouldPersist ? 'Downloading & saving' : 'Loading';
    onStatus?.(`${actionLabel} ${coreId} (${latestBuild.label})...`);
    const url = getCoreArchiveUrl(coreId, latestBuild.ref);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch core ${coreId} (${res.status})`);
    }

    let zipBuffer: ArrayBuffer;
    const totalHeader = Number(res.headers.get('Content-Length') || 0);
    if (res.body && options?.onProgress) {
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          options.onProgress(loaded, totalHeader || loaded);
        }
      }
      const merged = new Uint8Array(loaded);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      zipBuffer = merged.buffer;
    } else {
      zipBuffer = await res.arrayBuffer();
      options?.onProgress?.(zipBuffer.byteLength, totalHeader || zipBuffer.byteLength);
    }

    onStatus?.(`Extracting ${coreId} WebAssembly binary...`);
    const { jsBlob, wasmBlob } = await extractRetroArchCoreZip(zipBuffer);

    const record: CachedCoreRecord = {
      coreId,
      jsBlob,
      wasmBlob,
      size: jsBlob.size + wasmBlob.size,
      cachedAt: Date.now(),
      buildRef: latestBuild.ref,
      buildLabel: latestBuild.label,
    };
    if (shouldPersist) {
      await txPut(STORE_CORES, record);
    }
    return record;
  })();

  inFlightCoreFetches.set(coreId, promise);
  try {
    return await promise;
  } catch (err) {
    // Offline/network resilience: if we already have a cached copy and were not forced to reinstall, fall back to it.
    if (cached && !options?.forceRedownload) {
      onStatus?.(`Offline — using cached ${coreId} core (${cached.buildLabel || 'saved'})`);
      return cached;
    }
    throw err;
  } finally {
    inFlightCoreFetches.delete(coreId);
  }
}

export async function clearAllLocalCache(): Promise<void> {
  await Promise.all([txClear(STORE_ROMS), txClear(STORE_SAVES), txClear(STORE_CORES), txClear(STORE_BIOS)]);
}

export async function getStorageStats(): Promise<{
  romCount: number;
  saveCount: number;
  coreCount: number;
  biosCount: number;
  cacheBytes: number;
  quotaBytes: number | null;
  usageBytes: number | null;
}> {
  const [roms, saves, cores, bios] = await Promise.all([
    getAllCachedRomSummaries(),
    getAllCachedSaveSummaries(),
    getAllCachedCoreSummaries(),
    getAllCachedBiosSummaries(),
  ]);

  const cacheBytes =
    roms.reduce((acc, r) => acc + r.size, 0) +
    saves.reduce((acc, s) => acc + s.size, 0) +
    cores.reduce((acc, c) => acc + c.size, 0) +
    bios.reduce((acc, b) => acc + b.size, 0);

  let quotaBytes: number | null = null;
  let usageBytes: number | null = null;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      quotaBytes = typeof est.quota === 'number' ? est.quota : null;
      usageBytes = typeof est.usage === 'number' ? est.usage : null;
    }
  } catch {
    // ignore storage estimate errors
  }

  return {
    romCount: roms.length,
    saveCount: saves.length,
    coreCount: cores.length,
    biosCount: bios.length,
    cacheBytes,
    quotaBytes,
    usageBytes,
  };
}
