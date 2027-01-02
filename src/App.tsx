import { useCallback, useEffect, useRef, useState } from 'react';
import { CloudOff, FolderOpen, RefreshCw, X } from 'lucide-react';
import {
  clearAccessToken,
  getLastSignedInEmail,
  googleSignIn,
  googleSignInRedirect,
  hasLocalDeckBeenUsed,
  initAuth,
  logout,
  markLocalDeckUsed,
  type AuthUser,
} from './lib/auth';
import {
  enforceCacheBudget,
  getAllCachedBiosSummaries,
  getAllCachedCoreSummaries,
  getAllCachedRomSummaries,
  getAllCachedSaveSummaries,
  getCachedRom,
  getCachedSave,
  getStorageStats,
  putCachedRom,
} from './lib/cacheDb';
import { XBOX_MAX_SINGLE_ROM_BYTES, formatBytes } from './lib/cores';
import { downloadDriveFile } from './lib/drive';
import {
  loadCloudLibrary,
  loadPreferences,
  savePreferences,
  upsertCloudLibraryEntry,
} from './lib/preferences';
import {
  pullProfileFromDrive,
  pushProfileToDrive,
  resolveSaveConflict,
  type SaveConflictResolution,
} from './lib/profileSync';
import { clearRaSession } from './lib/retroAchievements';
import { useGamepadNavigation, useGamepadStatus } from './hooks/useGamepadNavigation';
import type {
  AppTab,
  CachedBiosSummary,
  CachedCoreSummary,
  CachedRomRecord,
  CachedRomSummary,
  CachedSaveSummary,
  CloudLibraryEntry,
  ControllerPreferences,
  LaunchRequest,
  LibretroCoreId,
  RetroAchievementsSession,
  SettingsSubTab,
} from './types';
import { SignedOutLanding } from './components/SignedOutLanding';
import { TopBar } from './components/TopBar';
import { ControllerFooterHint } from './components/ControllerFooterHint';
import { LibraryView, type LibraryGameItem } from './components/LibraryView';
import { DriveBrowserView } from './components/DriveBrowserView';
import { SavesAndCacheView } from './components/SavesAndCacheView';
import { AchievementsView } from './components/AchievementsView';
import { SettingsView } from './components/SettingsView';
import { EmulatorPlayer } from './components/EmulatorPlayer';
import { SaveConflictModal } from './components/SaveConflictModal';

