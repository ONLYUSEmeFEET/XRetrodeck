import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CORES,
  fetchRemoteCoreCatalog,
  formatBytes,
  formatRelativeTime,
  getCoreCategory,
  getCoreDescriptor,
  parseCoreIdFromZipName,
  type CoreBuildInfo,
  type CoreCategory,
  type RemoteCoreEntry,
} from '../lib/cores';
import {
  deleteCachedCore,
  enforceCacheBudget,
  getOrDownloadCore,
  importCoreFromZip,
} from '../lib/cacheDb';
import { recordCoreSyncEvent } from '../lib/preferences';
import type {
  CachedCoreSummary,
  ControllerPreferences,
  CoreLoadingMode,
  LibretroCoreId,
} from '../types';

interface CoreDownloaderViewProps {
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences) => void;
  installedCores: CachedCoreSummary[];
  cacheBytes: number;
  onRefreshCache: () => Promise<void>;
}

type FilterScope = 'all' | 'curated' | 'installed' | CoreCategory;

const FILTER_TABS: { id: FilterScope; label: string }[] = [
  { id: 'all', label: 'All CDN' },
  { id: 'curated', label: 'Curated' },
  { id: 'installed', label: 'Installed' },
  { id: 'nintendo', label: 'Nintendo' },
  { id: 'sega', label: 'Sega' },
  { id: 'handheld', label: 'Handhelds' },
  { id: 'sony_3d', label: 'PS1 / 3D' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'other', label: 'Other' },
];

