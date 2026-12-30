import {
  deleteCachedCore,
  enforceCacheBudget,
  getAllCachedCoreSummaries,
  getAllCachedRomSummaries,
  getAllCachedSaveSummaries,
  getCachedRom,
  getCachedSave,
  getOrDownloadCore,
  putCachedRom,
  putCachedSave,
} from './cacheDb';
import { getBaseName } from './cores';
import {
  downloadDriveConfig,
  downloadDriveFile,
  findConfigInDrive,
  getOrCreateSavesFolder,
  listDriveFolder,
  uploadConfigToDrive,
  uploadSaveToDrive,
} from './drive';
import { computeBlobSha256 } from './hash';
import {
  applyAppConfig,
  exportAppConfig,
  loadCloudLibrary,
  loadCloudLibraryRaw,
  loadCloudSavePointers,
  loadConfigSyncMeta,
  loadCoreSyncEvents,
  loadPinnedSavesFolder,
  loadPreferences,
  parseAppConfig,
  saveCloudLibrary,
  saveCloudSavePointers,
  saveConfigSyncMeta,
  saveCoreSyncEvents,
} from './preferences';
import type {
  AppConfigSnapshot,
  CachedSaveRecord,
  CloudLibraryEntry,
  CloudSavePointer,
  ControllerPreferences,
  CoreSyncEvent,
  DriveFileItem,
  LibretroCoreId,
} from '../types';

const MAX_AUTO_PULL_SRAM_BYTES = 2 * 1024 * 1024; // 2 MB cap for automatic battery SRAM pulls

export interface PullProfileResult {
  found: boolean;
  appliedPrefs: boolean;
  nextPrefs: ControllerPreferences;
  syncedLibraryCount: number;
  syncedSavesCount: number;
  conflictCount: number;
  installedCoresCount: number;
  removedCoresCount: number;
  cloudUpdatedAt?: number;
  fileModifiedTime?: string;
}

export interface PushProfileResult {
  snapshot: AppConfigSnapshot;
  driveFileId: string;
  uploadedSavesCount: number;
  skippedConflictCount: number;
}

/**
 * Merges two CloudLibraryEntry lists while respecting:
 * - per-item `favoriteUpdatedAt` timestamps (so un-favoriting sticks instead of OR-resurrecting)
 * - per-item `deletedAt` tombstones (resurrected only if re-played after `deletedAt`)
 */
function mergeLibraryLists(
  primary: CloudLibraryEntry[],
  secondary: CloudLibraryEntry[]
): CloudLibraryEntry[] {
  const map = new Map<string, CloudLibraryEntry>();

  const ingest = (entry: CloudLibraryEntry, preferCore: boolean) => {
    const existing = map.get(entry.id);
    if (!existing) {
      map.set(entry.id, { ...entry });
      return;
    }

    const existingPlayed = existing.lastPlayedAt || 0;
    const incomingPlayed = entry.lastPlayedAt || 0;
    const maxPlayed = Math.max(existingPlayed, incomingPlayed);
    const incomingIsNewer = incomingPlayed > existingPlayed;

    // Favorite timestamp conflict resolution
    const existingFavTime = existing.favoriteUpdatedAt || (existing.favorite ? existingPlayed : 0);
    const incomingFavTime = entry.favoriteUpdatedAt || (entry.favorite ? incomingPlayed : 0);
    let favorite = existing.favorite;
    let favoriteUpdatedAt = existing.favoriteUpdatedAt;
    if (incomingFavTime > existingFavTime) {
      favorite = entry.favorite;
      favoriteUpdatedAt = entry.favoriteUpdatedAt || incomingFavTime || undefined;
    } else if (incomingFavTime === existingFavTime && preferCore && entry.favorite !== undefined) {
      favorite = entry.favorite;
      favoriteUpdatedAt = entry.favoriteUpdatedAt || existing.favoriteUpdatedAt;
    }

    // Deletion tombstone resolution: deletion wins if deletedAt > maxPlayed
    const maxDeleted = Math.max(existing.deletedAt || 0, entry.deletedAt || 0);
    const deletedAt = maxDeleted > maxPlayed ? maxDeleted : undefined;

    map.set(entry.id, {
      ...existing,
      driveFolderId: entry.driveFolderId || existing.driveFolderId,
      size: entry.size || existing.size,
      modifiedTime: entry.modifiedTime || existing.modifiedTime,
      coreId: preferCore || incomingIsNewer ? entry.coreId : existing.coreId,
      lastPlayedAt: maxPlayed || undefined,
      favorite,
      favoriteUpdatedAt,
      deletedAt,
    });
  };

  for (const item of secondary) ingest(item, false);
  for (const item of primary) ingest(item, true);

  return Array.from(map.values())
    .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
    .slice(0, 120);
}

