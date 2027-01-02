import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CloudDownload,
  Folder,
  FileCode2,
  Pin,
  PinOff,
  Play,
  RefreshCw,
  Save,
  Search,
} from 'lucide-react';
import {
  CORES,
  SYSTEMS,
  XBOX_MAX_SINGLE_ROM_BYTES,
  XBOX_ROM_WARNING_BYTES,
  cleanRomTitle,
  detectSystemFromFileName,
  formatBytes,
  formatRelativeTime,
  getCoreDescriptor,
  getSaveComparisonLabel,
  isBiosFileName,
  isRomFileName,
  isSaveFileName,
  isSramFileName,
  isStateFileName,
  parseCoreIdFromZipName,
} from '../lib/cores';
import { hasDriveReadScope } from '../lib/auth';
import {
  downloadDriveFile,
  findMatchingSavesInDrive,
  listDriveFolder,
  listSharedWithMe,
  searchDriveFiles,
} from '../lib/drive';
import {
  enforceCacheBudget,
  getCachedRom,
  getSavesForRom,
  importCoreFromZip,
  putCachedBios,
  putCachedRom,
  putCachedSave,
} from '../lib/cacheDb';
import {
  loadPinnedBiosFolder,
  loadPinnedFolder,
  loadPinnedSavesFolder,
  savePinnedBiosFolder,
  savePinnedFolder,
  savePinnedSavesFolder,
} from '../lib/preferences';
import type {
  CachedRomRecord,
  CachedSaveRecord,
  DriveBreadcrumb,
  DriveFileItem,
  LaunchRequest,
  LibretroCoreId,
  SystemId,
} from '../types';

interface DriveBrowserViewProps {
  accessToken: string;
  cacheLimitMb: number;
  onAuthExpired: () => void;
  onReauthorizeDrive?: () => void;
  onCacheUpdated: () => Promise<void>;
  onLaunchRequest: (req: LaunchRequest) => void;
  registerGoBack?: (fn: () => boolean) => void;
}

