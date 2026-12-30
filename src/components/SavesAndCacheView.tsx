import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudUpload,
  Cpu,
  Download,
  Folder,
  FolderSync,
  HardDrive,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  formatRelativeTime,
  getCoreDescriptor,
  getSaveComparisonLabel,
  isBiosFileName,
} from '../lib/cores';
import {
  clearAllLocalCache,
  deleteCachedBios,
  deleteCachedCore,
  deleteCachedSave,
  enforceCacheBudget,
  getCachedSave,
  putCachedBios,
  putCachedSave,
} from '../lib/cacheDb';
import { downloadDriveFile, listDriveFolder, uploadSaveToDrive } from '../lib/drive';
import {
  loadPinnedBiosFolder,
  loadPinnedSavesFolder,
  recordCoreSyncEvent,
  savePinnedBiosFolder,
  savePinnedSavesFolder,
} from '../lib/preferences';
import type {
  CachedBiosSummary,
  CachedCoreSummary,
  CachedSaveSummary,
  ControllerPreferences,
  DriveBreadcrumb,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { DriveFolderPickerModal } from './DriveFolderPickerModal';

interface SavesAndCacheViewProps {
  accessToken: string | null;
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences) => void;
  saves: CachedSaveSummary[];
  cores: CachedCoreSummary[];
  biosList: CachedBiosSummary[];
  stats: {
    romCount: number;
    saveCount: number;
    coreCount: number;
    biosCount: number;
    cacheBytes: number;
    quotaBytes: number | null;
    usageBytes: number | null;
  };
  onRefreshCache: () => Promise<void>;
  onAuthExpired: () => void;
  onReconnectDrive: () => void;
  onResolveConflict: (save: CachedSaveSummary) => void;
  onOpenCoreDownloader: () => void;
}

