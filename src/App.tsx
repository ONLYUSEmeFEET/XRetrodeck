import { useCallback, useEffect, useRef, useState } from 'react';
import { googleSignIn, googleSignInRedirect, initAuth, logout, type AuthUser } from './lib/auth';
import {
  getAllCachedBiosSummaries,
  getAllCachedCoreSummaries,
  getAllCachedRomSummaries,
  getAllCachedSaveSummaries,
  getCachedRom,
  getCachedSave,
  getStorageStats,
} from './lib/cacheDb';
import { findConfigInDrive, uploadConfigToDrive } from './lib/drive';
import {
  exportAppConfig,
  loadConfigSyncMeta,
  loadPinnedSavesFolder,
  loadPreferences,
  saveConfigSyncMeta,
  savePreferences,
} from './lib/preferences';
import { clearRaSession } from './lib/retroAchievements';
import { useGamepadNavigation, useGamepadStatus } from './hooks/useGamepadNavigation';
import type {
  AppTab,
  CachedBiosSummary,
  CachedCoreSummary,
  CachedRomSummary,
  CachedSaveSummary,
  ControllerPreferences,
  LaunchRequest,
  LibretroCoreId,
  RetroAchievementsSession,
} from './types';
import { SignedOutLanding } from './components/SignedOutLanding';
import { TopBar } from './components/TopBar';
import { ControllerFooterHint } from './components/ControllerFooterHint';
import { LibraryView } from './components/LibraryView';
import { DriveBrowserView } from './components/DriveBrowserView';
import { SavesAndCacheView } from './components/SavesAndCacheView';
import { CoreDownloaderView } from './components/CoreDownloaderView';
import { AchievementsView } from './components/AchievementsView';
import { VideoAndShadersView } from './components/VideoAndShadersView';
import { ControllerView } from './components/ControllerView';
import { EmulatorPlayer } from './components/EmulatorPlayer';

const TAB_ORDER: AppTab[] = [
  'library',
  'drive',
  'saves',
  'cores',
  'video',
  'achievements',
  'controller',
];