export function DriveBrowserView({
  accessToken,
  cacheLimitMb,
  onAuthExpired,
  onReauthorizeDrive,
  onCacheUpdated,
  onLaunchRequest,
  registerGoBack,
}: DriveBrowserViewProps) {
  const [pinnedFolder, setPinnedFolder] = useState<DriveBreadcrumb | null>(() => loadPinnedFolder());
  const [pinnedSavesFolder, setPinnedSavesFolder] = useState<DriveBreadcrumb | null>(() =>
    loadPinnedSavesFolder()
  );
  const [pinnedBiosFolder, setPinnedBiosFolder] = useState<DriveBreadcrumb | null>(() =>
    loadPinnedBiosFolder()
  );
  const [breadcrumbs, setBreadcrumbs] = useState<DriveBreadcrumb[]>(() => {
    const pinned = loadPinnedFolder();
    return pinned ? [{ id: 'root', name: 'My Drive' }, pinned] : [{ id: 'root', name: 'My Drive' }];
  });
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<
    'folder' | 'all-roms' | 'all-saves' | 'bios' | 'shared'
  >('folder');
  const [showAllFiles, setShowAllFiles] = useState(false);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());

  // Selected ROM inspector state
  const [selectedRom, setSelectedRom] = useState<DriveFileItem | null>(null);
  const [selectedSystem, setSelectedSystem] = useState<SystemId>('snes');
  const [selectedCore, setSelectedCore] = useState<LibretroCoreId>('snes9x');
  const [matchingSaves, setMatchingSaves] = useState<DriveFileItem[]>([]);
  const [localRomSaves, setLocalRomSaves] = useState<CachedSaveRecord[]>([]);
  const [loadingSaves, setLoadingSaves] = useState(false);
  const [chosenSaveId, setChosenSaveId] = useState<string>('auto');
  const [downloadProgress, setDownloadProgress] = useState<string | null>(null);
  const [biosNotice, setBiosNotice] = useState<string | null>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const loadFolder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let items: DriveFileItem[];
      if (searchScope === 'shared' && !searchQuery.trim()) {
        items = await listSharedWithMe(accessToken);
      } else if (searchScope === 'folder' && !searchQuery.trim()) {
        const res = await listDriveFolder(accessToken, currentFolder.id);
        items = res.files;
      } else {
        const filterType =
          searchScope === 'all-roms'
            ? 'roms'
            : searchScope === 'all-saves'
              ? 'saves'
              : searchScope === 'bios'
                ? 'bios'
                : 'all';
        items = await searchDriveFiles(accessToken, searchQuery, filterType);
      }

      // If viewing a folder directly, filter to folders + ROMs + saves + BIOS zips/bins
      setFiles(items);

      // Check which Drive ROMs are already cached in IndexedDB
      const hits = new Set<string>();
      await Promise.all(
        items
          .filter((i) => !i.isFolder && isRomFileName(i.name))
          .map(async (i) => {
            const existing = await getCachedRom(`drive:${i.id}`);
            if (existing) hits.add(i.id);
          })
      );
      setCachedIds(hits);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      setError(err?.message || 'Unable to list Google Drive files.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, currentFolder.id, onAuthExpired, searchQuery, searchScope]);

  useEffect(() => {
    void loadFolder();
  }, [loadFolder]);

  // Let B button go up a folder when inside subfolders
  useEffect(() => {
    if (!registerGoBack) return;
    registerGoBack(() => {
      if (selectedRom) {
        setSelectedRom(null);
        return true;
      }
      if (breadcrumbs.length > 1 && searchScope === 'folder') {
        setBreadcrumbs((prev) => prev.slice(0, -1));
        return true;
      }
      return false;
    });
  }, [breadcrumbs.length, registerGoBack, searchScope, selectedRom]);

  const handleOpenFolder = (folder: DriveFileItem) => {
    setSelectedRom(null);
    setSearchScope('folder');
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handleTogglePin = () => {
    if (currentFolder.id === 'root') return;
    if (pinnedFolder?.id === currentFolder.id) {
      savePinnedFolder(null);
      setPinnedFolder(null);
    } else {
      savePinnedFolder(currentFolder);
      setPinnedFolder(currentFolder);
    }
    void onCacheUpdated();
  };

  const handleTogglePinSaves = () => {
    if (currentFolder.id === 'root') return;
    if (pinnedSavesFolder?.id === currentFolder.id) {
      savePinnedSavesFolder(null);
      setPinnedSavesFolder(null);
      setBiosNotice('Reset Google Drive Saves folder to default (XRetroDeck Saves).');
    } else {
      savePinnedSavesFolder(currentFolder);
      setPinnedSavesFolder(currentFolder);
      setBiosNotice(
        `Set "${currentFolder.name}" as your Google Drive Saves folder for uploads and matching.`
      );
    }
    void onCacheUpdated();
  };

  const handleTogglePinBios = () => {
    if (currentFolder.id === 'root') return;
    if (pinnedBiosFolder?.id === currentFolder.id) {
      savePinnedBiosFolder(null);
      setPinnedBiosFolder(null);
      setBiosNotice('Unpinned Google Drive BIOS folder.');
    } else {
      savePinnedBiosFolder(currentFolder);
      setPinnedBiosFolder(currentFolder);
      setBiosNotice(
        `Pinned "${currentFolder.name}" as your Google Drive BIOS folder. Missing system BIOS files will auto-load from here.`
      );
    }
    void onCacheUpdated();
  };

  const handleImportCoreZip = async (file: DriveFileItem, coreId: LibretroCoreId) => {
    try {
      setBiosNotice(`Downloading ${file.name} from Drive...`);
      const blob = await downloadDriveFile(accessToken, file.id, file.size);
      const buf = await blob.arrayBuffer();
      const record = await importCoreFromZip(coreId, buf);
      await onCacheUpdated();
      setBiosNotice(
        `Saved ${getCoreDescriptor(coreId).name} core from Google Drive (${formatBytes(record.size)}).`
      );
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') onAuthExpired();
      else setBiosNotice(err?.message || `Failed to import core archive ${file.name}.`);
    }
  };

  const handleSelectRom = async (file: DriveFileItem) => {
    setSelectedRom(file);
    const sys = detectSystemFromFileName(file.name, currentFolder.name);
    setSelectedSystem(sys);
    setSelectedCore(SYSTEMS[sys].defaultCore);
    setChosenSaveId('auto');
    setMatchingSaves([]);
    setLocalRomSaves([]);
    setLoadingSaves(true);

    try {
      const [saves, localSaves] = await Promise.all([
        findMatchingSavesInDrive(
          accessToken,
          file.name,
          file.parents?.[0] || currentFolder.id,
          pinnedSavesFolder?.id
        ),
        getSavesForRom(`drive:${file.id}`).catch(() => []),
      ]);
      setLocalRomSaves(localSaves);
      setMatchingSaves(saves);
      if (saves.length > 0) {
        setChosenSaveId(saves[0].id);
      } else {
        setChosenSaveId('none');
      }
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') onAuthExpired();
    } finally {
      setLoadingSaves(false);
    }
  };

  const downloadAndCacheRom = async (file: DriveFileItem): Promise<CachedRomRecord> => {
    const romKey = `drive:${file.id}`;
    const existing = await getCachedRom(romKey);
    if (existing && existing.modifiedTime === file.modifiedTime) {
      setDownloadProgress('Loaded ROM from local cache');
      return existing;
    }

    const trim = await enforceCacheBudget(cacheLimitMb, {
      protectRomId: romKey,
      extraBytes: file.size,
    });
    if (trim.evictedRoms > 0) {
      setDownloadProgress(
        `Freed ${formatBytes(trim.freedBytes)} from old ROM cache to stay within ${cacheLimitMb} MB budget...`
      );
    }

    const romBlob = await downloadDriveFile(
      accessToken,
      file.id,
      file.size,
      (loaded, total) => {
        const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
        setDownloadProgress(`Downloading ROM ${formatBytes(loaded)} / ${formatBytes(total)} (${pct}%)`);
      },
      XBOX_MAX_SINGLE_ROM_BYTES
    );

    const record: CachedRomRecord = {
      id: romKey,
      driveId: file.id,
      driveFolderId: file.parents?.[0] || currentFolder.id,
      name: file.name,
      title: cleanRomTitle(file.name),
      size: romBlob.size || file.size,
      systemId: selectedRom?.id === file.id ? selectedSystem : detectSystemFromFileName(file.name, currentFolder.name),
      coreId: selectedRom?.id === file.id ? selectedCore : SYSTEMS[detectSystemFromFileName(file.name, currentFolder.name)].defaultCore,
      modifiedTime: file.modifiedTime,
      cachedAt: Date.now(),
      blob: romBlob,
    };

    await putCachedRom(record);
    setCachedIds((prev) => new Set(prev).add(file.id));
    await onCacheUpdated();
    return record;
  };

  const handleCacheOnly = async (file: DriveFileItem) => {
    try {
      await downloadAndCacheRom(file);
      setDownloadProgress(`Cached ${file.name} locally.`);
      setTimeout(() => setDownloadProgress(null), 2500);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      setDownloadProgress(err?.message || 'Failed to download ROM.');
    }
  };

  const handleCacheBios = async (file: DriveFileItem) => {
    try {
      setDownloadProgress(`Downloading BIOS ${file.name}...`);
      const blob = await downloadDriveFile(accessToken, file.id, file.size);
      await putCachedBios({
        name: file.name,
        driveId: file.id,
        size: blob.size || file.size,
        cachedAt: Date.now(),
        blob,
      });
      await onCacheUpdated();
      setBiosNotice(`Cached BIOS "${file.name}" locally for RetroArch cores.`);
      setDownloadProgress(null);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') onAuthExpired();
      else setDownloadProgress(err?.message || 'Failed to download BIOS.');
    }
  };

  const handleLaunchFromDrive = async () => {
    if (!selectedRom) return;
    try {
      const romRecord = await downloadAndCacheRom(selectedRom);

      let initialSram: LaunchRequest['initialSram'];
      let initialState: LaunchRequest['initialState'];

      const saveItem = matchingSaves.find((s) => s.id === chosenSaveId);
      if (saveItem) {
        setDownloadProgress(`Downloading save ${saveItem.name}...`);
        const saveBlob = await downloadDriveFile(accessToken, saveItem.id, saveItem.size);

        if (isSramFileName(saveItem.name)) {
          initialSram = {
            name: saveItem.name,
            blob: saveBlob,
            driveFileId: saveItem.id,
          };
          await putCachedSave({
            id: `${romRecord.id}:sram:0`,
            romId: romRecord.id,
            romTitle: romRecord.title,
            name: saveItem.name,
            kind: 'sram',
            slot: 0,
            size: saveBlob.size,
            updatedAt: Date.parse(saveItem.modifiedTime) || Date.now(),
            syncedAt: Date.now(),
            remoteModifiedAt: Date.parse(saveItem.modifiedTime) || undefined,
            syncStatus: 'synced',
            driveFileId: saveItem.id,
            driveFolderId: saveItem.parents?.[0] || romRecord.driveFolderId,
            blob: saveBlob,
          });
        } else if (isStateFileName(saveItem.name)) {
          initialState = {
            name: saveItem.name,
            blob: saveBlob,
            driveFileId: saveItem.id,
          };
          await putCachedSave({
            id: `${romRecord.id}:state:1`,
            romId: romRecord.id,
            romTitle: romRecord.title,
            name: saveItem.name,
            kind: 'state',
            slot: 1,
            size: saveBlob.size,
            updatedAt: Date.parse(saveItem.modifiedTime) || Date.now(),
            syncedAt: Date.now(),
            remoteModifiedAt: Date.parse(saveItem.modifiedTime) || undefined,
            syncStatus: 'synced',
            driveFileId: saveItem.id,
            driveFolderId: saveItem.parents?.[0] || romRecord.driveFolderId,
            blob: saveBlob,
          });
        }
        await onCacheUpdated();
      }

      setDownloadProgress(null);
      onLaunchRequest({
        romId: romRecord.id,
        romName: romRecord.name,
        title: romRecord.title,
        systemId: selectedSystem,
        coreId: selectedCore,
        romBlob: romRecord.blob,
        driveId: romRecord.driveId,
        driveFolderId: romRecord.driveFolderId,
        initialSram,
        initialState,
      });
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      setDownloadProgress(err?.message || 'Launch preparation failed.');
    }
  };

  const visibleFiles = showAllFiles
    ? files
    : files.filter((f) => {
        if (f.isFolder) return true;
        if (searchScope === 'all-saves') return isSaveFileName(f.name);
        if (searchScope === 'all-roms') return isRomFileName(f.name);
        if (searchScope === 'bios') return isBiosFileName(f.name);
        return (
          isRomFileName(f.name) ||
          isSaveFileName(f.name) ||
          isBiosFileName(f.name) ||
          Boolean(parseCoreIdFromZipName(f.name)) ||
          f.name.toLowerCase().endsWith('.bin')
        );
      });
  const missingReadScope = hasDriveReadScope() === false;
  const hiddenCount = Math.max(0, files.length - visibleFiles.length);

  const systemList = Object.values(SYSTEMS);
  const coreChoices = [
    SYSTEMS[selectedSystem].defaultCore,
    ...SYSTEMS[selectedSystem].alternateCores,
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-12 items-start">
      {/* Left: Drive Folder & File Browser */}
      <section className="lg:col-span-7 space-y-4">
        <div className="rounded-xl border border-white/10 bg-[#171C24] p-4 space-y-4">
          {/* Breadcrumbs + Pin + Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-sm min-w-0">
              {breadcrumbs.length > 1 && searchScope === 'folder' && (
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setBreadcrumbs((prev) => prev.slice(0, -1))}
                  className="mr-1 rounded-md border border-white/15 bg-[#1D232E] p-1.5 text-slate-200 hover:bg-[#252D3B]"
                  aria-label="Go up one folder"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              {breadcrumbs.map((bc, idx) => (
                <div key={bc.id} className="flex items-center gap-1.5">
                  {idx > 0 && <span className="text-slate-600">/</span>}
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => {
                      setSearchScope('folder');
                      setBreadcrumbs((prev) => prev.slice(0, idx + 1));
                    }}
                    className={`rounded px-1.5 py-0.5 text-sm font-medium transition-colors ${
                      idx === breadcrumbs.length - 1 && searchScope === 'folder'
                        ? 'text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {bc.name}
                  </button>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currentFolder.id !== 'root' && searchScope === 'folder' && (
                <>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleTogglePin}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                  >
                    {pinnedFolder?.id === currentFolder.id ? (
                      <>
                        <PinOff className="h-3.5 w-3.5 text-emerald-400" />
                        Unpin ROMs
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5" />
                        Pin ROMs
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleTogglePinSaves}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                  >
                    {pinnedSavesFolder?.id === currentFolder.id ? (
                      <>
                        <PinOff className="h-3.5 w-3.5 text-amber-400" />
                        Unpin Saves
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5" />
                        Pin Saves
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleTogglePinBios}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                  >
                    {pinnedBiosFolder?.id === currentFolder.id ? (
                      <>
                        <PinOff className="h-3.5 w-3.5 text-sky-400" />
                        Unpin BIOS
                      </>
                    ) : (
                      <>
                        <Pin className="h-3.5 w-3.5" />
                        Pin BIOS
                      </>
                    )}
                  </button>
                </>
              )}

              <button
                type="button"
                data-focusable="true"
                onClick={() => void loadFolder()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Search & Scope Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                data-focusable="true"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ROM, save, or BIOS filename..."
                className="w-full rounded-lg border border-white/15 bg-[#11151B] py-2 pl-9 pr-3 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#11151B] p-1 shrink-0 overflow-x-auto">
              {(
                [
                  { id: 'folder', label: 'Folder' },
                  { id: 'all-roms', label: 'ROMs' },
                  { id: 'all-saves', label: 'Saves' },
                  { id: 'bios', label: 'BIOS' },
                  { id: 'shared', label: 'Shared' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-focusable="true"
                  onClick={() => setSearchScope(tab.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    searchScope === tab.id
                      ? 'bg-[#107C10] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          {hiddenCount > 0 && !loading && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                {hiddenCount} other file{hiddenCount === 1 ? '' : 's'} hidden in this view
              </span>
              <button
                type="button"
                data-focusable="true"
                onClick={() => setShowAllFiles(true)}
                className="text-emerald-400 hover:underline font-medium"
              >
                Show all files
              </button>
            </div>
          )}
          {showAllFiles && !loading && (
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>Showing all Drive files (including non-ROM files)</span>
              <button
                type="button"
                data-focusable="true"
                onClick={() => setShowAllFiles(false)}
                className="text-emerald-400 hover:underline font-medium"
              >
                Filter to ROMs &amp; Saves
              </button>
            </div>
          )}
        </div>

        {biosNotice && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            {biosNotice}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        {/* File List */}
        <div className="rounded-xl border border-white/10 bg-[#171C24] divide-y divide-white/10 overflow-hidden">
          {loading ? (
            <div className="space-y-3 p-4">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-12 rounded-lg bg-white/[0.04]" />
              ))}
            </div>
          ) : visibleFiles.length === 0 ? (
            <div className="p-10 text-center space-y-4">
              <div>
                <p className="text-sm font-medium text-slate-200">
                  {missingReadScope
                    ? 'Google Drive read permission was not granted'
                    : hiddenCount > 0
                      ? `No recognized ROMs or saves here (${hiddenCount} other file${hiddenCount === 1 ? '' : 's'} hidden)`
                      : 'No folders, ROMs, or save files found here'}
                </p>
                <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  {missingReadScope
                    ? 'Only files created by XRetroDeck are visible right now. Re-authorize Google Drive and make sure the "See and download all your Google Drive files" checkbox is checked.'
                    : 'Supported formats include .nes, .sfc, .smc, .gb, .gbc, .gba, .nds, .vb, .min, .ngp, .ngc, .ws, .wsc, .lnx, .md, .32x, .sms, .gg, .sg, .pce, .sgx, .n64, .z64, .chd, .pbp, .cue, .iso, .a26, .a52, .a78, .col, .int, .vec, .mx1/.mx2, .p8, .zip, and .7z.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {missingReadScope && onReauthorizeDrive && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={onReauthorizeDrive}
                    className="rounded-lg bg-[#107C10] px-4 py-2 text-xs font-semibold text-white hover:bg-[#169C16]"
                  >
                    Grant Full Drive Access
                  </button>
                )}
                {hiddenCount > 0 && (
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => setShowAllFiles(true)}
                    className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                  >
                    Show All {hiddenCount} File{hiddenCount === 1 ? '' : 's'}
                  </button>
                )}
                {breadcrumbs.length > 1 && searchScope === 'folder' && (
                  <>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setBreadcrumbs([{ id: 'root', name: 'My Drive' }])}
                      className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                    >
                      Go to My Drive
                    </button>
                    {pinnedFolder?.id === currentFolder.id && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={handleTogglePin}
                        className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-[#252D3B]"
                      >
                        Unpin Folder
                      </button>
                    )}
                  </>
                )}
                {searchScope === 'folder' && !missingReadScope && (
                  <>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setSearchScope('shared')}
                      className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                    >
                      Browse Shared with Me
                    </button>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setSearchScope('all-roms')}
                      className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                    >
                      Search All ROMs
                    </button>
                    {onReauthorizeDrive && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={onReauthorizeDrive}
                        className="rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-[#252D3B]"
                      >
                        Re-check Drive Permissions
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          ) : (
            visibleFiles.map((file) => {
              const isRom = !file.isFolder && isRomFileName(file.name);
              const isSave = !file.isFolder && isSaveFileName(file.name);
              const isCached = cachedIds.has(file.id);
              const isSelected = selectedRom?.id === file.id;

              return (
                <div
                  key={file.id}
                  className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                    isSelected ? 'bg-emerald-500/10' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => {
                      if (file.isFolder) {
                        handleOpenFolder(file);
                      } else if (isRom) {
                        void handleSelectRom(file);
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                  >
                    {file.isFolder ? (
                      <Folder className="h-5 w-5 text-amber-400 shrink-0" />
                    ) : isSave ? (
                      <Save className="h-5 w-5 text-sky-400 shrink-0" />
                    ) : (
                      <FileCode2 className="h-5 w-5 text-emerald-400 shrink-0" />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-white">{file.name}</div>
                      <div className="mt-0.5 text-xs text-slate-400 font-mono-tabular truncate">
                        {file.isFolder
                          ? 'Folder'
                          : `${formatBytes(file.size)} · Modified ${formatRelativeTime(file.modifiedTime)}${
                              isCached ? ' · Cached locally' : ''
                            }`}
                      </div>
                    </div>
                  </button>

                  {isRom && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => void handleCacheOnly(file)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                      >
                        {isCached ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Cached
                          </>
                        ) : (
                          <>
                            <CloudDownload className="h-3.5 w-3.5" />
                            Cache
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => void handleSelectRom(file)}
                        className="rounded-lg bg-[#107C10] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#169C16]"
                      >
                        Prepare
                      </button>
                    </div>
                  )}

                  {(() => {
                    const matchedCore = !file.isFolder ? parseCoreIdFromZipName(file.name) : null;
                    if (matchedCore) {
                      return (
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => void handleImportCoreZip(file, matchedCore)}
                          className="rounded-lg bg-[#107C10] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#169C16] shrink-0"
                        >
                          Save Core
                        </button>
                      );
                    }
                    if (!file.isFolder && (isBiosFileName(file.name) || file.name.toLowerCase().endsWith('.bin'))) {
                      return (
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => void handleCacheBios(file)}
                          className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] shrink-0"
                        >
                          Cache BIOS
                        </button>
                      );
                    }
                    return null;
                  })()}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right: ROM & Save Launch Inspector */}
      <aside className="lg:col-span-5 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
        {!selectedRom ? (
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Select a ROM from Drive
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Choose any ROM in the browser on the left to inspect its console core, automatically
              locate matching .srm or .state save files in your Google Drive, and cache everything
              into Edge for fast playback.
            </p>
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs font-medium text-emerald-400">Ready to Launch</p>
              <h2 className="mt-1 font-display text-xl font-bold text-white break-words">
                {cleanRomTitle(selectedRom.name)}
              </h2>
              <p className="mt-1 text-xs text-slate-400 font-mono-tabular break-all">
                {selectedRom.name} · {formatBytes(selectedRom.size)}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">System</span>
                <select
                  data-focusable="true"
                  value={selectedSystem}
                  onChange={(e) => {
                    const nextSys = e.target.value as SystemId;
                    setSelectedSystem(nextSys);
                    setSelectedCore(SYSTEMS[nextSys].defaultCore);
                  }}
                  className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3 py-2 text-sm text-white"
                >
                  {systemList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">RetroArch Core</span>
                <select
                  data-focusable="true"
                  value={selectedCore}
                  onChange={(e) => setSelectedCore(e.target.value as LibretroCoreId)}
                  className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3 py-2 text-sm text-white"
                >
                  {coreChoices.map((cid) => (
                    <option key={cid} value={cid}>
                      {getCoreDescriptor(cid).name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {SYSTEMS[selectedSystem].biosHint && (
              <p className="text-xs text-slate-400">{SYSTEMS[selectedSystem].biosHint}</p>
            )}

            {selectedRom.size > XBOX_MAX_SINGLE_ROM_BYTES ? (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                This ROM ({formatBytes(selectedRom.size)}) exceeds the 256 MB safe single-file
                limit for Xbox One Edge.
              </p>
            ) : selectedRom.size > XBOX_ROM_WARNING_BYTES ? (
              <p className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                Large ROM ({formatBytes(selectedRom.size)}): Close other Edge tabs before launching
                to preserve Xbox One app RAM.
              </p>
            ) : null}

            {/* Matching Saves from Google Drive */}
            <div className="border-t border-white/10 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Google Drive Save File
                </span>
                {loadingSaves && (
                  <span className="text-xs text-slate-400">Scanning Drive...</span>
                )}
              </div>

              {!loadingSaves && matchingSaves.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {(() => {
                    const localSram = localRomSaves.find((s) => s.kind === 'sram');
                    return localSram
                      ? `No matching save in Drive. Local save last used ${formatRelativeTime(localSram.updatedAt)}.`
                      : 'No matching .srm, .sav, or .state file found in Drive. A fresh local save will be created when the game writes SRAM.';
                  })()}
                </p>
              ) : (
                <div className="space-y-1.5">
                  {matchingSaves.map((save) => {
                    const matchingLocal = localRomSaves.find(
                      (s) =>
                        (isSramFileName(save.name) && s.kind === 'sram') ||
                        s.name.toLowerCase() === save.name.toLowerCase()
                    );
                    const cloudMs = Date.parse(save.modifiedTime) || 0;
                    const cmp = matchingLocal
                      ? getSaveComparisonLabel(matchingLocal.updatedAt, cloudMs)
                      : 'cloud-only';
                    const cmpText =
                      cmp === 'cloud-newer'
                        ? 'Cloud newer'
                        : cmp === 'local-newer'
                          ? 'Local newer'
                          : cmp === 'same'
                            ? 'Same time'
                            : 'Cloud only';
                    const cmpClass =
                      cmp === 'cloud-newer'
                        ? 'text-sky-300'
                        : cmp === 'local-newer'
                          ? 'text-amber-300'
                          : 'text-emerald-400';
                    return (
                      <label
                        key={save.id}
                        className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-xs cursor-pointer ${
                          chosenSaveId === save.id
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                            : 'border-white/10 bg-[#11151B] text-slate-300'
                        }`}
                      >
                        <input
                          type="radio"
                          data-focusable="true"
                          name="drive-save-pick"
                          checked={chosenSaveId === save.id}
                          onChange={() => setChosenSaveId(save.id)}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{save.name}</span>
                            <span className={`shrink-0 font-mono-tabular ${cmpClass}`}>
                              {cmpText}
                            </span>
                          </div>
                          <div className="text-slate-400 font-mono-tabular">
                            Cloud {formatRelativeTime(save.modifiedTime)}
                            {matchingLocal
                              ? ` · Local ${formatRelativeTime(matchingLocal.updatedAt)}`
                              : ` · No local copy`}{' '}
                            · {formatBytes(save.size)}
                          </div>
                        </div>
                      </label>
                    );
                  })}

                  <label
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                      chosenSaveId === 'none'
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                        : 'border-white/10 bg-[#11151B] text-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      data-focusable="true"
                      name="drive-save-pick"
                      checked={chosenSaveId === 'none'}
                      onChange={() => setChosenSaveId('none')}
                    />
                    <span>
                      {(() => {
                        const localSram = localRomSaves.find((s) => s.kind === 'sram');
                        return localSram
                          ? `Keep local save (last used ${formatRelativeTime(localSram.updatedAt)})`
                          : 'Start without Drive save (use local cache if present)';
                      })()}
                    </span>
                  </label>
                </div>
              )}
            </div>

            {downloadProgress && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300 font-mono-tabular">
                {downloadProgress}
              </div>
            )}

            <button
              type="button"
              data-focusable="true"
              onClick={() => void handleLaunchFromDrive()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#107C10] px-5 py-3 text-sm font-semibold text-white hover:bg-[#169C16]"
            >
              <Play className="h-4 w-4 fill-current" />
              Cache & Launch in RetroArch
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