function mergeCoreSyncEvents(
  primary: Record<string, CoreSyncEvent>,
  secondary: Record<string, CoreSyncEvent>
): Record<string, CoreSyncEvent> {
  const merged: Record<string, CoreSyncEvent> = { ...secondary };
  for (const [coreId, ev] of Object.entries(primary)) {
    const prev = merged[coreId];
    if (!prev || ev.updatedAt >= prev.updatedAt) {
      merged[coreId] = { ...ev };
    }
  }
  return merged;
}

function mergeCloudSavePointers(
  primary: CloudSavePointer[],
  secondary: CloudSavePointer[]
): CloudSavePointer[] {
  const map = new Map<string, CloudSavePointer>();
  for (const list of [secondary, primary]) {
    for (const item of list) {
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, { ...item });
      } else {
        const prevTime = prev.remoteModifiedAt || prev.updatedAt || 0;
        const nextTime = item.remoteModifiedAt || item.updatedAt || 0;
        if (nextTime >= prevTime) {
          map.set(item.id, { ...item });
        }
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => (b.remoteModifiedAt || b.updatedAt) - (a.remoteModifiedAt || a.updatedAt))
    .slice(0, 200);
}

export async function buildFullProfileSnapshot(
  overridePrefs?: ControllerPreferences
): Promise<AppConfigSnapshot> {
  const [localRoms, localSaves, localCores] = await Promise.all([
    getAllCachedRomSummaries(),
    getAllCachedSaveSummaries(),
    getAllCachedCoreSummaries(),
  ]);

  const rawCloudLib = loadCloudLibraryRaw();
  const rawCloudMap = new Map(rawCloudLib.map((e) => [e.id, e]));

  const localLibraryEntries: CloudLibraryEntry[] = localRoms
    .filter((r) => Boolean(r.driveId))
    .map((r) => {
      const existingMeta = rawCloudMap.get(r.id);
      return {
        id: r.id,
        driveId: r.driveId!,
        driveFolderId: r.driveFolderId,
        name: r.name,
        title: r.title,
        size: r.size,
        systemId: r.systemId,
        coreId: r.coreId,
        modifiedTime: r.modifiedTime,
        lastPlayedAt: r.lastPlayedAt || r.cachedAt,
        favorite: r.favorite,
        favoriteUpdatedAt: existingMeta?.favoriteUpdatedAt,
      };
    });

  const mergedLibrary = mergeLibraryLists(localLibraryEntries, rawCloudLib);
  saveCloudLibrary(mergedLibrary);

  const localSavePointers: CloudSavePointer[] = localSaves
    .filter((s) => Boolean(s.driveFileId) && s.syncStatus !== 'conflict')
    .map((s) => ({
      id: s.id,
      romId: s.romId,
      romTitle: s.romTitle,
      name: s.name,
      kind: s.kind,
      slot: s.slot,
      driveFileId: s.driveFileId!,
      driveFolderId: s.driveFolderId,
      updatedAt: s.updatedAt,
      remoteModifiedAt: s.remoteModifiedAt || s.syncedAt || s.updatedAt,
      size: s.size,
    }));

  const mergedSaves = mergeCloudSavePointers(localSavePointers, loadCloudSavePointers());
  saveCloudSavePointers(mergedSaves);

  const installedCores: LibretroCoreId[] = localCores.map((c) => c.coreId);
  const localCoreEvents = loadCoreSyncEvents();
  for (const c of localCores) {
    if (!localCoreEvents[c.coreId]) {
      localCoreEvents[c.coreId] = { installed: true, updatedAt: c.cachedAt || Date.now() };
    }
  }
  saveCoreSyncEvents(localCoreEvents);

  return exportAppConfig(overridePrefs, {
    installedCores,
    coreSyncEvents: localCoreEvents,
    libraryEntries: mergedLibrary,
    cloudSaves: mergedSaves,
  });
}

