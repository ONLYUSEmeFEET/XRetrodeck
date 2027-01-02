import { useMemo, useRef, useState, type DragEvent } from 'react';
import {
  AlertTriangle,
  Clock,
  Cloud,
  FolderOpen,
  HardDrive,
  Play,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  BIOS_EXTENSIONS,
  ROM_EXTENSIONS,
  SAVE_EXTENSIONS,
  SYSTEMS,
  XBOX_MAX_SINGLE_ROM_BYTES,
  XBOX_ROM_WARNING_BYTES,
  cleanRomTitle,
  detectSystemFromFileName,
  formatBytes,
  formatRelativeTime,
  getBaseName,
  getCoreDescriptor,
  isBiosFileName,
  isHeavyCore,
  isRomFileName,
  isSramFileName,
} from '../lib/cores';
import {
  deleteCachedRom,
  enforceCacheBudget,
  putCachedBios,
  putCachedRom,
  putCachedSave,
  toggleRomFavorite,
  updateCachedRomCore,
} from '../lib/cacheDb';
import { computeBlobSha256 } from '../lib/hash';
import {
  removeCloudLibraryEntry,
  toggleCloudLibraryFavorite,
  updateCloudLibraryCore,
} from '../lib/preferences';
import type {
  CachedRomRecord,
  CachedRomSummary,
  CachedSaveSummary,
  CloudLibraryEntry,
  LibretroCoreId,
  SystemId,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export interface LibraryGameItem extends CachedRomSummary {
  isCachedLocally: boolean;
}

type LibrarySortMode = 'recent' | 'title' | 'system';

interface LibraryViewProps {
  roms: CachedRomSummary[];
  cloudLibrary: CloudLibraryEntry[];
  saves: CachedSaveSummary[];
  cacheLimitMb: number;
  isDriveConnected: boolean;
  launchingRomId?: string | null;
  launchProgress?: string | null;
  onRefreshCache: () => Promise<void>;
  onProfileChanged: () => void;
  onLaunchRom: (rom: LibraryGameItem, overrideCore?: LibretroCoreId) => void;
  onResolveConflict: (save: CachedSaveSummary) => void;
  onGoToDrive: () => void;
  onReconnectDrive: () => void;
}

export function LibraryView({
  roms,
  cloudLibrary,
  saves,
  cacheLimitMb,
  isDriveConnected,
  launchingRomId,
  launchProgress,
  onRefreshCache,
  onProfileChanged,
  onLaunchRom,
  onResolveConflict,
  onGoToDrive,
  onReconnectDrive,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSystem, setSelectedSystem] = useState<SystemId | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortMode, setSortMode] = useState<LibrarySortMode>('recent');
  const [search, setSearch] = useState('');
  const [romToDelete, setRomToDelete] = useState<LibraryGameItem | null>(null);
  const [sideloadNotice, setSideloadNotice] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const dragDepthRef = useRef(0);

  // Merge locally cached ROMs with active (non-deleted) cross-device Cloud Library entries
  const mergedRoms = useMemo<LibraryGameItem[]>(() => {
    const map = new Map<string, LibraryGameItem>();

    for (const r of roms) {
      map.set(r.id, { ...r, isCachedLocally: true });
    }

    for (const cloud of cloudLibrary) {
      if (cloud.deletedAt) continue;
      const existing = map.get(cloud.id);
      if (existing) {
        map.set(cloud.id, {
          ...existing,
          coreId: existing.coreId || cloud.coreId,
          lastPlayedAt: Math.max(existing.lastPlayedAt || 0, cloud.lastPlayedAt || 0) || undefined,
          favorite: cloud.favorite !== undefined ? Boolean(cloud.favorite) : existing.favorite,
        });
      } else {
        map.set(cloud.id, {
          id: cloud.id,
          driveId: cloud.driveId,
          driveFolderId: cloud.driveFolderId,
          name: cloud.name,
          title: cloud.title,
          size: cloud.size,
          systemId: cloud.systemId,
          coreId: cloud.coreId,
          modifiedTime: cloud.modifiedTime,
          cachedAt: cloud.lastPlayedAt || 0,
          lastPlayedAt: cloud.lastPlayedAt,
          favorite: cloud.favorite,
          isCachedLocally: false,
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => (b.lastPlayedAt || b.cachedAt) - (a.lastPlayedAt || a.cachedAt)
    );
  }, [roms, cloudLibrary]);

  const availableSystems = useMemo(() => {
    const set = new Set<SystemId>();
    mergedRoms.forEach((r) => set.add(r.systemId));
    return Array.from(set);
  }, [mergedRoms]);

  const favoritesCount = useMemo(
    () => mergedRoms.filter((r) => Boolean(r.favorite)).length,
    [mergedRoms]
  );

  const filteredRoms = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = mergedRoms.filter((r) => {
      if (favoritesOnly && !r.favorite) return false;
      if (selectedSystem !== 'all' && r.systemId !== selectedSystem) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (sortMode === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    if (sortMode === 'system') {
      return [...list].sort(
        (a, b) =>
          SYSTEMS[a.systemId].shortLabel.localeCompare(SYSTEMS[b.systemId].shortLabel) ||
          a.title.localeCompare(b.title)
      );
    }
    return [...list].sort(
      (a, b) => (b.lastPlayedAt || b.cachedAt) - (a.lastPlayedAt || a.cachedAt)
    );
  }, [favoritesOnly, mergedRoms, search, selectedSystem, sortMode]);

  const recentlyPlayedRoms = useMemo(() => {
    return mergedRoms
      .filter((r) => Boolean(r.lastPlayedAt))
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 6);
  }, [mergedRoms]);

  const heroRom = recentlyPlayedRoms[0] || mergedRoms[0] || null;

  const getConflictSave = (romId: string) =>
    saves.find((s) => s.romId === romId && s.kind === 'sram' && s.syncStatus === 'conflict');

  const getSaveSummary = (romId: string) => {
    const romSaves = saves.filter((s) => s.romId === romId);
    const sram = romSaves.find((s) => s.kind === 'sram');
    const stateCount = romSaves.filter((s) => s.kind === 'state').length;
    const parts: string[] = [];
    if (sram) {
      if (sram.syncStatus === 'conflict') {
        parts.push('Save conflict (Local vs Cloud)');
      } else {
        const cloudMs = sram.remoteModifiedAt || sram.syncedAt;
        parts.push(
          `Local save ${formatRelativeTime(sram.updatedAt)} · Cloud ${
            cloudMs ? formatRelativeTime(cloudMs) : 'Never'
          }`
        );
      }
    }
    if (stateCount > 0) {
      parts.push(`${stateCount} state${stateCount > 1 ? 's' : ''}`);
    }
    return parts.join(' · ') || 'No local saves yet';
  };

  const handleToggleFavorite = async (rom: LibraryGameItem) => {
    const nextFav = !rom.favorite;
    if (rom.isCachedLocally) {
      await toggleRomFavorite(rom.id);
    }
    if (rom.driveId) {
      toggleCloudLibraryFavorite(rom.id, nextFav);
    }
    await onRefreshCache();
    onProfileChanged();
  };

  const handleCoreChange = async (rom: LibraryGameItem, nextCore: LibretroCoreId) => {
    if (rom.isCachedLocally) {
      await updateCachedRomCore(rom.id, nextCore);
    }
    if (rom.driveId) {
      updateCloudLibraryCore(rom.id, nextCore);
    }
    await onRefreshCache();
    onProfileChanged();
  };

  const handleImportFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setSideloadNotice(null);

    let romAdded = 0;
    let saveAdded = 0;
    let biosAdded = 0;
    let skipped = 0;

    // Import ROMs first so dropped .srm/.sav files can match newly dropped ROMs too
    const romFiles = files.filter((f) => isRomFileName(f.name));
    const saveFiles = files.filter((f) => !isRomFileName(f.name) && isSramFileName(f.name));
    const biosFiles = files.filter(
      (f) => !isRomFileName(f.name) && !isSramFileName(f.name) && isBiosFileName(f.name)
    );
    skipped = files.length - romFiles.length - saveFiles.length - biosFiles.length;

    const newlyAddedRoms: CachedRomRecord[] = [];
    for (const file of romFiles) {
      if (file.size > XBOX_MAX_SINGLE_ROM_BYTES) {
        setSideloadNotice(
          `${file.name} (${formatBytes(file.size)}) exceeds the 256 MB safe cache limit for Xbox One Edge.`
        );
        continue;
      }
      const systemId = detectSystemFromFileName(file.name);
      const coreId = SYSTEMS[systemId].defaultCore;
      await enforceCacheBudget(cacheLimitMb, { extraBytes: file.size });
      const record: CachedRomRecord = {
        id: `local:${file.name}:${file.size}`,
        name: file.name,
        title: cleanRomTitle(file.name),
        size: file.size,
        systemId,
        coreId,
        cachedAt: Date.now(),
        blob: file,
      };
      await putCachedRom(record);
      newlyAddedRoms.push(record);
      romAdded += 1;
    }

    const candidateRoms = [...newlyAddedRoms, ...mergedRoms];
    for (const file of saveFiles) {
      if (file.size > 4 * 1024 * 1024) {
        skipped += 1;
        continue;
      }
      const base = getBaseName(file.name).toLowerCase();
      const matchedRom = candidateRoms.find((r) => getBaseName(r.name).toLowerCase() === base);
      const targetRomId = matchedRom?.id || `local-save:${base}`;
      const targetRomTitle = matchedRom?.title || cleanRomTitle(file.name);
      const hash = await computeBlobSha256(file);
      await putCachedSave({
        id: `${targetRomId}:sram:0`,
        romId: targetRomId,
        romTitle: targetRomTitle,
        name: file.name,
        kind: 'sram',
        slot: 0,
        size: file.size,
        updatedAt: Date.now(),
        syncStatus: 'local-only',
        contentHash: hash,
        blob: file,
      });
      saveAdded += 1;
    }

    for (const file of biosFiles) {
      if (file.size > 32 * 1024 * 1024) {
        skipped += 1;
        continue;
      }
      await putCachedBios({
        name: file.name,
        size: file.size,
        cachedAt: Date.now(),
        blob: file,
      });
      biosAdded += 1;
    }

    await onRefreshCache();
    const parts: string[] = [];
    if (romAdded > 0) parts.push(`${romAdded} ROM${romAdded === 1 ? '' : 's'}`);
    if (saveAdded > 0) parts.push(`${saveAdded} battery save${saveAdded === 1 ? '' : 's'}`);
    if (biosAdded > 0) parts.push(`${biosAdded} BIOS file${biosAdded === 1 ? '' : 's'}`);
    if (parts.length > 0) {
      setSideloadNotice(
        `Added ${parts.join(', ')} to local cache.${
          skipped > 0 ? ` (${skipped} unsupported file${skipped === 1 ? '' : 's'} skipped)` : ''
        }`
      );
    } else if (skipped > 0) {
      setSideloadNotice(
        'Dropped files were not recognized as supported ROM, .srm/.sav save, or BIOS files.'
      );
    }
  };

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    if (e.dataTransfer?.types?.includes('Files')) {
      setIsDraggingOver(true);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingOver(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void handleImportFiles(e.dataTransfer.files);
    }
  };

  const handleConfirmDelete = async () => {
    if (!romToDelete) return;
    if (romToDelete.isCachedLocally) {
      await deleteCachedRom(romToDelete.id);
    }
    if (romToDelete.driveId && !romToDelete.isCachedLocally) {
      removeCloudLibraryEntry(romToDelete.id);
      onProfileChanged();
    }
    setRomToDelete(null);
    await onRefreshCache();
  };

  const handleLaunchClick = (rom: LibraryGameItem) => {
    const conflict = getConflictSave(rom.id);
    if (conflict && isDriveConnected) {
      onResolveConflict(conflict);
      return;
    }
    if (!rom.isCachedLocally && !isDriveConnected) {
      onReconnectDrive();
      return;
    }
    onLaunchRom(rom, rom.coreId);
  };

  const isBusyLaunching = Boolean(launchingRomId);

  return (
    <div
      className="relative space-y-8"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Desktop Drag-and-Drop Overlay */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#0D1014]/90 p-6">
          <div className="w-full max-w-lg rounded-2xl border-2 border-dashed border-emerald-400 bg-[#171C24] p-10 text-center space-y-2">
            <Upload className="mx-auto h-10 w-10 text-emerald-400" />
            <h2 className="font-display text-xl font-bold text-white">
              Drop ROMs, Battery Saves, or BIOS Files
            </h2>
            <p className="text-sm text-slate-300">
              Release to cache into XRetroDeck locally (.nes, .sfc, .gba, .md, .n64, .chd, .zip,
              .srm, .sav, BIOS).
            </p>
          </div>
        </div>
      )}

      {sideloadNotice && (
        <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {sideloadNotice}
        </div>
      )}

      {launchProgress && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 font-mono-tabular">
          {launchProgress}
        </div>
      )}

      {/* Hidden local file input for Xbox USB / desktop multi-file import */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        accept={[...ROM_EXTENSIONS, ...SAVE_EXTENSIONS, ...BIOS_EXTENSIONS].join(',')}
        onChange={(e) => {
          void handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {mergedRoms.length === 0 ? (
        <section className="rounded-xl border border-white/10 bg-[#171C24] p-8 lg:p-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-emerald-400">Local Cache Ready</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-white text-balance">
              No ROMs in your library yet
            </h1>
            <p className="mt-3 text-base text-slate-300 leading-relaxed">
              Open the Google Drive Browser to pick a ROM and matching battery save, or drag and
              drop ROM, save, or BIOS files straight onto this window. Games you play from Drive
              automatically sync across Xbox Edge and desktop.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-focusable="true"
                onClick={isDriveConnected ? onGoToDrive : onReconnectDrive}
                className="inline-flex items-center gap-2 rounded-lg bg-[#107C10] px-5 py-3 text-sm font-semibold text-white hover:bg-[#169C16] whitespace-nowrap"
              >
                <FolderOpen className="h-4 w-4" />
                {isDriveConnected ? 'Browse Google Drive' : 'Connect Google Drive'}
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-5 py-3 text-sm font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Add Local ROM / Save File
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Hero Quick Resume Card */}
          {heroRom && (
            <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 lg:p-8">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-emerald-400">
                    {heroRom.lastPlayedAt ? 'Continue Playing' : 'Recently Added'}
                    {!heroRom.isCachedLocally ? ' · Synced from Cloud Profile' : ''}
                  </p>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white truncate">
                    {heroRom.title}
                  </h1>
                  <p className="mt-2 text-sm text-slate-400 font-mono-tabular">
                    {SYSTEMS[heroRom.systemId].label} · {getCoreDescriptor(heroRom.coreId).name} ·{' '}
                    {formatBytes(heroRom.size)} · {getSaveSummary(heroRom.id)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    data-focusable="true"
                    disabled={isBusyLaunching}
                    onClick={() => handleLaunchClick(heroRom)}
                    className="inline-flex items-center gap-2.5 rounded-lg bg-[#107C10] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {launchingRomId === heroRom.id
                      ? 'Downloading...'
                      : getConflictSave(heroRom.id) && isDriveConnected
                        ? 'Resolve Save Conflict'
                        : heroRom.isCachedLocally
                          ? 'Launch in RetroArch'
                          : isDriveConnected
                            ? 'Download & Launch'
                            : 'Reconnect to Download'}
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={isDriveConnected ? onGoToDrive : onReconnectDrive}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-3 text-sm font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
                  >
                    <FolderOpen className="h-4 w-4" />
                    {isDriveConnected ? 'Drive Browser' : 'Reconnect Drive'}
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-3 text-sm font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
                  >
                    <Upload className="h-4 w-4" />
                    Add Local File
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Recently Played Shelf */}
          {recentlyPlayedRoms.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-lg font-semibold text-white">Recently Played</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {recentlyPlayedRoms.map((rom) => {
                  const sys = SYSTEMS[rom.systemId];
                  const conflict = getConflictSave(rom.id);
                  return (
                    <div
                      key={`recent:${rom.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#171C24] px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{rom.title}</div>
                        <div className="mt-0.5 text-xs text-slate-400 font-mono-tabular truncate">
                          {sys.shortLabel} · {getCoreDescriptor(rom.coreId).name} ·{' '}
                          {rom.lastPlayedAt ? formatRelativeTime(rom.lastPlayedAt) : ''}
                          {!rom.isCachedLocally ? ' · Cloud' : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-focusable="true"
                        disabled={isBusyLaunching}
                        onClick={() => handleLaunchClick(rom)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-50 shrink-0 whitespace-nowrap ${
                          conflict && isDriveConnected
                            ? 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            : 'bg-[#107C10] text-white hover:bg-[#169C16]'
                        }`}
                      >
                        {conflict && isDriveConnected ? (
                          <>
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Conflict
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5 fill-current" />
                            {launchingRomId === rom.id
                              ? 'Loading...'
                              : !rom.isCachedLocally && !isDriveConnected
                                ? 'Reconnect'
                                : 'Resume'}
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter, Favorites, Sort & Search Toolbar */}
          <section className="space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#171C24] p-1 border border-white/10">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setSelectedSystem('all')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedSystem === 'all'
                      ? 'bg-[#107C10] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All ({mergedRoms.length})
                </button>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setFavoritesOnly((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    favoritesOnly
                      ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-current' : ''}`} />
                  Favorites ({favoritesCount})
                </button>
                {availableSystems.map((sysId) => (
                  <button
                    key={sysId}
                    type="button"
                    data-focusable="true"
                    onClick={() => setSelectedSystem(sysId)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      selectedSystem === sysId
                        ? 'bg-[#107C10] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {SYSTEMS[sysId].shortLabel}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  data-focusable="true"
                  aria-label="Sort library"
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as LibrarySortMode)}
                  className="rounded-lg border border-white/15 bg-[#171C24] px-3 py-2 text-xs text-slate-200"
                >
                  <option value="recent">Sort: Recently Played</option>
                  <option value="title">Sort: A–Z</option>
                  <option value="system">Sort: System</option>
                </select>

                <input
                  type="search"
                  data-focusable="true"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter library..."
                  className="w-full sm:w-64 rounded-lg border border-white/15 bg-[#171C24] px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            {/* ROM Grid */}
            {filteredRoms.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#171C24] p-8 text-center">
                <p className="text-sm text-slate-300">No games match your current filter.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Clear the Favorites filter or search text to see your full library.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredRoms.map((rom) => {
                  const sys = SYSTEMS[rom.systemId];
                  const coreChoices = [sys.defaultCore, ...sys.alternateCores];
                  const conflict = getConflictSave(rom.id);
                  return (
                    <article
                      key={rom.id}
                      className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#171C24] p-5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-slate-400 font-mono-tabular flex items-center gap-1.5">
                              <span>
                                {sys.shortLabel} · {formatBytes(rom.size)}
                              </span>
                              {rom.isCachedLocally ? (
                                <span>{rom.driveId ? '· Cached' : '· Local'}</span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-sky-300">
                                  · <Cloud className="h-3 w-3" /> Cloud
                                </span>
                              )}
                            </p>
                            <h2 className="mt-1 font-display text-lg font-semibold text-white truncate">
                              {rom.title}
                            </h2>
                          </div>
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={() => void handleToggleFavorite(rom)}
                            aria-label={rom.favorite ? 'Remove favorite' : 'Favorite game'}
                            className={`rounded-md p-1.5 transition-colors ${
                              rom.favorite
                                ? 'text-amber-400 hover:bg-white/5'
                                : 'text-slate-500 hover:text-slate-300'
                            }`}
                          >
                            <Star className={`h-4 w-4 ${rom.favorite ? 'fill-current' : ''}`} />
                          </button>
                        </div>

                        <p className="mt-2 text-xs text-slate-400 truncate">{rom.name}</p>
                        <p
                          className={`mt-2 text-xs font-mono-tabular ${
                            conflict ? 'text-amber-300' : 'text-slate-400'
                          }`}
                        >
                          {getSaveSummary(rom.id)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                          {rom.lastPlayedAt
                            ? `Played ${formatRelativeTime(rom.lastPlayedAt)}`
                            : rom.isCachedLocally
                              ? `Cached ${formatRelativeTime(rom.cachedAt)}`
                              : 'Synced from Drive'}
                          {(rom.size > XBOX_ROM_WARNING_BYTES || isHeavyCore(rom.coreId)) &&
                            ' · High RAM'}
                        </p>
                      </div>

                      <div className="mt-5 border-t border-white/10 pt-4 flex items-center justify-between gap-2">
                        {coreChoices.length > 1 ? (
                          <select
                            data-focusable="true"
                            value={rom.coreId}
                            aria-label={`Select core for ${rom.title}`}
                            onChange={(e) =>
                              void handleCoreChange(rom, e.target.value as LibretroCoreId)
                            }
                            className="rounded-md border border-white/15 bg-[#1D232E] px-2.5 py-2 text-xs text-slate-200"
                          >
                            {coreChoices.map((cid) => (
                              <option key={cid} value={cid}>
                                {getCoreDescriptor(cid).name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400 font-mono-tabular">
                            <HardDrive className="h-3.5 w-3.5" />
                            {getCoreDescriptor(rom.coreId).name}
                          </span>
                        )}

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-focusable="true"
                            onClick={() => setRomToDelete(rom)}
                            aria-label={
                              rom.isCachedLocally
                                ? `Remove ${rom.title} from local cache`
                                : `Remove ${rom.title} from synced library`
                            }
                            className="rounded-lg border border-white/10 bg-[#1D232E] p-2 text-slate-400 hover:text-red-400 hover:bg-[#252D3B]"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            data-focusable="true"
                            disabled={isBusyLaunching}
                            onClick={() => handleLaunchClick(rom)}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap ${
                              conflict && isDriveConnected
                                ? 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                                : 'bg-[#107C10] text-white hover:bg-[#169C16]'
                            }`}
                          >
                            {conflict && isDriveConnected ? (
                              <>
                                <AlertTriangle className="h-3.5 w-3.5" />
                                Resolve
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 fill-current" />
                                {launchingRomId === rom.id
                                  ? 'Loading...'
                                  : rom.isCachedLocally
                                    ? 'Play'
                                    : isDriveConnected
                                      ? 'Download & Play'
                                      : 'Reconnect'}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            <p className="text-xs text-slate-500">
              Desktop tip: drag and drop ROM files, .srm/.sav battery saves, or BIOS files anywhere
              on this page to cache them locally.
            </p>
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(romToDelete)}
        title={
          romToDelete?.isCachedLocally
            ? `Remove ${romToDelete.title} from local cache?`
            : `Remove ${romToDelete?.title} from synced library?`
        }
        description={
          romToDelete?.isCachedLocally
            ? 'This removes the cached ROM file from this browser. Your Google Drive copy and save files remain intact.'
            : 'This removes the shortcut from your synced XRetroDeck library across devices. The ROM file in Google Drive is untouched.'
        }
        confirmLabel={romToDelete?.isCachedLocally ? 'Remove ROM Cache' : 'Remove Shortcut'}
        danger
        onCancel={() => setRomToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