export function SavesAndCacheView({
  accessToken,
  prefs,
  onPrefsChange,
  saves,
  cores,
  biosList,
  stats,
  onRefreshCache,
  onAuthExpired,
  onReconnectDrive,
  onResolveConflict,
  onOpenCoreDownloader,
}: SavesAndCacheViewProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const [saveToSync, setSaveToSync] = useState<CachedSaveSummary | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [saveToDelete, setSaveToDelete] = useState<CachedSaveSummary | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmEnableAutoSync, setConfirmEnableAutoSync] = useState(false);
  const [confirmBatchSync, setConfirmBatchSync] = useState(false);
  const [pinnedSavesFolder, setPinnedSavesFolder] = useState<DriveBreadcrumb | null>(() =>
    loadPinnedSavesFolder()
  );
  const [pinnedBiosFolder, setPinnedBiosFolder] = useState<DriveBreadcrumb | null>(() =>
    loadPinnedBiosFolder()
  );
  const [folderPickerTarget, setFolderPickerTarget] = useState<'saves' | 'bios' | null>(null);
  const [biosSyncBusy, setBiosSyncBusy] = useState(false);
  const biosInputRef = useRef<HTMLInputElement | null>(null);

  const installedCoreBytes = cores.reduce((sum, c) => sum + c.size, 0);
  const conflictSaves = saves.filter((s) => s.syncStatus === 'conflict');
  const pendingSaves = saves.filter(
    (s) => s.syncStatus !== 'synced' && s.syncStatus !== 'conflict'
  );
  const limitBytes = Math.max(128, prefs.cacheLimitMb) * 1024 * 1024;
  const budgetPct = Math.min(100, Math.round((stats.cacheBytes / limitBytes) * 100));

  const handleConfirmSyncToDrive = async () => {
    if (!saveToSync) return;
    if (!accessToken) {
      setSaveToSync(null);
      onReconnectDrive();
      return;
    }
    setSyncBusy(true);
    try {
      const fullSave = await getCachedSave(saveToSync.id);
      if (!fullSave) {
        setNotice('Save data was no longer present in local cache.');
        setSaveToSync(null);
        return;
      }
      const uploaded = await uploadSaveToDrive(accessToken, {
        fileName: fullSave.name,
        blob: fullSave.blob,
        existingFileId: fullSave.driveFileId,
        folderId: pinnedSavesFolder?.id || fullSave.driveFolderId,
      });
      const createdCopy = Boolean(fullSave.driveFileId && uploaded.id !== fullSave.driveFileId);
      await putCachedSave({
        ...fullSave,
        driveFileId: uploaded.id,
        driveFolderId: uploaded.parents?.[0] || pinnedSavesFolder?.id || fullSave.driveFolderId,
        syncedAt: Date.now(),
        remoteModifiedAt: Date.parse(uploaded.modifiedTime) || Date.now(),
        syncStatus: 'synced',
        lastSyncedHash: fullSave.contentHash,
      });
      await onRefreshCache();
      setNotice(
        createdCopy
          ? `Google Drive blocked overwriting the original file, so a synced copy of ${fullSave.name} was saved in your XRetroDeck Saves folder.`
          : `Synced ${fullSave.name} to Google Drive.`
      );
      setSaveToSync(null);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        setSaveToSync(null);
        onAuthExpired();
        return;
      }
      setNotice(err?.message || 'Failed to sync save to Google Drive.');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleConfirmBatchSync = async () => {
    if (pendingSaves.length === 0) return;
    if (!accessToken) {
      setConfirmBatchSync(false);
      onReconnectDrive();
      return;
    }
    setSyncBusy(true);
    let syncedCount = 0;
    try {
      for (const summary of pendingSaves) {
        const fullSave = await getCachedSave(summary.id);
        if (!fullSave) continue;
        const uploaded = await uploadSaveToDrive(accessToken, {
          fileName: fullSave.name,
          blob: fullSave.blob,
          existingFileId: fullSave.driveFileId,
          folderId: pinnedSavesFolder?.id || fullSave.driveFolderId,
        });
        await putCachedSave({
          ...fullSave,
          driveFileId: uploaded.id,
          driveFolderId: uploaded.parents?.[0] || pinnedSavesFolder?.id || fullSave.driveFolderId,
          syncedAt: Date.now(),
          remoteModifiedAt: Date.parse(uploaded.modifiedTime) || Date.now(),
          syncStatus: 'synced',
          lastSyncedHash: fullSave.contentHash,
        });
        syncedCount += 1;
      }
      await onRefreshCache();
      setConfirmBatchSync(false);
      setNotice(`Synced ${syncedCount} pending save file${syncedCount === 1 ? '' : 's'} to Google Drive.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        setConfirmBatchSync(false);
        onAuthExpired();
        return;
      }
      setNotice(err?.message || `Synced ${syncedCount} saves before encountering an error.`);
      setConfirmBatchSync(false);
    } finally {
      setSyncBusy(false);
    }
  };

  const handleDownloadBackup = async (summary: CachedSaveSummary) => {
    const fullSave = await getCachedSave(summary.id);
    if (!fullSave) return;
    const url = URL.createObjectURL(fullSave.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fullSave.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleOptimizeCache = async () => {
    const result = await enforceCacheBudget(prefs.cacheLimitMb);
    await onRefreshCache();
    if (result.evictedRoms === 0 && result.evictedCores === 0) {
      setNotice(`Cache is already within your ${prefs.cacheLimitMb} MB Xbox One budget.`);
    } else {
      setNotice(
        `Freed ${formatBytes(result.freedBytes)} (${result.evictedRoms} ROM${result.evictedRoms === 1 ? '' : 's'}, ${result.evictedCores} core${result.evictedCores === 1 ? '' : 's'}). Battery saves and favorites were preserved.`
      );
    }
  };

  const handleSyncBiosFromDrive = async () => {
    if (!pinnedBiosFolder) return;
    if (!accessToken) {
      onReconnectDrive();
      return;
    }
    setBiosSyncBusy(true);
    setNotice(`Scanning Drive folder "${pinnedBiosFolder.name}" for BIOS files...`);
    let synced = 0;
    try {
      const res = await listDriveFolder(accessToken, pinnedBiosFolder.id);
      const biosFiles = res.files.filter((f) => !f.isFolder && isBiosFileName(f.name));
      if (biosFiles.length === 0) {
        setNotice(`No recognized BIOS or system files found in "${pinnedBiosFolder.name}".`);
        return;
      }
      for (const file of biosFiles) {
        if (file.size > 32 * 1024 * 1024) continue;
        setNotice(`Downloading ${file.name} from Google Drive...`);
        const blob = await downloadDriveFile(
          accessToken,
          file.id,
          file.size,
          undefined,
          32 * 1024 * 1024
        );
        await putCachedBios({
          name: file.name,
          blob,
          size: blob.size,
          driveId: file.id,
          cachedAt: Date.now(),
        });
        synced += 1;
      }
      await onRefreshCache();
      setNotice(
        `Synced ${synced} BIOS file${synced === 1 ? '' : 's'} from "${pinnedBiosFolder.name}".`
      );
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      setNotice(err?.message || 'Failed to sync BIOS files from Google Drive.');
    } finally {
      setBiosSyncBusy(false);
    }
  };

  const handleClearSavesFolder = () => {
    savePinnedSavesFolder(null);
    setPinnedSavesFolder(null);
    setNotice('Reset Google Drive Saves folder to default (XRetroDeck Saves).');
    void onRefreshCache();
  };

  const handleUnpinBiosFolder = () => {
    savePinnedBiosFolder(null);
    setPinnedBiosFolder(null);
    setNotice('Unpinned Google Drive BIOS folder.');
    void onRefreshCache();
  };

  const handleUploadLocalBios = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    let added = 0;
    let skipped = 0;
    try {
      for (const file of Array.from(fileList)) {
        if (file.size > 32 * 1024 * 1024) {
          skipped += 1;
          continue;
        }
        await putCachedBios({
          name: file.name,
          blob: file,
          size: file.size,
          cachedAt: Date.now(),
        });
        added += 1;
      }
      await onRefreshCache();
      if (skipped > 0) {
        setNotice(
          `Saved ${added} BIOS file${added === 1 ? '' : 's'} (${skipped} skipped over 32 MB limit).`
        );
      } else {
        setNotice(`Saved ${added} local BIOS file${added === 1 ? '' : 's'} to cache.`);
      }
    } catch (err: any) {
      setNotice(err?.message || 'Failed to save local BIOS file.');
    }
  };

  const handleConfirmDeleteSave = async () => {
    if (!saveToDelete) return;
    await deleteCachedSave(saveToDelete.id);
    setSaveToDelete(null);
    await onRefreshCache();
  };

  const handleConfirmClearAll = async () => {
    await clearAllLocalCache();
    setConfirmClearAll(false);
    await onRefreshCache();
    setNotice('Cleared all locally cached ROMs, saves, cores, and BIOS files.');
  };

  const handleToggleAutoSync = () => {
    if (prefs.autoSyncDrive) {
      onPrefsChange({ ...prefs, autoSyncDrive: false });
      setNotice('Automatic Google Drive save sync turned off.');
    } else {
      setConfirmEnableAutoSync(true);
    }
  };

  return (
    <div className="space-y-8">
      {/* Storage Overview & Auto-Sync Control */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Local Cache & Cloud Sync</h1>
            <p className="mt-1 text-sm text-slate-400 font-mono-tabular">
              {formatBytes(stats.cacheBytes)} / {prefs.cacheLimitMb} MB budget · {stats.romCount}{' '}
              ROMs · {stats.saveCount} saves · {stats.coreCount} cores · {stats.biosCount} BIOS
              {stats.quotaBytes ? ` · Edge quota ${formatBytes(stats.quotaBytes)}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {pendingSaves.length > 0 && (
              <button
                type="button"
                data-focusable="true"
                onClick={() => (accessToken ? setConfirmBatchSync(true) : onReconnectDrive())}
                className="inline-flex items-center gap-2 rounded-lg bg-[#107C10] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#169C16] whitespace-nowrap"
              >
                <CloudUpload className="h-4 w-4" />
                {accessToken
                  ? `Sync Pending (${pendingSaves.length})`
                  : `Reconnect to Sync (${pendingSaves.length})`}
              </button>
            )}
            <button
              type="button"
              data-focusable="true"
              onClick={() => void handleOptimizeCache()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
            >
              Optimize Cache
            </button>
            <button
              type="button"
              data-focusable="true"
              onClick={() => setConfirmClearAll(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              Clear Local Cache
            </button>
          </div>
        </div>

        {/* Cache Budget Bar + Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Xbox One Edge Cache Budget ({budgetPct}% used)</span>
            <select
              data-focusable="true"
              value={prefs.cacheLimitMb}
              aria-label="Local cache budget limit"
              onChange={(e) => onPrefsChange({ ...prefs, cacheLimitMb: Number(e.target.value) })}
              className="rounded-md border border-white/15 bg-[#11151B] px-2.5 py-1 text-xs text-white"
            >
              <option value={256}>256 MB (Strict)</option>
              <option value={512}>512 MB (Xbox One)</option>
              <option value={1024}>1024 MB (Expanded)</option>
              <option value={2048}>2048 MB (Desktop)</option>
            </select>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full transition-all ${
                budgetPct >= 90 ? 'bg-red-500' : budgetPct >= 75 ? 'bg-amber-400' : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.max(2, budgetPct)}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/10 pt-4">
          <div className="flex items-start gap-3">
            <Cloud
              className={`h-5 w-5 mt-0.5 shrink-0 ${prefs.autoSyncDrive ? 'text-emerald-400' : 'text-slate-500'}`}
            />
            <div>
              <div className="text-sm font-semibold text-white">
                Automatic Google Drive Save Sync:{' '}
                <span className={prefs.autoSyncDrive ? 'text-emerald-400' : 'text-slate-400'}>
                  {prefs.autoSyncDrive ? 'Enabled' : 'Off'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Pulls newer battery saves from Drive on launch and automatically pushes changed
                SRAM back to Drive during play, pause, and exit.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={handleToggleAutoSync}
            className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              prefs.autoSyncDrive
                ? 'border border-white/15 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                : 'bg-[#107C10] text-white hover:bg-[#169C16]'
            }`}
          >
            {prefs.autoSyncDrive ? 'Disable Auto-Sync' : 'Enable Auto-Sync'}
          </button>
        </div>
      </section>

      {conflictSaves.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-5 py-4 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-amber-100">
                {conflictSaves.length} battery save conflict
                {conflictSaves.length === 1 ? '' : 's'} detected
              </div>
              <p className="mt-0.5 text-amber-200/80">
                Both this device and Google Drive have newer changes. Resolve each conflict below
                before auto-sync resumes for those games.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-focusable="true"
            onClick={() =>
              accessToken ? onResolveConflict(conflictSaves[0]) : onReconnectDrive()
            }
            className="rounded-lg border border-amber-400/40 bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
          >
            {accessToken ? 'Resolve First Conflict' : 'Reconnect to Resolve'}
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {/* Save Files Table */}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-white">
          Battery Saves & Save States
        </h2>

        {saves.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#171C24] p-8 text-center">
            <p className="text-sm text-slate-300">No cached saves or save states yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Saves appear here automatically when you load a save from Drive or play a game.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-[#171C24] divide-y divide-white/10">
            {saves.map((save) => (
              <div
                key={save.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-5 py-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="font-medium text-sm text-white truncate">
                      {save.romTitle}
                    </span>
                    <span className="text-xs text-slate-400 font-mono-tabular">
                      {save.kind === 'sram' ? 'Battery SRAM' : `State Slot ${save.slot}`}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400 font-mono-tabular truncate">
                    {save.name} · {formatBytes(save.size)} · Local {formatRelativeTime(save.updatedAt)} ·{' '}
                    Cloud{' '}
                    {save.remoteModifiedAt || save.syncedAt
                      ? formatRelativeTime((save.remoteModifiedAt || save.syncedAt)!)
                      : 'Never'}{' '}
                    ·{' '}
                    <span
                      className={
                        save.syncStatus === 'conflict'
                          ? 'text-amber-300 font-semibold'
                          : save.syncStatus === 'synced'
                            ? 'text-emerald-400'
                            : save.syncStatus === 'local-ahead'
                              ? 'text-amber-300'
                              : 'text-slate-300'
                      }
                    >
                      {save.syncStatus === 'conflict'
                        ? 'Conflict — choose version'
                        : save.syncStatus === 'synced'
                          ? 'In sync'
                          : save.syncStatus === 'local-ahead'
                            ? 'Local newer'
                            : 'Local only'}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {save.syncStatus === 'conflict' ? (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() =>
                        accessToken ? onResolveConflict(save) : onReconnectDrive()
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {accessToken ? 'Resolve Conflict' : 'Reconnect to Resolve'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => (accessToken ? setSaveToSync(save) : onReconnectDrive())}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#169C16]"
                    >
                      <CloudUpload className="h-3.5 w-3.5" />
                      {accessToken ? 'Sync to Drive' : 'Reconnect to Sync'}
                    </button>
                  )}
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => handleDownloadBackup(save)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setSaveToDelete(save)}
                    aria-label={`Delete local save ${save.name}`}
                    className="rounded-lg border border-white/15 bg-[#1D232E] p-2 text-slate-400 hover:text-red-400 hover:bg-[#252D3B]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Google Drive Folders for Saves & BIOS */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] divide-y divide-white/10">
        <div className="px-5 py-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Google Drive Folders
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Choose custom Google Drive folders for your game saves and system BIOS files.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <Folder className="h-4 w-4 text-sky-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">
                Saves Folder:{' '}
                <span className={pinnedSavesFolder ? 'text-sky-300' : 'text-slate-400'}>
                  {pinnedSavesFolder ? pinnedSavesFolder.name : 'XRetroDeck Saves (default)'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                New battery saves, Drive syncs, and config backups are uploaded and matched here first.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-focusable="true"
              onClick={() => (accessToken ? setFolderPickerTarget('saves') : onReconnectDrive())}
              className="rounded-lg bg-[#1D232E] border border-white/15 px-3.5 py-2 text-xs font-medium text-white hover:bg-[#252D3B] whitespace-nowrap"
            >
              {pinnedSavesFolder ? 'Change Saves Folder' : 'Set Saves Folder'}
            </button>
            {pinnedSavesFolder && (
              <button
                type="button"
                data-focusable="true"
                onClick={handleClearSavesFolder}
                className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs text-slate-300 hover:text-red-300"
              >
                Use Default
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <Folder className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-medium text-white truncate">
                BIOS Folder:{' '}
                <span className={pinnedBiosFolder ? 'text-emerald-300' : 'text-slate-400'}>
                  {pinnedBiosFolder ? pinnedBiosFolder.name : 'Not set'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Missing PlayStation, Neo Geo, PC Engine, GBA, and Sega CD BIOS files auto-load from here.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-focusable="true"
              onClick={() => (accessToken ? setFolderPickerTarget('bios') : onReconnectDrive())}
              className="rounded-lg bg-[#1D232E] border border-white/15 px-3.5 py-2 text-xs font-medium text-white hover:bg-[#252D3B] whitespace-nowrap"
            >
              {pinnedBiosFolder ? 'Change BIOS Folder' : 'Set BIOS Folder'}
            </button>
            {pinnedBiosFolder && (
              <button
                type="button"
                data-focusable="true"
                onClick={handleUnpinBiosFolder}
                className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs text-slate-300 hover:text-red-300"
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Installed Libretro Cores Summary */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Installed Libretro Cores
            </h2>
            <p className="mt-0.5 text-xs text-slate-400 font-mono-tabular">
              {cores.length} core{cores.length === 1 ? '' : 's'} installed ·{' '}
              {formatBytes(installedCoreBytes)} used · Mode:{' '}
              {prefs.coreLoadingMode === 'cache' ? 'Save Locally' : 'Dynamic (RAM Only)'}
            </p>
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={onOpenCoreDownloader}
            className="inline-flex items-center gap-2 rounded-lg bg-[#107C10] px-4 py-2 text-xs font-semibold text-white hover:bg-[#169C16] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Open Core Downloader
          </button>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#171C24] divide-y divide-white/10">
          {cores.length === 0 ? (
            <div className="px-5 py-6 text-center">
              <p className="text-sm text-slate-300">No emulator cores saved locally yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Open the Core Downloader tab to browse the live CDN catalog and install cores to
                IndexedDB.
              </p>
            </div>
          ) : (
            cores.map((core) => {
              const desc = getCoreDescriptor(core.coreId);
              return (
                <div
                  key={core.coreId}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Cpu className="h-4 w-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{desc.name}</div>
                      <div className="text-xs text-slate-400 font-mono-tabular truncate">
                        {desc.systemLabel} · {formatBytes(core.size)} · Cached{' '}
                        {formatRelativeTime(core.cachedAt)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() =>
                      void deleteCachedCore(core.coreId).then(() => {
                        recordCoreSyncEvent(core.coreId, false);
                        return onRefreshCache();
                      })
                    }
                    className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs text-slate-300 hover:text-red-300 shrink-0"
                  >
                    Remove
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* BIOS & System Files */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              BIOS & System Files
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Load BIOS images from a pinned Google Drive folder or local storage for PlayStation,
              Neo Geo, PC Engine, GBA, GB/GBC, Sega CD, and FDS.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={biosInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleUploadLocalBios(e.target.files);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              data-focusable="true"
              onClick={() => biosInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              Load Local BIOS File
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#171C24] divide-y divide-white/10">
          {/* Pinned Google Drive BIOS Folder Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 bg-[#141921]/60">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200">
                {pinnedBiosFolder
                  ? `Pinned Drive BIOS Folder: ${pinnedBiosFolder.name}`
                  : 'No Google Drive BIOS Folder Pinned'}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                {pinnedBiosFolder
                  ? 'Missing BIOS files are also fetched automatically from this folder when a game launches.'
                  : 'Open the Drive tab, navigate to your BIOS folder, and select Pin BIOS.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-focusable="true"
                onClick={() => (accessToken ? setFolderPickerTarget('bios') : onReconnectDrive())}
                className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
              >
                {pinnedBiosFolder ? 'Change Folder' : 'Set BIOS Folder'}
              </button>
              {pinnedBiosFolder && (
                <>
                  <button
                    type="button"
                    data-focusable="true"
                    disabled={biosSyncBusy}
                    onClick={() => void handleSyncBiosFromDrive()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
                  >
                    <FolderSync className="h-3.5 w-3.5" />
                    {biosSyncBusy ? 'Syncing...' : 'Sync BIOS from Drive'}
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleUnpinBiosFolder}
                    className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-2 text-xs font-medium text-slate-300 hover:bg-[#252D3B]"
                  >
                    Unpin
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Cached BIOS Entries */}
          {biosList.length === 0 ? (
            <div className="px-5 py-6 text-center">
              <p className="text-sm text-slate-300">No BIOS files cached yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Pin a BIOS folder in the Drive tab and sync it here, or load local BIOS files
                above.
              </p>
            </div>
          ) : (
            biosList.map((bios) => (
              <div key={bios.name} className="flex items-center justify-between gap-3 px-5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <HardDrive className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{bios.name}</div>
                    <div className="text-xs text-slate-400 font-mono-tabular">
                      {formatBytes(bios.size)} · Cached {formatRelativeTime(bios.cachedAt)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => void deleteCachedBios(bios.name).then(onRefreshCache)}
                  className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs text-slate-300 hover:text-red-300 shrink-0"
                >
                  Remove
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <ConfirmDialog
        open={confirmEnableAutoSync}
        title="Enable automatic Google Drive save sync?"
        description="When enabled, XRetroDeck will automatically check Google Drive for newer battery saves on launch and upload/update changed .srm and .sav files in your XRetroDeck Saves folder during gameplay, pause, and exit."
        confirmLabel="Enable Auto-Sync"
        onCancel={() => setConfirmEnableAutoSync(false)}
        onConfirm={() => {
          onPrefsChange({ ...prefs, autoSyncDrive: true });
          setConfirmEnableAutoSync(false);
          setNotice('Automatic Google Drive save sync enabled.');
        }}
      />

      <ConfirmDialog
        open={confirmBatchSync}
        title={`Sync ${pendingSaves.length} pending save${pendingSaves.length === 1 ? '' : 's'} to Google Drive?`}
        description="This will upload or update the following local save files in your Google Drive."
        details={pendingSaves.map((s) => {
          const cloudMs = s.remoteModifiedAt || s.syncedAt;
          return `${s.name} · Local ${formatRelativeTime(s.updatedAt)} vs Cloud ${cloudMs ? formatRelativeTime(cloudMs) : 'Never'}`;
        })}
        confirmLabel={`Sync ${pendingSaves.length} Save${pendingSaves.length === 1 ? '' : 's'}`}
        busy={syncBusy}
        onCancel={() => setConfirmBatchSync(false)}
        onConfirm={() => void handleConfirmBatchSync()}
      />

      <ConfirmDialog
        open={Boolean(saveToSync)}
        title={
          saveToSync?.driveFileId
            ? `Overwrite ${saveToSync.name} in Google Drive?`
            : `Upload ${saveToSync?.name} to Google Drive?`
        }
        description={
          saveToSync?.driveFileId
            ? 'This will update the existing save file in Google Drive with your local copy (or save an app-managed copy if Google restricts overwriting).'
            : 'This will upload your local save file into your configured Google Drive Saves folder.'
        }
        details={
          saveToSync
            ? (() => {
                const cloudMs = saveToSync.remoteModifiedAt || saveToSync.syncedAt;
                const cmp = getSaveComparisonLabel(saveToSync.updatedAt, cloudMs);
                const statusLine =
                  cmp === 'cloud-newer'
                    ? 'Status: Cloud save is newer than local'
                    : cmp === 'local-newer'
                      ? 'Status: Local save is newer than cloud'
                      : cmp === 'same'
                        ? 'Status: Local and cloud match'
                        : 'Status: Local save has not been uploaded yet';
                return [
                  `Game: ${saveToSync.romTitle} (${formatBytes(saveToSync.size)})`,
                  `Local save last used: ${formatDateTime(saveToSync.updatedAt)}`,
                  `Cloud save last updated: ${cloudMs ? formatDateTime(cloudMs) : 'Not synced yet'}`,
                  statusLine,
                ];
              })()
            : undefined
        }
        confirmLabel={saveToSync?.driveFileId ? 'Overwrite in Drive' : 'Upload to Drive'}
        busy={syncBusy}
        onCancel={() => setSaveToSync(null)}
        onConfirm={() => void handleConfirmSyncToDrive()}
      />

      <ConfirmDialog
        open={Boolean(saveToDelete)}
        title={`Delete local save ${saveToDelete?.name}?`}
        description="This deletes the save from local IndexedDB storage. Any file already synced to Google Drive is untouched."
        confirmLabel="Delete Local Save"
        danger
        onCancel={() => setSaveToDelete(null)}
        onConfirm={() => void handleConfirmDeleteSave()}
      />

      <ConfirmDialog
        open={confirmClearAll}
        title="Clear all local cache?"
        description="This will remove all locally cached ROMs, saves, BIOS files, and RetroArch WASM cores from this browser. Files stored in Google Drive will not be affected."
        confirmLabel="Clear Everything"
        danger
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={() => void handleConfirmClearAll()}
      />

      {accessToken && (
        <DriveFolderPickerModal
          open={folderPickerTarget !== null}
          accessToken={accessToken}
          title={
            folderPickerTarget === 'saves'
              ? 'Select Google Drive Saves Folder'
              : 'Select Google Drive BIOS Folder'
          }
          description={
            folderPickerTarget === 'saves'
              ? 'Pick an existing folder or create a new one where XRetroDeck will store and match .srm / .sav save files.'
              : 'Pick an existing folder or create a new one containing your system BIOS files.'
          }
          initialFolder={folderPickerTarget === 'saves' ? pinnedSavesFolder : pinnedBiosFolder}
          onCancel={() => setFolderPickerTarget(null)}
          onAuthExpired={onAuthExpired}
          onSelect={(folder) => {
            if (folderPickerTarget === 'saves') {
              savePinnedSavesFolder(folder);
              setPinnedSavesFolder(folder);
              setNotice(`Set Google Drive Saves folder to "${folder.name}".`);
              void onRefreshCache();
            } else if (folderPickerTarget === 'bios') {
              savePinnedBiosFolder(folder);
              setPinnedBiosFolder(folder);
              setNotice(
                `Set Google Drive BIOS folder to "${folder.name}". Use Sync BIOS from Drive to cache files now.`
              );
              void onRefreshCache();
            }
            setFolderPickerTarget(null);
          }}
        />
      )}
    </div>
  );
}