export async function pushProfileToDrive(
  accessToken: string,
  options?: {
    overridePrefs?: ControllerPreferences;
    syncPendingBatterySaves?: boolean;
    onProgress?: (message: string) => void;
  }
): Promise<PushProfileResult> {
  let uploadedSavesCount = 0;
  let skippedConflictCount = 0;

  if (options?.syncPendingBatterySaves) {
    const allSaves = await getAllCachedSaveSummaries();
    const pendingSram = allSaves.filter(
      (s) => s.kind === 'sram' && s.syncStatus !== 'synced'
    );
    const savesFolderId = loadPinnedSavesFolder()?.id;
    for (const summary of pendingSram) {
      // Never silently overwrite a conflicted save during automatic or batch profile push!
      if (summary.syncStatus === 'conflict') {
        skippedConflictCount += 1;
        continue;
      }
      const fullSave = await getCachedSave(summary.id);
      if (!fullSave) continue;
      options.onProgress?.(`Syncing battery save ${fullSave.name}...`);
      const uploaded = await uploadSaveToDrive(accessToken, {
        fileName: fullSave.name,
        blob: fullSave.blob,
        existingFileId: fullSave.driveFileId,
        folderId: savesFolderId || fullSave.driveFolderId,
      });
      await putCachedSave({
        ...fullSave,
        driveFileId: uploaded.id,
        driveFolderId: uploaded.parents?.[0] || savesFolderId || fullSave.driveFolderId,
        syncedAt: Date.now(),
        remoteModifiedAt: Date.parse(uploaded.modifiedTime) || Date.now(),
        conflictRemoteSize: undefined,
        syncStatus: 'synced',
        lastSyncedHash: fullSave.contentHash,
      });
      uploadedSavesCount += 1;
    }
  }

  options?.onProgress?.('Saving cloud profile to Google Drive...');
  const snapshot = await buildFullProfileSnapshot(options?.overridePrefs);
  const meta = loadConfigSyncMeta();
  let existingId = meta.driveFileId;
  if (!existingId) {
    const found = await findConfigInDrive(accessToken);
    existingId = found?.id;
  }

  const uploaded = await uploadConfigToDrive(
    accessToken,
    JSON.stringify(snapshot, null, 2),
    existingId,
    loadPinnedSavesFolder()?.id
  );

  saveConfigSyncMeta({
    driveFileId: uploaded.id,
    lastSyncedAt: Date.now(),
    lastUpdatedAt: snapshot.updatedAt,
  });

  return {
    snapshot,
    driveFileId: uploaded.id,
    uploadedSavesCount,
    skippedConflictCount,
  };
}

