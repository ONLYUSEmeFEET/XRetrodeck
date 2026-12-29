import { useMemo, useRef, useState } from 'react';
import { Clock, FolderOpen, HardDrive, Play, Star, Trash2, Upload } from 'lucide-react';
import {
  SYSTEMS,
  XBOX_MAX_SINGLE_ROM_BYTES,
  XBOX_ROM_WARNING_BYTES,
  cleanRomTitle,
  detectSystemFromFileName,
  formatBytes,
  formatRelativeTime,
  getCoreDescriptor,
  isHeavyCore,
} from '../lib/cores';
import { deleteCachedRom, enforceCacheBudget, putCachedRom, toggleRomFavorite } from '../lib/cacheDb';
import type {
  CachedRomRecord,
  CachedRomSummary,
  CachedSaveSummary,
  LibretroCoreId,
  SystemId,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface LibraryViewProps {
  roms: CachedRomSummary[];
  saves: CachedSaveSummary[];
  cacheLimitMb: number;
  onRefreshCache: () => Promise<void>;
  onLaunchRom: (rom: CachedRomSummary, overrideCore?: LibretroCoreId) => void;
  onGoToDrive: () => void;
}

export function LibraryView({
  roms,
  saves,
  cacheLimitMb,
  onRefreshCache,
  onLaunchRom,
  onGoToDrive,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSystem, setSelectedSystem] = useState<SystemId | 'all'>('all');
  const [search, setSearch] = useState('');
  const [romToDelete, setRomToDelete] = useState<CachedRomSummary | null>(null);
  const [coreOverrides, setCoreOverrides] = useState<Record<string, LibretroCoreId>>({});
  const [sideloadNotice, setSideloadNotice] = useState<string | null>(null);

  const availableSystems = useMemo(() => {
    const set = new Set<SystemId>();
    roms.forEach((r) => set.add(r.systemId));
    return Array.from(set);
  }, [roms]);

  const filteredRoms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roms.filter((r) => {
      if (selectedSystem !== 'all' && r.systemId !== selectedSystem) return false;
      if (q && !r.title.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [roms, search, selectedSystem]);

  const recentlyPlayedRoms = useMemo(() => {
    return roms
      .filter((r) => Boolean(r.lastPlayedAt))
      .sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0))
      .slice(0, 6);
  }, [roms]);

  const heroRom = recentlyPlayedRoms[0] || roms[0] || null;

  const getSaveSummary = (romId: string) => {
    const romSaves = saves.filter((s) => s.romId === romId);
    const sram = romSaves.find((s) => s.kind === 'sram');
    const stateCount = romSaves.filter((s) => s.kind === 'state').length;
    const parts: string[] = [];
    if (sram) {
      const cloudMs = sram.remoteModifiedAt || sram.syncedAt;
      parts.push(
        `Local save ${formatRelativeTime(sram.updatedAt)} · Cloud ${
          cloudMs ? formatRelativeTime(cloudMs) : 'Never'
        }`
      );
    }
    if (stateCount > 0) {
      parts.push(`${stateCount} state${stateCount > 1 ? 's' : ''}`);
    }
    return parts.join(' · ') || 'No local saves yet';
  };

  const handleToggleFavorite = async (rom: CachedRomSummary) => {
    await toggleRomFavorite(rom.id);
    await onRefreshCache();
  };

  const handleLocalSideload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setSideloadNotice(null);
    if (file.size > XBOX_MAX_SINGLE_ROM_BYTES) {
      setSideloadNotice(
        `${file.name} (${formatBytes(file.size)}) exceeds the 256 MB safe cache limit for Xbox One Edge.`
      );
      return;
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
    await onRefreshCache();
  };

  const handleConfirmDelete = async () => {
    if (!romToDelete) return;
    await deleteCachedRom(romToDelete.id);
    setRomToDelete(null);
    await onRefreshCache();
  };

  return (
    <div className="space-y-8">
      {sideloadNotice && (
        <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {sideloadNotice}
        </div>
      )}

      {/* Hidden local file input for Xbox USB / local testing */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".nes,.sfc,.smc,.gba,.gb,.gbc,.md,.gen,.bin,.sms,.gg,.pce,.n64,.z64,.v64,.a26,.zip,.chd,.pbp"
        onChange={(e) => {
          void handleLocalSideload(e.target.files);
          e.target.value = '';
        }}
      />

      {roms.length === 0 ? (
        <section className="rounded-xl border border-white/10 bg-[#171C24] p-8 lg:p-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-emerald-400">Local Cache Ready</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-white text-balance">
              No ROMs cached in this browser yet
            </h1>
            <p className="mt-3 text-base text-slate-300 leading-relaxed">
              Open the Google Drive Browser to pick a ROM and matching battery save, or load a local
              file directly from your device. Every ROM and RetroArch core you launch is cached in
              IndexedDB for instant reload.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-focusable="true"
                onClick={onGoToDrive}
                className="inline-flex items-center gap-2 rounded-lg bg-[#107C10] px-5 py-3 text-sm font-semibold text-white hover:bg-[#169C16] whitespace-nowrap"
              >
                <FolderOpen className="h-4 w-4" />
                Browse Google Drive
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-5 py-3 text-sm font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
              >
                <Upload className="h-4 w-4" />
                Cache Local ROM File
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
                    {heroRom.lastPlayedAt ? 'Continue Playing' : 'Recently Cached'}
                  </p>
                  <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-white truncate">
                    {heroRom.title}
                  </h1>
                  <p className="mt-2 text-sm text-slate-400 font-mono-tabular">
                    {SYSTEMS[heroRom.systemId].label} ·{' '}
                    {getCoreDescriptor(coreOverrides[heroRom.id] || heroRom.coreId).name} ·{' '}
                    {formatBytes(heroRom.size)} · {getSaveSummary(heroRom.id)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => onLaunchRom(heroRom, coreOverrides[heroRom.id])}
                    className="inline-flex items-center gap-2.5 rounded-lg bg-[#107C10] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#169C16] whitespace-nowrap"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Launch in RetroArch
                  </button>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={onGoToDrive}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-3 text-sm font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
                  >
                    <FolderOpen className="h-4 w-4" />
                    Drive Browser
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
                  const activeCore = coreOverrides[rom.id] || rom.coreId;
                  return (
                    <div
                      key={`recent:${rom.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#171C24] px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">{rom.title}</div>
                        <div className="mt-0.5 text-xs text-slate-400 font-mono-tabular truncate">
                          {sys.shortLabel} · {getCoreDescriptor(activeCore).name} ·{' '}
                          {rom.lastPlayedAt ? formatRelativeTime(rom.lastPlayedAt) : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => onLaunchRom(rom, activeCore)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#169C16] shrink-0 whitespace-nowrap"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Resume
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filter Toolbar */}
          <section className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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
                  All Systems ({roms.length})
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

              <input
                type="search"
                data-focusable="true"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter cached ROMs..."
                className="w-full md:w-72 rounded-lg border border-white/15 bg-[#171C24] px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            {/* ROM Grid */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRoms.map((rom) => {
                const sys = SYSTEMS[rom.systemId];
                const coreChoices = [sys.defaultCore, ...sys.alternateCores];
                const activeCore = coreOverrides[rom.id] || rom.coreId;
                return (
                  <article
                    key={rom.id}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#171C24] p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs text-slate-400 font-mono-tabular">
                            {sys.shortLabel} · {formatBytes(rom.size)}
                            {rom.driveId ? ' · Drive' : ' · Local'}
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
                      <p className="mt-2 text-xs text-slate-400 font-mono-tabular">
                        {getSaveSummary(rom.id)}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                        {rom.lastPlayedAt
                          ? `Played ${formatRelativeTime(rom.lastPlayedAt)}`
                          : `Cached ${formatRelativeTime(rom.cachedAt)}`}
                        {(rom.size > XBOX_ROM_WARNING_BYTES || isHeavyCore(activeCore)) &&
                          ' · High RAM'}
                      </p>
                    </div>

                    <div className="mt-5 border-t border-white/10 pt-4 flex items-center justify-between gap-2">
                      {coreChoices.length > 1 ? (
                        <select
                          data-focusable="true"
                          value={activeCore}
                          aria-label={`Select core for ${rom.title}`}
                          onChange={(e) =>
                            setCoreOverrides((prev) => ({
                              ...prev,
                              [rom.id]: e.target.value as LibretroCoreId,
                            }))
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
                          {getCoreDescriptor(activeCore).name}
                        </span>
                      )}

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => setRomToDelete(rom)}
                          aria-label={`Remove ${rom.title} from local cache`}
                          className="rounded-lg border border-white/10 bg-[#1D232E] p-2 text-slate-400 hover:text-red-400 hover:bg-[#252D3B]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          data-focusable="true"
                          onClick={() => onLaunchRom(rom, activeCore)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-4 py-2 text-xs font-semibold text-white hover:bg-[#169C16] whitespace-nowrap"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          Play
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(romToDelete)}
        title={`Remove ${romToDelete?.title} from local cache?`}
        description="This removes the cached ROM file from this browser. Your Google Drive copy and any cached save files will remain intact."
        confirmLabel="Remove ROM Cache"
        danger
        onCancel={() => setRomToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