export function CoreDownloaderView({
  prefs,
  onPrefsChange,
  installedCores,
  cacheBytes,
  onRefreshCache,
}: CoreDownloaderViewProps) {
  const [catalog, setCatalog] = useState<RemoteCoreEntry[]>([]);
  const [catalogSource, setCatalogSource] = useState<'jsdelivr-cdn' | 'github-api' | 'curated' | null>(
    null
  );
  const [currentBuild, setCurrentBuild] = useState<CoreBuildInfo | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [filterScope, setFilterScope] = useState<FilterScope>('all');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');

  const [installingId, setInstallingId] = useState<LibretroCoreId | null>(null);
  const [installProgress, setInstallProgress] = useState<{
    loaded: number;
    total: number;
    stage: string;
  } | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const installedMap = useMemo(() => {
    const map = new Map<string, CachedCoreSummary>();
    for (const c of installedCores) map.set(c.coreId, c);
    return map;
  }, [installedCores]);

  const loadCatalog = async (force = false) => {
    setLoadingCatalog(true);
    try {
      const result = await fetchRemoteCoreCatalog(force);
      setCatalog(result.cores);
      setCatalogSource(result.source);
      setCurrentBuild(result.build);
    } catch (err: any) {
      setNotice(err?.message || 'Could not load remote core catalog.');
      setNoticeTone('error');
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
  }, []);

  const mergedEntries = useMemo(() => {
    const seen = new Set<string>();
    const list: RemoteCoreEntry[] = [];
    for (const entry of catalog) {
      seen.add(entry.id);
      list.push(entry);
    }
    for (const installed of installedCores) {
      if (seen.has(installed.coreId)) continue;
      const desc = getCoreDescriptor(installed.coreId);
      list.push({
        id: installed.coreId,
        name: desc.name,
        systemLabel: desc.systemLabel,
        category: getCoreCategory(installed.coreId, desc.systemLabel),
        isCurated: installed.coreId in CORES,
      });
    }
    return list;
  }, [catalog, installedCores]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedEntries.filter((entry) => {
      if (filterScope === 'installed' && !installedMap.has(entry.id)) return false;
      if (filterScope === 'curated' && !entry.isCurated) return false;
      if (
        filterScope !== 'all' &&
        filterScope !== 'installed' &&
        filterScope !== 'curated' &&
        entry.category !== filterScope
      ) {
        return false;
      }
      if (
        q &&
        !entry.name.toLowerCase().includes(q) &&
        !entry.id.toLowerCase().includes(q) &&
        !entry.systemLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [mergedEntries, filterScope, search, installedMap]);

  const handleSetCoreLoadingMode = (mode: CoreLoadingMode) => {
    onPrefsChange({ ...prefs, coreLoadingMode: mode });
    setNoticeTone('ok');
    setNotice(
      mode === 'cache'
        ? 'Save Locally enabled: downloaded cores stay installed in IndexedDB for instant offline launch.'
        : 'Dynamic mode enabled: uncached cores load into RAM on launch without using Edge storage. Installed cores are still reused.'
    );
  };

  const handleInstallCore = async (entry: RemoteCoreEntry, reinstall = false) => {
    setInstallingId(entry.id);
    setInstallProgress({ loaded: 0, total: entry.sizeBytes || 0, stage: 'Connecting to CDN...' });
    setNotice(null);
    try {
      const record = await getOrDownloadCore(
        entry.id,
        (msg) => {
          setInstallProgress((prev) => ({
            loaded: prev?.loaded || 0,
            total: prev?.total || entry.sizeBytes || 0,
            stage: msg,
          }));
        },
        {
          persist: true,
          forceRedownload: reinstall,
          onProgress: (loaded, total) => {
            setInstallProgress((prev) => ({
              loaded,
              total,
              stage: prev?.stage || 'Downloading from CDN...',
            }));
          },
        }
      );
      await enforceCacheBudget(prefs.cacheLimitMb, { protectCoreId: entry.id });
      recordCoreSyncEvent(entry.id, true);
      await onRefreshCache();
      setNoticeTone('ok');
      setNotice(
        `${reinstall ? 'Updated' : 'Installed'} ${entry.name} (${formatBytes(record.size)}) into IndexedDB.`
      );
    } catch (err: any) {
      setNoticeTone('error');
      setNotice(err?.message || `Failed to install ${entry.name}.`);
    } finally {
      setInstallingId(null);
      setInstallProgress(null);
    }
  };

  const handleRemoveCore = async (entry: RemoteCoreEntry) => {
    await deleteCachedCore(entry.id);
    recordCoreSyncEvent(entry.id, false);
    await onRefreshCache();
    setNoticeTone('ok');
    setNotice(`Removed ${entry.name} from local IndexedDB storage.`);
  };

  const handleImportZip = async (file: File | null) => {
    if (!file) return;
    const coreId = parseCoreIdFromZipName(file.name);
    if (!coreId) {
      setNoticeTone('error');
      setNotice(
        `Unrecognized archive "${file.name}". Rename to <core>_libretro.zip (for example snes9x_libretro.zip).`
      );
      return;
    }
    if (file.size > 64 * 1024 * 1024) {
      setNoticeTone('error');
      setNotice('Core archive exceeds the 64 MB safety limit for Xbox One Edge.');
      return;
    }
    setImportBusy(true);
    setNoticeTone('ok');
    setNotice(`Extracting ${getCoreDescriptor(coreId).name} from ${file.name}...`);
    try {
      const buffer = await file.arrayBuffer();
      const record = await importCoreFromZip(coreId, buffer);
      await enforceCacheBudget(prefs.cacheLimitMb, { protectCoreId: coreId });
      recordCoreSyncEvent(coreId, true);
      await onRefreshCache();
      setNotice(`Installed ${getCoreDescriptor(coreId).name} (${formatBytes(record.size)}) locally.`);
    } catch (err: any) {
      setNoticeTone('error');
      setNotice(err?.message || `Failed to import ${file.name}.`);
    } finally {
      setImportBusy(false);
    }
  };

  const totalInstalledBytes = installedCores.reduce((sum, c) => sum + c.size, 0);
  const outdatedCount =
    currentBuild && currentBuild.source !== 'fallback'
      ? installedCores.filter((c) => !c.buildRef || c.buildRef !== currentBuild.ref).length
      : 0;
  const buildDateLabel = currentBuild?.updatedAt
    ? new Date(currentBuild.updatedAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;
  const buildSummary = currentBuild
    ? `${currentBuild.label}${buildDateLabel ? ` (${buildDateLabel})` : ''}`
    : 'Resolving latest nightly...';
  const sourceLabel =
    catalogSource === 'jsdelivr-cdn'
      ? `jsDelivr CDN · ${buildSummary}`
      : catalogSource === 'github-api'
        ? `GitHub · ${buildSummary}`
        : `Curated offline list`;

  return (
    <div className="space-y-6">
      {/* Header & Storage Summary */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white">
              RetroArch Core Downloader
            </h1>
            <p className="mt-1 text-xs text-slate-400 font-mono-tabular">
              {mergedEntries.length} cores · {sourceLabel} · {installedCores.length} installed (
              {formatBytes(totalInstalledBytes)})
              {outdatedCount > 0 ? ` · ${outdatedCount} update${outdatedCount === 1 ? '' : 's'} available` : ''}{' '}
              · Cache {formatBytes(cacheBytes)} / {prefs.cacheLimitMb} MB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div
              role="group"
              aria-label="Core loading mode"
              className="inline-flex rounded-lg border border-white/15 bg-[#11151B] p-0.5"
            >
              <button
                type="button"
                data-focusable="true"
                onClick={() => handleSetCoreLoadingMode('cache')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  prefs.coreLoadingMode === 'cache'
                    ? 'bg-[#107C10] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Save Locally
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() => handleSetCoreLoadingMode('dynamic')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  prefs.coreLoadingMode === 'dynamic'
                    ? 'bg-[#107C10] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Dynamic (RAM Only)
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                void handleImportZip(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              data-focusable="true"
              disabled={importBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              {importBusy ? 'Importing...' : 'Import .zip'}
            </button>

            <button
              type="button"
              data-focusable="true"
              disabled={loadingCatalog}
              onClick={() => void loadCatalog(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCatalog ? 'animate-spin' : ''}`} />
              Check Nightly
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Always resolves the latest nightly RetroArch Emscripten build automatically. Installed
          cores stay cached in IndexedDB and update automatically when a newer nightly build is
          published (or fall back offline if unreachable).
        </p>
      </section>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            noticeTone === 'error'
              ? 'border-red-500/30 bg-red-500/10 text-red-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          {notice}
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-[#171C24] p-1">
          {FILTER_TABS.map((tab) => {
            const active = filterScope === tab.id;
            const count =
              tab.id === 'installed' ? ` (${installedCores.length})` : '';
            return (
              <button
                key={tab.id}
                type="button"
                data-focusable="true"
                onClick={() => setFilterScope(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active ? 'bg-[#107C10] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
                {count}
              </button>
            );
          })}
        </div>

        <div className="relative w-full xl:w-80">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            data-focusable="true"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search cores by name, ID, or system..."
            className="w-full rounded-lg border border-white/15 bg-[#171C24] pl-9 pr-3.5 py-2 text-sm text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Core Grid */}
      {loadingCatalog ? (
        <div className="rounded-xl border border-white/10 bg-[#171C24] p-10 text-center space-y-3">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="text-sm text-slate-300">
            Fetching available Libretro cores from jsDelivr CDN...
          </p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-white/10 bg-[#171C24] p-10 text-center">
          <p className="text-sm text-slate-300">No cores match your current filter.</p>
          <p className="mt-1 text-xs text-slate-500">
            Try switching to All CDN or clearing your search query.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredEntries.map((entry) => {
            const installed = installedMap.get(entry.id);
            const isOutdated = Boolean(
              installed &&
                currentBuild &&
                currentBuild.source !== 'fallback' &&
                (!installed.buildRef || installed.buildRef !== currentBuild.ref)
            );
            const isInstalling = installingId === entry.id;
            const pct =
              isInstalling && installProgress && installProgress.total > 0
                ? Math.min(100, Math.round((installProgress.loaded / installProgress.total) * 100))
                : 0;

            return (
              <article
                key={entry.id}
                className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#171C24] p-4"
              >
                <div className="min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-medium text-sm text-white truncate">{entry.name}</h2>
                      <p className="mt-0.5 text-xs text-slate-400 truncate">{entry.systemLabel}</p>
                    </div>
                    {installed ? (
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 mt-0.5 ${isOutdated ? 'text-amber-400' : 'text-emerald-400'}`}
                      />
                    ) : (
                      <Cpu className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    )}
                  </div>

                  <p className="mt-2.5 text-xs text-slate-500 font-mono-tabular truncate">
                    {entry.id}_libretro.zip
                    {entry.sizeBytes ? ` · ${formatBytes(entry.sizeBytes)} CDN` : ''}
                  </p>

                  {installed && (
                    <p
                      className={`mt-1 text-xs font-mono-tabular ${isOutdated ? 'text-amber-300' : 'text-emerald-400'}`}
                    >
                      {isOutdated
                        ? `Update available · ${installed.buildLabel || 'older build'}`
                        : `Installed · ${installed.buildLabel || formatBytes(installed.size)} · ${formatRelativeTime(installed.cachedAt)}`}
                    </p>
                  )}

                  {isInstalling && installProgress && (
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-300 font-mono-tabular">
                        <span className="truncate">{installProgress.stage}</span>
                        <span>{pct > 0 ? `${pct}%` : ''}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full bg-emerald-500 transition-all"
                          style={{ width: `${Math.max(8, pct)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center gap-2">
                  {installed ? (
                    <>
                      <button
                        type="button"
                        data-focusable="true"
                        disabled={Boolean(installingId)}
                        onClick={() => void handleInstallCore(entry, true)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:opacity-50 ${
                          isOutdated
                            ? 'bg-[#107C10] text-white font-semibold hover:bg-[#169C16]'
                            : 'border border-white/15 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                        }`}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {isInstalling ? 'Updating...' : isOutdated ? 'Update Nightly' : 'Reinstall'}
                      </button>
                      <button
                        type="button"
                        data-focusable="true"
                        disabled={Boolean(installingId)}
                        onClick={() => void handleRemoveCore(entry)}
                        aria-label={`Remove installed core ${entry.name}`}
                        className="rounded-lg border border-white/15 bg-[#1D232E] p-2 text-slate-400 hover:text-red-400 hover:bg-[#252D3B] disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-focusable="true"
                      disabled={Boolean(installingId)}
                      onClick={() => void handleInstallCore(entry, false)}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#107C10] px-3 py-2 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {isInstalling ? 'Installing...' : 'Install to Cache'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