export async function pullProfileFromDrive(
  accessToken: string,
  options?: {
    forceApplyPrefs?: boolean;
    installMissingCores?: boolean;
    onProgress?: (message: string) => void;
    onIncrementalUpdate?: () => void;
  }
): Promise<PullProfileResult> {
  const currentPrefs = loadPreferences();
  const meta = loadConfigSyncMeta();

  const found = await findConfigInDrive(accessToken);
  if (!found) {
    return {
      found: false,
      appliedPrefs: false,
      nextPrefs: currentPrefs,
      syncedLibraryCount: 0,
      syncedSavesCount: 0,
      conflictCount: 0,
      installedCoresCount: 0,
      removedCoresCount: 0,
    };
  }

  options?.onProgress?.('Downloading cloud profile from Google Drive...');
  const rawJson = await downloadDriveConfig(accessToken, found.id);
  const config = parseAppConfig(rawJson);

  const cloudIsNewer =
    !meta.lastSyncedAt ||
    !meta.lastUpdatedAt ||
    config.updatedAt > meta.lastUpdatedAt + 1500;
  const shouldApplyPrefs = Boolean(options?.forceApplyPrefs) || cloudIsNewer;

  // applyAppConfig automatically preserves device-local lowMemoryMode, cacheLimitMb, coreLoadingMode
  const nextPrefs = shouldApplyPrefs ? applyAppConfig(config) : currentPrefs;

  // 1. Merge synced Cloud Library entries with tombstones & favoriteUpdatedAt
  const incomingEntries = config.libraryEntries || [];
  let syncedLibraryCount = 0;
  if (incomingEntries.length > 0) {
    const merged = mergeLibraryLists(incomingEntries, loadCloudLibraryRaw());
    saveCloudLibrary(merged);
    syncedLibraryCount = merged.filter((e) => !e.deletedAt).length;

    // Sync lastPlayedAt, favorite, and coreId onto matching locally cached ROMs
    for (const entry of merged) {
      if (entry.deletedAt) continue;
      const localRom = await getCachedRom(entry.id);
      if (!localRom) continue;
      const nextLastPlayed =
        Math.max(localRom.lastPlayedAt || 0, entry.lastPlayedAt || 0) || undefined;
      const nextFavorite = entry.favorite !== undefined ? Boolean(entry.favorite) : localRom.favorite;
      const nextCore = entry.coreId || localRom.coreId;
      if (
        nextLastPlayed !== localRom.lastPlayedAt ||
        Boolean(nextFavorite) !== Boolean(localRom.favorite) ||
        nextCore !== localRom.coreId
      ) {
        await putCachedRom({
          ...localRom,
          lastPlayedAt: nextLastPlayed,
          favorite: nextFavorite,
          coreId: nextCore,
        });
      }
    }
  }

  // 2. Merge cloud save pointers & pull newer/missing battery SRAM saves (flagging conflicts safely)
  const incomingPointers = config.cloudSaves || [];
  if (incomingPointers.length > 0) {
    const mergedPointers = mergeCloudSavePointers(incomingPointers, loadCloudSavePointers());
    saveCloudSavePointers(mergedPointers);
  }

  let syncedSavesCount = 0;
  let conflictCount = 0;
  const pulledRomIds = new Set<string>();
  const sramPointers = incomingPointers.filter((p) => p.kind === 'sram');

  for (const ptr of sramPointers) {
    try {
      const localSave = await getCachedSave(ptr.id);
      const remoteMs = ptr.remoteModifiedAt || ptr.updatedAt || 0;
      const localMs = localSave?.updatedAt || 0;

      if (localSave && (localSave.syncStatus === 'local-ahead' || localSave.syncStatus === 'conflict')) {
        // Check if cloud save also changed since our last sync -> genuine conflict!
        const lastKnownRemoteMs = localSave.remoteModifiedAt || localSave.syncedAt || 0;
        const remoteDiverged =
          remoteMs > lastKnownRemoteMs + 2000 ||
          (Boolean(localSave.driveFileId) && localSave.driveFileId !== ptr.driveFileId);
        if (remoteDiverged || localSave.syncStatus === 'conflict') {
          await putCachedSave({
            ...localSave,
            syncStatus: 'conflict',
            remoteModifiedAt: remoteMs || localSave.remoteModifiedAt,
            conflictRemoteSize: ptr.size || localSave.conflictRemoteSize,
            driveFileId: ptr.driveFileId || localSave.driveFileId,
          });
          conflictCount += 1;
        }
        pulledRomIds.add(ptr.romId);
        continue;
      }

      if (localSave && localSave.syncStatus === 'local-only') {
        // Local offline save with no prior Drive link, while Drive ALSO has a save -> flag conflict!
        await putCachedSave({
          ...localSave,
          syncStatus: 'conflict',
          remoteModifiedAt: remoteMs || Date.now(),
          conflictRemoteSize: ptr.size,
          driveFileId: ptr.driveFileId,
        });
        conflictCount += 1;
        pulledRomIds.add(ptr.romId);
        continue;
      }

      if (localSave && localMs >= remoteMs - 2000 && localSave.driveFileId === ptr.driveFileId) {
        pulledRomIds.add(ptr.romId);
        continue;
      }

      options?.onProgress?.(`Syncing battery save ${ptr.name}...`);
      const blob = await downloadDriveFile(
        accessToken,
        ptr.driveFileId,
        ptr.size,
        undefined,
        MAX_AUTO_PULL_SRAM_BYTES
      );
      const contentHash = await computeBlobSha256(blob);
      const record: CachedSaveRecord = {
        id: ptr.id,
        romId: ptr.romId,
        romTitle: ptr.romTitle,
        name: ptr.name,
        kind: 'sram',
        slot: 0,
        size: blob.size,
        updatedAt: remoteMs || Date.now(),
        syncedAt: Date.now(),
        remoteModifiedAt: remoteMs || Date.now(),
        syncStatus: 'synced',
        driveFileId: ptr.driveFileId,
        driveFolderId: ptr.driveFolderId,
        contentHash,
        lastSyncedHash: contentHash,
        blob,
      };
      await putCachedSave(record);
      pulledRomIds.add(ptr.romId);
      syncedSavesCount += 1;
    } catch {
      // Ignore individual deleted/missing Drive save files so the rest of profile sync completes
    }
  }

  // Fallback discovery in configured Saves folder for games without explicit pointers yet
  const activeLibrary = loadCloudLibrary();
  const gamesMissingSave = activeLibrary.filter((g) => !pulledRomIds.has(g.id));
  if (gamesMissingSave.length > 0) {
    try {
      const savesFolderId =
        loadPinnedSavesFolder()?.id || (await getOrCreateSavesFolder(accessToken)).id;
      const folderListing = await listDriveFolder(accessToken, savesFolderId);
      const driveSramFiles: DriveFileItem[] = folderListing.files.filter(
        (f) => !f.isFolder && /\.(srm|sav)$/i.test(f.name) && f.size <= MAX_AUTO_PULL_SRAM_BYTES
      );

      for (const game of gamesMissingSave) {
        const base = getBaseName(game.name).toLowerCase();
        const match = driveSramFiles.find((f) => getBaseName(f.name).toLowerCase() === base);
        if (!match) continue;
        const saveId = `${game.id}:sram:0`;
        const localSave = await getCachedSave(saveId);
        const remoteMs = Date.parse(match.modifiedTime) || Date.now();
        if (localSave && (localSave.syncStatus === 'local-ahead' || localSave.syncStatus === 'local-only' || localSave.syncStatus === 'conflict')) {
          const lastKnownRemote = localSave.remoteModifiedAt || localSave.syncedAt || 0;
          if (localSave.syncStatus === 'local-only' || localSave.syncStatus === 'conflict' || remoteMs > lastKnownRemote + 2000) {
            await putCachedSave({
              ...localSave,
              syncStatus: 'conflict',
              remoteModifiedAt: remoteMs,
              conflictRemoteSize: match.size,
              driveFileId: match.id,
            });
            conflictCount += 1;
          }
          continue;
        }
        if (localSave && localSave.updatedAt >= remoteMs - 2000) {
          continue;
        }
        options?.onProgress?.(`Pulling ${match.name} from Google Drive...`);
        const blob = await downloadDriveFile(
          accessToken,
          match.id,
          match.size,
          undefined,
          MAX_AUTO_PULL_SRAM_BYTES
        );
        const contentHash = await computeBlobSha256(blob);
        await putCachedSave({
          id: saveId,
          romId: game.id,
          romTitle: game.title,
          name: match.name,
          kind: 'sram',
          slot: 0,
          size: blob.size,
          updatedAt: remoteMs,
          syncedAt: Date.now(),
          remoteModifiedAt: remoteMs,
          syncStatus: 'synced',
          driveFileId: match.id,
          driveFolderId: match.parents?.[0] || savesFolderId,
          contentHash,
          lastSyncedHash: contentHash,
          blob,
        });
        syncedSavesCount += 1;
      }
    } catch {
      // Non-fatal if saves folder listing fails
    }
  }

  saveConfigSyncMeta({
    driveFileId: found.id,
    lastSyncedAt: Date.now(),
    lastUpdatedAt: Math.max(meta.lastUpdatedAt || 0, config.updatedAt),
  });

  options?.onIncrementalUpdate?.();

  // 3. Reconcile cores using timestamped coreSyncEvents tombstones (plus legacy installedCores)
  const localCores = await getAllCachedCoreSummaries();
  const installedSet = new Set(localCores.map((c) => c.coreId));
  const mergedCoreEvents = mergeCoreSyncEvents(
    config.coreSyncEvents || {},
    loadCoreSyncEvents()
  );

  // Backfill legacy v2 installedCores if no event exists yet
  for (const cid of config.installedCores || []) {
    if (!mergedCoreEvents[cid]) {
      mergedCoreEvents[cid] = { installed: true, updatedAt: config.updatedAt };
    }
  }
  saveCoreSyncEvents(mergedCoreEvents);

  let removedCoresCount = 0;
  for (const [cid, ev] of Object.entries(mergedCoreEvents)) {
    if (!ev.installed && installedSet.has(cid as LibretroCoreId)) {
      await deleteCachedCore(cid as LibretroCoreId);
      installedSet.delete(cid as LibretroCoreId);
      removedCoresCount += 1;
    }
  }

  let installedCoresCount = 0;
  const shouldInstallCores =
    options?.installMissingCores !== false && nextPrefs.coreLoadingMode === 'cache';
  const coresToInstall = Object.entries(mergedCoreEvents)
    .filter(([cid, ev]) => ev.installed && !installedSet.has(cid as LibretroCoreId))
    .map(([cid]) => cid as LibretroCoreId);

  if (shouldInstallCores && coresToInstall.length > 0) {
    for (let i = 0; i < coresToInstall.length; i++) {
      const coreId = coresToInstall[i];
      try {
        options?.onProgress?.(
          `Installing synced core ${coreId} (${i + 1}/${coresToInstall.length})...`
        );
        await enforceCacheBudget(nextPrefs.cacheLimitMb, {
          protectCoreId: coreId,
          extraBytes: 12 * 1024 * 1024,
        });
        await getOrDownloadCore(coreId, undefined, { persist: true });
        installedCoresCount += 1;
        options?.onIncrementalUpdate?.();
      } catch {
        // Continue installing remaining cores if one fails
      }
    }
  }

  return {
    found: true,
    appliedPrefs: shouldApplyPrefs,
    nextPrefs,
    syncedLibraryCount,
    syncedSavesCount,
    conflictCount,
    installedCoresCount,
    removedCoresCount,
    cloudUpdatedAt: config.updatedAt,
    fileModifiedTime: found.modifiedTime,
  };
}