const TAB_ORDER: AppTab[] = ['library', 'drive', 'saves', 'achievements', 'settings'];

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [showLanding, setShowLanding] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('controller');
  const [prefs, setPrefs] = useState<ControllerPreferences>(() => loadPreferences());
  const [raSession, setRaSession] = useState<RetroAchievementsSession | null>(null);

  const [cachedRoms, setCachedRoms] = useState<CachedRomSummary[]>([]);
  const [cloudLibrary, setCloudLibrary] = useState<CloudLibraryEntry[]>(() => loadCloudLibrary());
  const [cachedSaves, setCachedSaves] = useState<CachedSaveSummary[]>([]);
  const [cachedCores, setCachedCores] = useState<CachedCoreSummary[]>([]);
  const [cachedBios, setCachedBios] = useState<CachedBiosSummary[]>([]);
  const [cacheStats, setCacheStats] = useState<{
    romCount: number;
    saveCount: number;
    coreCount: number;
    biosCount: number;
    cacheBytes: number;
    quotaBytes: number | null;
    usageBytes: number | null;
  }>({
    romCount: 0,
    saveCount: 0,
    coreCount: 0,
    biosCount: 0,
    cacheBytes: 0,
    quotaBytes: null,
    usageBytes: null,
  });

  const [activeLaunch, setActiveLaunch] = useState<LaunchRequest | null>(null);
  const [launchingRomId, setLaunchingRomId] = useState<string | null>(null);
  const [launchProgress, setLaunchProgress] = useState<string | null>(null);
  const [cloudSyncBanner, setCloudSyncBanner] = useState<string | null>(null);

  const [conflictToResolve, setConflictToResolve] = useState<CachedSaveSummary | null>(null);
  const [pendingLaunchAfterConflict, setPendingLaunchAfterConflict] = useState<{
    rom: LibraryGameItem;
    core?: LibretroCoreId;
  } | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const driveBackRef = useRef<(() => boolean) | null>(null);
  const configSyncTimerRef = useRef<number | null>(null);
  const initialPullTokenRef = useRef<string | null>(null);
  const initialPullRunningRef = useRef(false);

  const gamepad = useGamepadStatus(activeLaunch !== null);

  const refreshCache = useCallback(async () => {
    const [roms, saves, cores, bios, stats] = await Promise.all([
      getAllCachedRomSummaries(),
      getAllCachedSaveSummaries(),
      getAllCachedCoreSummaries(),
      getAllCachedBiosSummaries(),
      getStorageStats(),
    ]);
    setCachedRoms(roms);
    setCachedSaves(saves);
    setCachedCores(cores);
    setCachedBios(bios);
    setCacheStats(stats);
    setCloudLibrary(loadCloudLibrary());
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        if (!active) return;
        setUser(signedInUser);
        setToken(accessToken);
        setShowLanding(false);
        setIsCheckingAuth(false);
      },
      () => {
        void (async () => {
          let hasLocalData = hasLocalDeckBeenUsed() || loadCloudLibrary().length > 0;
          if (!hasLocalData) {
            try {
              const stats = await getStorageStats();
              hasLocalData = stats.romCount > 0 || stats.saveCount > 0 || stats.coreCount > 0;
            } catch {
              // ignore IndexedDB check errors
            }
          }
          if (!active) return;
          setUser(null);
          setToken(null);
          setShowLanding(!hasLocalData);
          setIsCheckingAuth(false);
        })();
      },
      (message) => {
        if (!active) return;
        setAuthNotice(message);
        setCloudSyncBanner(message);
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isCheckingAuth && !showLanding) {
      void refreshCache();
    }
  }, [isCheckingAuth, showLanding, refreshCache]);

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const preferRedirect = !isInIframe;

  const handleLoginPopup = async (options?: {
    forceAccountChooser?: boolean;
    forceConsent?: boolean;
  }) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn(options);
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        setShowLanding(false);
        setCloudSyncBanner(null);
      }
    } catch (err: any) {
      const code = err?.code || '';
      const msg =
        code === 'auth/popup-blocked'
          ? 'Pop-up was blocked by Edge. Use same-tab sign-in to stay in this window.'
          : code === 'auth/popup-closed-by-user'
            ? 'Sign-in window closed before finishing. Try again when ready.'
            : 'Sign-in was cancelled or failed. Try again when ready.';
      setAuthNotice(msg);
      if (!showLanding) setCloudSyncBanner(msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLoginRedirect = async (options?: {
    forceAccountChooser?: boolean;
    forceConsent?: boolean;
  }) => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await googleSignInRedirect(options);
    } catch (err: any) {
      setIsLoggingIn(false);
      const msg = err?.message || 'Could not start same-tab Google sign-in. Please try again.';
      setAuthNotice(msg);
      if (!showLanding) setCloudSyncBanner(msg);
    }
  };

  const handleReconnectDrive = useCallback(
    (forceAccountChooser = false, forceConsent = false) => {
      if (preferRedirect) {
        void handleLoginRedirect({ forceAccountChooser, forceConsent });
      } else {
        void handleLoginPopup({ forceAccountChooser, forceConsent });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preferRedirect, showLanding]
  );

  const handleContinueOffline = () => {
    markLocalDeckUsed();
    setShowLanding(false);
  };

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setCloudSyncBanner(
      'Google Drive session expired — playing in Local mode. Click Reconnect Drive when ready to sync.'
    );
  }, []);

  const handleSignOut = async () => {
    setActiveLaunch(null);
    initialPullTokenRef.current = null;
    setCloudSyncBanner(null);
    clearRaSession();
    setRaSession(null);
    await logout();
    setToken(null);
    setUser(null);
    setShowLanding(true);
  };

  useEffect(() => {
    return () => {
      if (configSyncTimerRef.current !== null) {
        window.clearTimeout(configSyncTimerRef.current);
      }
    };
  }, []);

  const scheduleProfilePush = useCallback(
    (overridePrefs?: ControllerPreferences) => {
      if (!token || initialPullRunningRef.current) return;
      if (configSyncTimerRef.current !== null) {
        window.clearTimeout(configSyncTimerRef.current);
      }
      configSyncTimerRef.current = window.setTimeout(() => {
        void (async () => {
          try {
            await pushProfileToDrive(token, {
              overridePrefs,
              syncPendingBatterySaves: (overridePrefs || prefs).autoSyncDrive,
            });
          } catch (err: any) {
            if (err?.name === 'DriveAuthError') {
              handleAuthExpired();
            }
          }
        })();
      }, 2000);
    },
    [handleAuthExpired, prefs, token]
  );

  // Automatic cross-device cloud profile pull on sign-in
  useEffect(() => {
    if (showLanding || !token) return;
    if (initialPullTokenRef.current === token) return;
    initialPullTokenRef.current = token;
    initialPullRunningRef.current = true;

    let cancelled = false;
    void (async () => {
      try {
        setCloudSyncBanner('Checking Google Drive for your synced profile...');
        const res = await pullProfileFromDrive(token, {
          forceApplyPrefs: false,
          installMissingCores: true,
          onProgress: (msg) => {
            if (!cancelled) setCloudSyncBanner(msg);
          },
          onIncrementalUpdate: () => {
            if (!cancelled) {
              setCloudLibrary(loadCloudLibrary());
              void refreshCache();
            }
          },
        });
        if (cancelled) return;
        if (res.found) {
          if (res.appliedPrefs) {
            setPrefs(res.nextPrefs);
          }
          await refreshCache();
          const summaryParts: string[] = [];
          if (res.appliedPrefs) summaryParts.push('settings');
          if (res.syncedLibraryCount > 0) {
            summaryParts.push(
              `${res.syncedLibraryCount} game${res.syncedLibraryCount === 1 ? '' : 's'}`
            );
          }
          if (res.syncedSavesCount > 0) {
            summaryParts.push(
              `${res.syncedSavesCount} battery save${res.syncedSavesCount === 1 ? '' : 's'}`
            );
          }
          if (res.installedCoresCount > 0) {
            summaryParts.push(
              `${res.installedCoresCount} core${res.installedCoresCount === 1 ? '' : 's'}`
            );
          }
          if (res.conflictCount > 0) {
            summaryParts.push(
              `${res.conflictCount} save conflict${res.conflictCount === 1 ? '' : 's'} need review`
            );
          }
          setCloudSyncBanner(
            summaryParts.length > 0
              ? `Cloud profile synced: ${summaryParts.join(' · ')}`
              : 'Cloud profile up to date'
          );
          if (res.conflictCount === 0) {
            window.setTimeout(() => {
              if (!cancelled) setCloudSyncBanner(null);
            }, 6000);
          }
        } else {
          setCloudSyncBanner(null);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err?.name === 'DriveAuthError') {
          setCloudSyncBanner(null);
          handleAuthExpired();
        } else {
          setCloudSyncBanner(null);
        }
      } finally {
        initialPullRunningRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [handleAuthExpired, refreshCache, showLanding, token]);

  const handlePrefsChange = (
    next: ControllerPreferences,
    options?: { skipDriveSync?: boolean }
  ) => {
    setPrefs(next);
    savePreferences(next);
    if (!options?.skipDriveSync) {
      scheduleProfilePush(next);
    }
  };

  const handleCacheMutated = useCallback(async () => {
    await refreshCache();
    scheduleProfilePush();
  }, [refreshCache, scheduleProfilePush]);

  const handleLaunchLibraryGame = useCallback(
    async (
      romSummary: LibraryGameItem,
      overrideCore?: LibretroCoreId,
      options?: { bypassConflictCheck?: boolean }
    ) => {
      const targetCore = overrideCore || romSummary.coreId;
      const latestSaves = await getAllCachedSaveSummaries();
      const sramSummary = latestSaves.find((s) => s.romId === romSummary.id && s.kind === 'sram');

      if (!options?.bypassConflictCheck && sramSummary?.syncStatus === 'conflict' && token) {
        setConflictError(null);
        setConflictToResolve(sramSummary);
        setPendingLaunchAfterConflict({ rom: romSummary, core: targetCore });
        return;
      }

      let fullRom = await getCachedRom(romSummary.id);

      // If synced from another device via Cloud Library, download & cache from Drive automatically
      if (!fullRom) {
        if (!romSummary.driveId) {
          await refreshCache();
          return;
        }
        if (!token) {
          setCloudSyncBanner(
            `${romSummary.title} is stored in Google Drive. Click Reconnect Drive to download and play it.`
          );
          return;
        }
        setLaunchingRomId(romSummary.id);
        setLaunchProgress(`Downloading ${romSummary.title} from Google Drive...`);
        try {
          await enforceCacheBudget(prefs.cacheLimitMb, {
            protectRomId: romSummary.id,
            extraBytes: romSummary.size,
          });
          const romBlob = await downloadDriveFile(
            token,
            romSummary.driveId,
            romSummary.size,
            (loaded, total) => {
              const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
              setLaunchProgress(
                `Downloading ${romSummary.title} (${formatBytes(loaded)} / ${formatBytes(total)} · ${pct}%)`
              );
            },
            XBOX_MAX_SINGLE_ROM_BYTES
          );
          const downloadedRecord: CachedRomRecord = {
            id: romSummary.id,
            driveId: romSummary.driveId,
            driveFolderId: romSummary.driveFolderId,
            name: romSummary.name,
            title: romSummary.title,
            size: romBlob.size || romSummary.size,
            systemId: romSummary.systemId,
            coreId: targetCore,
            modifiedTime: romSummary.modifiedTime,
            cachedAt: Date.now(),
            lastPlayedAt: Date.now(),
            favorite: romSummary.favorite,
            blob: romBlob,
          };
          await putCachedRom(downloadedRecord);
          fullRom = downloadedRecord;
          await refreshCache();
        } catch (err: any) {
          setLaunchingRomId(null);
          setLaunchProgress(null);
          if (err?.name === 'DriveAuthError') {
            handleAuthExpired();
          } else {
            setCloudSyncBanner(
              err?.message || `Failed to download ${romSummary.title} from Google Drive.`
            );
          }
          return;
        } finally {
          setLaunchingRomId(null);
          setLaunchProgress(null);
        }
      }

      if (fullRom.driveId) {
        const updatedCloud = upsertCloudLibraryEntry({
          id: fullRom.id,
          driveId: fullRom.driveId,
          driveFolderId: fullRom.driveFolderId,
          name: fullRom.name,
          title: fullRom.title,
          size: fullRom.size,
          systemId: fullRom.systemId,
          coreId: targetCore,
          modifiedTime: fullRom.modifiedTime,
          lastPlayedAt: Date.now(),
          favorite: fullRom.favorite,
        });
        setCloudLibrary(updatedCloud);
        scheduleProfilePush();
      }

      const fullSram = sramSummary ? await getCachedSave(sramSummary.id) : undefined;
      setActiveLaunch({
        romId: fullRom.id,
        romName: fullRom.name,
        title: fullRom.title,
        systemId: fullRom.systemId,
        coreId: targetCore,
        romBlob: fullRom.blob,
        driveId: fullRom.driveId,
        driveFolderId: fullRom.driveFolderId,
        initialSram: fullSram
          ? { name: fullSram.name, blob: fullSram.blob, driveFileId: fullSram.driveFileId }
          : undefined,
      });
    },
    [handleAuthExpired, prefs.cacheLimitMb, refreshCache, scheduleProfilePush, token]
  );

  const handleOpenConflictModal = useCallback((save: CachedSaveSummary) => {
    setConflictError(null);
    setPendingLaunchAfterConflict(null);
    setConflictToResolve(save);
  }, []);

  const handleResolveConflict = useCallback(
    async (resolution: SaveConflictResolution) => {
      if (!conflictToResolve) return;
      if (!token) {
        setConflictError('Reconnect Google Drive first so XRetroDeck can complete this sync.');
        return;
      }
      setResolvingConflict(true);
      setConflictError(null);
      try {
        await resolveSaveConflict(token, conflictToResolve.id, resolution);
        await refreshCache();
        scheduleProfilePush();
        const queuedLaunch = pendingLaunchAfterConflict;
        setConflictToResolve(null);
        setPendingLaunchAfterConflict(null);
        setCloudSyncBanner(
          resolution === 'keep-local'
            ? `Uploaded local battery save for ${conflictToResolve.romTitle} to Google Drive.`
            : resolution === 'backup-and-use-cloud'
              ? `Exported local backup and restored cloud save for ${conflictToResolve.romTitle}.`
              : `Restored Google Drive battery save for ${conflictToResolve.romTitle}.`
        );
        if (queuedLaunch) {
          void handleLaunchLibraryGame(queuedLaunch.rom, queuedLaunch.core, {
            bypassConflictCheck: true,
          });
        }
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          handleAuthExpired();
          setConflictError('Google Drive session expired. Reconnect Drive and try again.');
        } else {
          setConflictError(err?.message || 'Could not resolve save conflict.');
        }
      } finally {
        setResolvingConflict(false);
      }
    },
    [
      conflictToResolve,
      handleAuthExpired,
      handleLaunchLibraryGame,
      pendingLaunchAfterConflict,
      refreshCache,
      scheduleProfilePush,
      token,
    ]
  );

  // Desktop keyboard shortcuts (Alt+1..5 for tabs, Escape for back)
  useEffect(() => {
    if (showLanding || activeLaunch) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const digit = Number(e.key);
        if (digit >= 1 && digit <= TAB_ORDER.length) {
          e.preventDefault();
          setActiveTab(TAB_ORDER[digit - 1]);
          return;
        }
      }
      if (!isTyping && e.key === 'Escape') {
        if (activeTab === 'drive' && driveBackRef.current?.()) {
          e.preventDefault();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeLaunch, activeTab, showLanding]);

  // Controller navigation for signed-out screen & main launcher
  useGamepadNavigation({
    enabled: !activeLaunch && !conflictToResolve,
    onBack: () => {
      if (showLanding) return;
      if (activeTab === 'drive' && driveBackRef.current?.()) {
        return;
      }
      if (activeTab !== 'library') {
        setActiveTab('library');
      }
    },
    onPrevTab: () => {
      if (showLanding) return;
      const idx = TAB_ORDER.indexOf(activeTab);
      setActiveTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
    },
    onNextTab: () => {
      if (showLanding) return;
      const idx = TAB_ORDER.indexOf(activeTab);
      setActiveTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
    },
    onActionX: () => {
      if (showLanding) return;
      if (activeTab === 'library') {
        const firstLocal = cachedRoms[0];
        if (firstLocal) {
          void handleLaunchLibraryGame({ ...firstLocal, isCachedLocally: true });
        } else if (cloudLibrary[0]) {
          const c = cloudLibrary[0];
          void handleLaunchLibraryGame({
            ...c,
            cachedAt: c.lastPlayedAt || 0,
            isCachedLocally: false,
          });
        }
      }
    },
  });

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#0D1014] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="text-sm text-slate-400">Preparing XRetroDeck...</p>
        </div>
      </div>
    );
  }

  const lastEmail = getLastSignedInEmail();

  if (showLanding) {
    return (
      <SignedOutLanding
        onSignInPopup={() => void handleLoginPopup()}
        onSignInRedirect={() => void handleLoginRedirect()}
        onContinueOffline={handleContinueOffline}
        lastEmail={lastEmail}
        preferRedirect={preferRedirect}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  if (activeLaunch) {
    return (
      <EmulatorPlayer
        request={activeLaunch}
        accessToken={token}
        prefs={prefs}
        raSession={raSession}
        onPrefsChange={handlePrefsChange}
        onAuthExpired={handleAuthExpired}
        onExit={() => {
          setActiveLaunch(null);
          void handleCacheMutated();
        }}
      />
    );
  }

  const pendingBatterySaveCount = cachedSaves.filter(
    (s) => s.kind === 'sram' && s.syncStatus !== 'synced'
  ).length;
  const conflictCount = cachedSaves.filter((s) => s.syncStatus === 'conflict').length;

  const statusParts: string[] = [];
  if (token && user?.email) {
    statusParts.push(`Google Drive: ${user.email}`);
  } else if (token) {
    statusParts.push('Google Drive connected');
  } else {
    statusParts.push(lastEmail ? `Local Mode · Last account: ${lastEmail}` : 'Local Mode (Offline)');
  }
  if (token && prefs.autoSyncDrive) statusParts.push('Auto-sync on');
  if (prefs.lowMemoryMode) statusParts.push(`Low-Memory (${prefs.cacheLimitMb} MB cap)`);
  if (conflictCount > 0) {
    statusParts.push(`${conflictCount} save conflict${conflictCount === 1 ? '' : 's'}`);
  }
  if (prefs.raEnabled && raSession) {
    statusParts.push(
      `RetroAchievements: ${raSession.username}${prefs.raHardcore ? ' (Hardcore)' : ' (Softcore)'}`
    );
  }

  return (
    <div className="min-h-screen bg-[#0D1014] text-slate-100 flex flex-col">
      <TopBar
        activeTab={activeTab}
        isDriveConnected={Boolean(token)}
        isReconnecting={isLoggingIn}
        conflictCount={conflictCount}
        onSelectTab={setActiveTab}
        onReconnectDrive={() => handleReconnectDrive(false)}
        onSignOut={() => void handleSignOut()}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 lg:px-10 py-8">
        {statusParts.length > 0 && (
          <p className="mb-4 text-xs text-slate-500 font-mono-tabular">
            {statusParts.join(' · ')}
          </p>
        )}

        {cloudSyncBanner && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 font-mono-tabular">
            <span>{cloudSyncBanner}</span>
            <button
              type="button"
              data-focusable="true"
              onClick={() => setCloudSyncBanner(null)}
              aria-label="Dismiss notification"
              className="rounded p-1 text-emerald-300 hover:bg-emerald-500/20 hover:text-white shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {activeTab === 'library' && (
          <LibraryView
            roms={cachedRoms}
            cloudLibrary={cloudLibrary}
            saves={cachedSaves}
            cacheLimitMb={prefs.cacheLimitMb}
            isDriveConnected={Boolean(token)}
            launchingRomId={launchingRomId}
            launchProgress={launchProgress}
            onRefreshCache={refreshCache}
            onProfileChanged={() => {
              setCloudLibrary(loadCloudLibrary());
              scheduleProfilePush();
            }}
            onLaunchRom={(rom, core) => void handleLaunchLibraryGame(rom, core)}
            onResolveConflict={handleOpenConflictModal}
            onGoToDrive={() => setActiveTab('drive')}
            onReconnectDrive={() => handleReconnectDrive(false)}
          />
        )}

        {activeTab === 'drive' &&
          (token ? (
            <DriveBrowserView
              accessToken={token}
              cacheLimitMb={prefs.cacheLimitMb}
              onAuthExpired={handleAuthExpired}
              onReauthorizeDrive={() => handleReconnectDrive(true, true)}
              onCacheUpdated={handleCacheMutated}
              onLaunchRequest={(req) => {
                if (req.driveId) {
                  const updated = upsertCloudLibraryEntry({
                    id: req.romId,
                    driveId: req.driveId,
                    driveFolderId: req.driveFolderId,
                    name: req.romName,
                    title: req.title,
                    size: req.romBlob.size,
                    systemId: req.systemId,
                    coreId: req.coreId,
                    lastPlayedAt: Date.now(),
                  });
                  setCloudLibrary(updated);
                  scheduleProfilePush();
                }
                setActiveLaunch(req);
              }}
              registerGoBack={(fn) => {
                driveBackRef.current = fn;
              }}
            />
          ) : (
            <section className="mx-auto max-w-2xl rounded-xl border border-white/10 bg-[#171C24] p-8 text-center space-y-5">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-white/5 text-slate-300">
                <CloudOff className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold text-white">
                  Google Drive Not Connected
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  You are currently running in Local Mode. Reconnect Google Drive to browse your
                  cloud ROM folders, download cloud-only games, and sync battery saves across
                  devices.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  data-focusable="true"
                  disabled={isLoggingIn}
                  onClick={() => handleReconnectDrive(false)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#107C10] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#169C16] disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${isLoggingIn ? 'animate-spin' : ''}`} />
                  {isLoggingIn
                    ? 'Connecting...'
                    : lastEmail
                      ? `Reconnect as ${lastEmail}`
                      : 'Reconnect Google Drive'}
                </button>
                {lastEmail && (
                  <button
                    type="button"
                    data-focusable="true"
                    disabled={isLoggingIn}
                    onClick={() => handleReconnectDrive(true)}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50"
                  >
                    Switch Account
                  </button>
                )}
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setActiveTab('library')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#11151B] px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-white"
                >
                  <FolderOpen className="h-4 w-4" />
                  Back to Library
                </button>
              </div>
            </section>
          ))}

        {activeTab === 'saves' && (
          <SavesAndCacheView
            accessToken={token}
            prefs={prefs}
            onPrefsChange={handlePrefsChange}
            saves={cachedSaves}
            cores={cachedCores}
            biosList={cachedBios}
            stats={cacheStats}
            onRefreshCache={handleCacheMutated}
            onAuthExpired={handleAuthExpired}
            onReconnectDrive={() => handleReconnectDrive(false)}
            onResolveConflict={handleOpenConflictModal}
            onOpenCoreDownloader={() => {
              setSettingsSubTab('cores');
              setActiveTab('settings');
            }}
          />
        )}

        {activeTab === 'achievements' && (
          <AchievementsView
            prefs={prefs}
            onPrefsChange={handlePrefsChange}
            session={raSession}
            onSessionChange={setRaSession}
            cachedRoms={cachedRoms}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            subTab={settingsSubTab}
            onSelectSubTab={setSettingsSubTab}
            accessToken={token}
            gamepad={gamepad}
            prefs={prefs}
            installedCores={cachedCores}
            cacheBytes={cacheStats.cacheBytes}
            cachedRomCount={cachedRoms.length}
            pendingBatterySaveCount={pendingBatterySaveCount}
            conflictCount={conflictCount}
            onPrefsChange={handlePrefsChange}
            onRefreshCache={refreshCache}
            onCacheMutated={handleCacheMutated}
            onSyncLibraryState={() => setCloudLibrary(loadCloudLibrary())}
            onAuthExpired={handleAuthExpired}
            onReconnectDrive={() => handleReconnectDrive(false)}
          />
        )}
      </main>

      <ControllerFooterHint
        gamepad={gamepad}
        hintX={
          activeTab === 'library' && (cachedRoms.length > 0 || cloudLibrary.length > 0)
            ? 'Quick Launch'
            : undefined
        }
      />

      <SaveConflictModal
        save={conflictToResolve}
        busy={resolvingConflict}
        error={conflictError}
        onResolve={(res) => void handleResolveConflict(res)}
        onCancel={() => {
          setConflictToResolve(null);
          setPendingLaunchAfterConflict(null);
          setConflictError(null);
        }}
      />
    </div>
  );
}