export default function App() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('library');
  const [prefs, setPrefs] = useState<ControllerPreferences>(() => loadPreferences());
  const [raSession, setRaSession] = useState<RetroAchievementsSession | null>(null);

  const [cachedRoms, setCachedRoms] = useState<CachedRomSummary[]>([]);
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
  const driveBackRef = useRef<(() => boolean) | null>(null);
  const configSyncTimerRef = useRef<number | null>(null);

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
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      },
      (message) => {
        setAuthNotice(message);
      }
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!needsAuth) {
      void refreshCache();
    }
  }, [needsAuth, refreshCache]);

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const preferRedirect = !isInIframe;

  const handleLoginPopup = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setToken(result.accessToken);
        setUser(result.user);
        setNeedsAuth(false);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        setAuthNotice(
          'Pop-up was blocked by Edge. Use same-tab sign-in below to stay in this window.'
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthNotice(
          'Sign-in window closed before finishing. Use same-tab sign-in below to avoid tab suspension.'
        );
      } else {
        setAuthNotice('Sign-in was cancelled or failed. Try same-tab sign-in below.');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLoginRedirect = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      await googleSignInRedirect();
    } catch (err: any) {
      setIsLoggingIn(false);
      setAuthNotice(err?.message || 'Could not start same-tab Google sign-in. Please try again.');
    }
  };

  const handleAuthExpired = useCallback(() => {
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      'Your Google Drive session expired (Google sign-in tokens last about 1 hour or reset when a tab reloads). Your cached games and saves are safe on this device — sign in again to sync.'
    );
  }, []);

  const handleSignOut = async () => {
    setActiveLaunch(null);
    clearRaSession();
    setRaSession(null);
    await logout();
    setToken(null);
    setUser(null);
    setNeedsAuth(true);
  };

  useEffect(() => {
    return () => {
      if (configSyncTimerRef.current !== null) {
        window.clearTimeout(configSyncTimerRef.current);
      }
    };
  }, []);

  const handlePrefsChange = (
    next: ControllerPreferences,
    options?: { skipDriveSync?: boolean }
  ) => {
    setPrefs(next);
    savePreferences(next);
    if (next.autoSyncDrive && token && !options?.skipDriveSync) {
      if (configSyncTimerRef.current !== null) {
        window.clearTimeout(configSyncTimerRef.current);
      }
      configSyncTimerRef.current = window.setTimeout(() => {
        void (async () => {
          try {
            const snapshot = exportAppConfig(next);
            const meta = loadConfigSyncMeta();
            let existingId = meta.driveFileId;
            if (!existingId) {
              const found = await findConfigInDrive(token);
              existingId = found?.id;
            }
            const uploaded = await uploadConfigToDrive(
              token,
              JSON.stringify(snapshot, null, 2),
              existingId,
              loadPinnedSavesFolder()?.id
            );
            saveConfigSyncMeta({
              driveFileId: uploaded.id,
              lastSyncedAt: Date.now(),
              lastUpdatedAt: snapshot.updatedAt,
            });
          } catch (err: any) {
            if (err?.name === 'DriveAuthError') {
              handleAuthExpired();
            }
          }
        })();
      }, 1500);
    }
  };

  const handleLaunchCachedRom = useCallback(
    async (romSummary: CachedRomSummary, overrideCore?: LibretroCoreId) => {
      const fullRom = await getCachedRom(romSummary.id);
      if (!fullRom) {
        await refreshCache();
        return;
      }
      const sramSummary = cachedSaves.find((s) => s.romId === romSummary.id && s.kind === 'sram');
      const fullSram = sramSummary ? await getCachedSave(sramSummary.id) : undefined;
      setActiveLaunch({
        romId: fullRom.id,
        romName: fullRom.name,
        title: fullRom.title,
        systemId: fullRom.systemId,
        coreId: overrideCore || fullRom.coreId,
        romBlob: fullRom.blob,
        driveId: fullRom.driveId,
        driveFolderId: fullRom.driveFolderId,
        initialSram: fullSram
          ? { name: fullSram.name, blob: fullSram.blob, driveFileId: fullSram.driveFileId }
          : undefined,
      });
    },
    [cachedSaves, refreshCache]
  );

  // Controller navigation for signed-out screen & main launcher
  useGamepadNavigation({
    enabled: !activeLaunch,
    onBack: () => {
      if (needsAuth) return;
      if (activeTab === 'drive' && driveBackRef.current?.()) {
        return;
      }
      if (activeTab !== 'library') {
        setActiveTab('library');
      }
    },
    onPrevTab: () => {
      if (needsAuth) return;
      const idx = TAB_ORDER.indexOf(activeTab);
      setActiveTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]);
    },
    onNextTab: () => {
      if (needsAuth) return;
      const idx = TAB_ORDER.indexOf(activeTab);
      setActiveTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]);
    },
    onActionX: () => {
      if (needsAuth) return;
      if (activeTab === 'library' && cachedRoms[0]) {
        void handleLaunchCachedRom(cachedRoms[0]);
      }
    },
  });

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#0D1014] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="text-sm text-slate-400">Checking Google Drive session...</p>
        </div>
      </div>
    );
  }

  if (needsAuth || !token) {
    return (
      <SignedOutLanding
        onSignInPopup={() => void handleLoginPopup()}
        onSignInRedirect={() => void handleLoginRedirect()}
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
          void refreshCache();
        }}
      />
    );
  }

  const statusParts: string[] = [];
  if (user?.email) statusParts.push(`Google Drive: ${user.email}`);
  if (prefs.autoSyncDrive) statusParts.push('Auto-sync on');
  if (prefs.lowMemoryMode) statusParts.push(`Low-Memory (${prefs.cacheLimitMb} MB cap)`);
  if (prefs.raEnabled && raSession) {
    statusParts.push(
      `RetroAchievements: ${raSession.username}${prefs.raHardcore ? ' (Hardcore)' : ' (Softcore)'}`
    );
  }

  return (
    <div className="min-h-screen bg-[#0D1014] text-slate-100 flex flex-col">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onSignOut={() => void handleSignOut()}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-6 lg:px-10 py-8">
        {statusParts.length > 0 && (
          <p className="mb-5 text-xs text-slate-500 font-mono-tabular">
            {statusParts.join(' · ')}
          </p>
        )}

        {activeTab === 'library' && (
          <LibraryView
            roms={cachedRoms}
            saves={cachedSaves}
            cacheLimitMb={prefs.cacheLimitMb}
            onRefreshCache={refreshCache}
            onLaunchRom={(rom, core) => void handleLaunchCachedRom(rom, core)}
            onGoToDrive={() => setActiveTab('drive')}
          />
        )}

        {activeTab === 'drive' && (
          <DriveBrowserView
            accessToken={token}
            cacheLimitMb={prefs.cacheLimitMb}
            onAuthExpired={handleAuthExpired}
            onCacheUpdated={refreshCache}
            onLaunchRequest={(req) => setActiveLaunch(req)}
            registerGoBack={(fn) => {
              driveBackRef.current = fn;
            }}
          />
        )}

        {activeTab === 'saves' && (
          <SavesAndCacheView
            accessToken={token}
            prefs={prefs}
            onPrefsChange={handlePrefsChange}
            saves={cachedSaves}
            cores={cachedCores}
            biosList={cachedBios}
            stats={cacheStats}
            onRefreshCache={refreshCache}
            onAuthExpired={handleAuthExpired}
            onOpenCoreDownloader={() => setActiveTab('cores')}
          />
        )}

        {activeTab === 'cores' && (
          <CoreDownloaderView
            prefs={prefs}
            onPrefsChange={handlePrefsChange}
            installedCores={cachedCores}
            cacheBytes={cacheStats.cacheBytes}
            onRefreshCache={refreshCache}
          />
        )}

        {activeTab === 'video' && (
          <VideoAndShadersView prefs={prefs} onPrefsChange={handlePrefsChange} />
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

        {activeTab === 'controller' && (
          <ControllerView
            accessToken={token}
            gamepad={gamepad}
            prefs={prefs}
            onPrefsChange={handlePrefsChange}
            onAuthExpired={handleAuthExpired}
          />
        )}
      </main>

      <ControllerFooterHint
        gamepad={gamepad}
        hintX={activeTab === 'library' && cachedRoms.length > 0 ? 'Quick Launch' : undefined}
      />
    </div>
  );
}