export type SaveConflictResolution = 'keep-local' | 'use-cloud' | 'backup-and-use-cloud';

export async function resolveSaveConflict(
  accessToken: string,
  saveId: string,
  resolution: SaveConflictResolution
): Promise<CachedSaveRecord> {
  const localSave = await getCachedSave(saveId);
  if (!localSave) {
    throw new Error('Local save file was no longer found in cache.');
  }

  if (resolution === 'keep-local') {
    const savesFolderId = loadPinnedSavesFolder()?.id;
    const uploaded = await uploadSaveToDrive(accessToken, {
      fileName: localSave.name,
      blob: localSave.blob,
      existingFileId: localSave.driveFileId,
      folderId: savesFolderId || localSave.driveFolderId,
    });
    const resolved: CachedSaveRecord = {
      ...localSave,
      driveFileId: uploaded.id,
      driveFolderId: uploaded.parents?.[0] || savesFolderId || localSave.driveFolderId,
      syncedAt: Date.now(),
      remoteModifiedAt: Date.parse(uploaded.modifiedTime) || Date.now(),
      conflictRemoteSize: undefined,
      syncStatus: 'synced',
      lastSyncedHash: localSave.contentHash,
    };
    await putCachedSave(resolved);
    return resolved;
  }

  // Export local backup first if requested
  if (resolution === 'backup-and-use-cloud') {
    const url = URL.createObjectURL(localSave.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = localSave.name.replace(/(\.[^.]+)$/, '.local-backup$1');
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!localSave.driveFileId) {
    throw new Error('No cloud save file ID is linked to download.');
  }

  const cloudBlob = await downloadDriveFile(
    accessToken,
    localSave.driveFileId,
    localSave.conflictRemoteSize,
    undefined,
    MAX_AUTO_PULL_SRAM_BYTES
  );
  const contentHash = await computeBlobSha256(cloudBlob);
  const remoteMs = localSave.remoteModifiedAt || Date.now();
  const resolved: CachedSaveRecord = {
    ...localSave,
    size: cloudBlob.size,
    updatedAt: remoteMs,
    syncedAt: Date.now(),
    remoteModifiedAt: remoteMs,
    conflictRemoteSize: undefined,
    syncStatus: 'synced',
    contentHash,
    lastSyncedHash: contentHash,
    blob: cloudBlob,
  };
  await putCachedSave(resolved);
  return resolved;
}
