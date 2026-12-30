import { useCallback, useEffect, useRef, useState } from 'react';
import { Nostalgist } from 'nostalgist';
import {
  Cloud,
  CloudUpload,
  FastForward,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  KNOWN_BIOS_BY_SYSTEM,
  SYSTEMS,
  formatDateTime,
  formatRelativeTime,
  getBaseName,
  getCoreDescriptor,
  getSaveComparisonLabel,
  volumePercentToDb,
} from '../lib/cores';
import { getCanvasDisplayStyle, getShaderPresetMeta, SHADER_PRESETS } from '../lib/shaders';
import {
  enforceCacheBudget,
  getAllCachedBios,
  getOrDownloadCore,
  getSavesForRom,
  putCachedBios,
  putCachedSave,
  touchRomPlayed,
} from '../lib/cacheDb';
import {
  downloadDriveFile,
  findBiosFilesInDrive,
  findMatchingSavesInDrive,
  uploadSaveToDrive,
} from '../lib/drive';
import {
  formatRetroArchKeyLabel,
  keyboardEventToRetroArchKey,
  loadPinnedBiosFolder,
  loadPinnedSavesFolder,
  resolveSystemVideoSettings,
} from '../lib/preferences';
import {
  MAX_IN_MEMORY_HASH_BYTES,
  computeBlobSha256,
  computeRomRetroAchievementsHash,
} from '../lib/hash';
import {
  lookupRetroAchievementsGame,
  startRetroAchievementsSession,
} from '../lib/retroAchievements';
import { useGamepadNavigation, useInGameMenuChord } from '../hooks/useGamepadNavigation';
import type {
  CachedSaveRecord,
  ControllerPreferences,
  LaunchRequest,
  RetroAchievementsGameInfo,
  RetroAchievementsSession,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface EmulatorPlayerProps {
  request: LaunchRequest;
  accessToken: string | null;
  prefs: ControllerPreferences;
  raSession: RetroAchievementsSession | null;
  onPrefsChange: (next: ControllerPreferences) => void;
  onAuthExpired: () => void;
  onExit: () => void;
}

export function EmulatorPlayer({
  request,
  accessToken,
  prefs,
  raSession,
  onPrefsChange,
  onAuthExpired,
  onExit,
}: EmulatorPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const nostalgistRef = useRef<Nostalgist | null>(null);
  const exitingRef = useRef(false);
  const autoSyncInFlightRef = useRef(false);
  const bootPrefsRef = useRef(prefs);
  const bootRaSessionRef = useRef(raSession);
  const toggleMenuRef = useRef<(() => Promise<void>) | null>(null);

  const [bootStage, setBootStage] = useState<string>('Preparing RetroArch core...');
  const [bootError, setBootError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fastForward, setFastForward] = useState(false);
  const resolvedVideo = resolveSystemVideoSettings(prefs, request.systemId);
  const [aspectRatio, setAspectRatio] = useState<'4:3' | '16:9' | 'integer'>(
    resolvedVideo.aspectRatio
  );
  const [shaderPreset, setShaderPreset] = useState(resolvedVideo.shaderPreset);
  const [videoSmooth] = useState(resolvedVideo.videoSmooth);
  const [audioVolume, setAudioVolume] = useState(prefs.audioVolume);
  const [audioMuted, setAudioMuted] = useState(prefs.audioMuted);
  const [romSaves, setRomSaves] = useState<CachedSaveRecord[]>([]);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [driveSyncLabel, setDriveSyncLabel] = useState<string>(
    !accessToken
      ? 'Offline · Local cache'
      : prefs.autoSyncDrive
        ? 'Drive auto-sync active'
        : 'Manual Drive sync'
  );
  const [confirmUpload, setConfirmUpload] = useState<{
    save: CachedSaveRecord;
    isOverwrite: boolean;
  } | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  // RetroAchievements Hardcore session state (can step down to Softcore per run)
  const raActive = Boolean(prefs.raEnabled && raSession);
  const [hardcoreEnforced, setHardcoreEnforced] = useState<boolean>(
    Boolean(raActive && prefs.raHardcore)
  );
  const [raGame, setRaGame] = useState<RetroAchievementsGameInfo | null>(null);
  const [raStatusText, setRaStatusText] = useState<string>('');
  const [confirmStepDown, setConfirmStepDown] = useState(false);

  const refreshRomSaves = useCallback(async () => {
    const list = await getSavesForRom(request.romId);
    setRomSaves(list);
  }, [request.romId]);

  const syncSaveRecordToDrive = useCallback(
    async (record: CachedSaveRecord, isBackground: boolean): Promise<CachedSaveRecord | null> => {
      if (!accessToken) {
        setDriveSyncLabel('Offline · Save kept locally');
        if (!isBackground) {
          setStatusNotice('Google Drive is offline. Your save is stored locally — reconnect Drive from the Deck to sync.');
        }
        return null;
      }
      if (record.syncStatus === 'conflict' && isBackground) {
        setDriveSyncLabel('Save conflict · Resolve in Deck');
        return record;
      }
      if (isBackground && autoSyncInFlightRef.current) return record;
      if (isBackground) autoSyncInFlightRef.current = true;
      setDriveSyncLabel('Syncing save to Drive...');

      try {
        const preferredSavesFolderId = loadPinnedSavesFolder()?.id;
        const uploaded = await uploadSaveToDrive(accessToken, {
          fileName: record.name,
          blob: record.blob,
          existingFileId: record.driveFileId,
          folderId: preferredSavesFolderId || record.driveFolderId,
        });

        const createdCopy = Boolean(record.driveFileId && uploaded.id !== record.driveFileId);
        const updated: CachedSaveRecord = {
          ...record,
          driveFileId: uploaded.id,
          driveFolderId: uploaded.parents?.[0] || preferredSavesFolderId || record.driveFolderId,
          syncedAt: Date.now(),
          remoteModifiedAt: Date.parse(uploaded.modifiedTime) || Date.now(),
          syncStatus: 'synced',
          lastSyncedHash: record.contentHash,
        };
        await putCachedSave(updated);
        await refreshRomSaves();
        setDriveSyncLabel(
          createdCopy
            ? 'Saved app copy to Drive'
            : `Synced to Drive · ${formatRelativeTime(updated.syncedAt || Date.now())}`
        );
        if (!isBackground && createdCopy) {
          setStatusNotice(
            `Google Drive blocked overwriting the original file, so a synced copy of ${record.name} was saved to your XRetroDeck Saves folder.`
          );
        }
        return updated;
      } catch (err: any) {
        if (err?.name === 'DriveAuthError') {
          setDriveSyncLabel('Drive session expired · Save kept locally');
          if (!isBackground) {
            setStatusNotice(
              'Your Google Drive session expired (tokens last about 1 hour). Your save is kept safely in this browser — exit to Deck when ready to sign in again and sync.'
            );
          }
          return null;
        }
        setDriveSyncLabel('Drive sync paused · Save kept locally');
        if (!isBackground) {
          setStatusNotice(err?.message || 'Failed to upload save to Google Drive.');
        }
        return null;
      } finally {
        if (isBackground) autoSyncInFlightRef.current = false;
      }
    },
    [accessToken, refreshRomSaves]
  );

  const persistSramLocally = useCallback(
    async (
      quiet = false,
      allowAutoSync = false
    ): Promise<CachedSaveRecord | null> => {
      const inst = nostalgistRef.current;
      if (!inst || inst.getStatus() === 'terminated') return null;

      try {
        const sramBlob = await inst.saveSRAM();
        if (!sramBlob || sramBlob.size === 0) {
          if (!quiet) setStatusNotice('This game has not written any battery SRAM yet.');
          return null;
        }
        const contentHash = await computeBlobSha256(sramBlob);
        const ext = getCoreDescriptor(request.coreId).sramExtension || 'srm';
        const saveName = request.initialSram?.name || `${getBaseName(request.romName)}.${ext}`;
        const existingSaves = await getSavesForRom(request.romId);
        const prevSram = existingSaves.find((s) => s.kind === 'sram');

        // Skip redundant writes & uploads if SRAM bytes are unchanged
        if (prevSram && prevSram.contentHash === contentHash) {
          if (
            allowAutoSync &&
            prefs.autoSyncDrive &&
            prevSram.syncStatus !== 'synced'
          ) {
            await syncSaveRecordToDrive(prevSram, true);
          } else if (!quiet) {
            setStatusNotice('Battery save is already up to date.');
          }
          return prevSram;
        }

        const record: CachedSaveRecord = {
          id: `${request.romId}:sram:0`,
          romId: request.romId,
          romTitle: request.title,
          name: saveName,
          kind: 'sram',
          slot: 0,
          size: sramBlob.size,
          updatedAt: Date.now(),
          syncedAt: prevSram?.syncedAt,
          remoteModifiedAt: prevSram?.remoteModifiedAt,
          syncStatus: prevSram?.driveFileId ? 'local-ahead' : 'local-only',
          driveFileId: prevSram?.driveFileId || request.initialSram?.driveFileId,
          driveFolderId: prevSram?.driveFolderId || request.driveFolderId,
          contentHash,
          lastSyncedHash: prevSram?.lastSyncedHash,
          blob: sramBlob,
        };
        await putCachedSave(record);
        await refreshRomSaves();

        if (!quiet) setStatusNotice(`Battery save (${saveName}) cached locally.`);

        if (allowAutoSync && prefs.autoSyncDrive) {
          await syncSaveRecordToDrive(record, true);
        } else if (prevSram?.syncStatus === 'synced') {
          setDriveSyncLabel('Local changes pending sync');
        }
        return record;
      } catch (err: any) {
        if (!quiet) {
          setStatusNotice(err?.message || 'Unable to read SRAM from core.');
        }
        return null;
      }
    },
    [prefs.autoSyncDrive, refreshRomSaves, request, syncSaveRecordToDrive]
  );

  // Launch RetroArch core via Nostalgist
  useEffect(() => {
    let cancelled = false;
    exitingRef.current = false;

    async function boot() {
      if (!canvasRef.current) return;
      const bootPrefs = bootPrefsRef.current;
      const bootRaSession = bootRaSessionRef.current;
      try {
        setBootError(null);

        // Unlock Web Audio inside the launch gesture flow so Xbox Edge autoplay never mutes the core
        try {
          const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            if (ctx.state === 'suspended') await ctx.resume();
            void ctx.close();
          }
        } catch {
          // ignore if blocked or unavailable
        }

        // 1. Optional automatic pull of newer battery save from Google Drive
        const existingSaves = await getSavesForRom(request.romId);
        let localSram = existingSaves.find((s) => s.kind === 'sram');

        if (bootPrefs.autoSyncDrive && accessToken) {
          setBootStage('Checking Google Drive for newer save...');
          try {
            const driveCandidates = await findMatchingSavesInDrive(
              accessToken,
              request.romName,
              request.driveFolderId,
              loadPinnedSavesFolder()?.id
            );
            const driveSram = driveCandidates.find((f) =>
              /\.(srm|sav)$/i.test(f.name)
            );
            if (driveSram) {
              const remoteTime = Date.parse(driveSram.modifiedTime) || 0;
              const localTime = localSram?.updatedAt || 0;
              const localUnsynced =
                localSram &&
                (localSram.syncStatus === 'local-ahead' ||
                  localSram.syncStatus === 'local-only' ||
                  localSram.syncStatus === 'conflict');
              const lastKnownRemote = localSram?.remoteModifiedAt || localSram?.syncedAt || 0;
              const remoteDiverged =
                Boolean(localUnsynced) &&
                (localSram?.syncStatus === 'local-only' ||
                  localSram?.syncStatus === 'conflict' ||
                  remoteTime > lastKnownRemote + 2000);

              if (remoteDiverged && localSram) {
                localSram = {
                  ...localSram,
                  syncStatus: 'conflict',
                  remoteModifiedAt: remoteTime || localSram.remoteModifiedAt,
                  conflictRemoteSize: driveSram.size,
                  driveFileId: driveSram.id,
                };
                await putCachedSave(localSram);
                setDriveSyncLabel('Save conflict · Kept local copy');
                setStatusNotice(
                  'Both local and Google Drive have newer saves. Keeping local copy for now — resolve the conflict in Saves.'
                );
              } else {
                const remoteIsNewer = !localSram || (remoteTime > localTime + 2000 && !localUnsynced);
                if (remoteIsNewer) {
                  setBootStage(`Pulling ${driveSram.name} from Google Drive...`);
                  const remoteBlob = await downloadDriveFile(accessToken, driveSram.id, driveSram.size);
                  const remoteHash = await computeBlobSha256(remoteBlob);
                  localSram = {
                    id: `${request.romId}:sram:0`,
                    romId: request.romId,
                    romTitle: request.title,
                    name: driveSram.name,
                    kind: 'sram',
                    slot: 0,
                    size: remoteBlob.size,
                    updatedAt: remoteTime || Date.now(),
                    syncedAt: Date.now(),
                    remoteModifiedAt: remoteTime || Date.now(),
                    syncStatus: 'synced',
                    driveFileId: driveSram.id,
                    driveFolderId: driveSram.parents?.[0] || request.driveFolderId,
                    contentHash: remoteHash,
                    lastSyncedHash: remoteHash,
                    blob: remoteBlob,
                  };
                  await putCachedSave(localSram);
                } else if (localSram && remoteTime && localSram.remoteModifiedAt !== remoteTime) {
                  localSram = {
                    ...localSram,
                    remoteModifiedAt: remoteTime,
                    driveFileId: localSram.driveFileId || driveSram.id,
                  };
                  await putCachedSave(localSram);
                }
              }
            }
          } catch (err: any) {
            if (err?.name === 'DriveAuthError') {
              setDriveSyncLabel('Drive session expired · Using local cache');
            }
          }
        }

        if (cancelled) return;

        // 2. RetroAchievements hash verification & session start (when enabled and signed in)
        let activeHardcore = Boolean(bootPrefs.raEnabled && bootRaSession && bootPrefs.raHardcore);
        if (bootPrefs.raEnabled && bootRaSession) {
          if (request.romBlob.size > MAX_IN_MEMORY_HASH_BYTES) {
            if (!cancelled) {
              setRaStatusText('ROM > 48 MB · In-browser hash skipped to conserve Edge RAM');
            }
          } else {
            setBootStage('Verifying ROM hash with RetroAchievements...');
            try {
              const md5 = await computeRomRetroAchievementsHash(request.romBlob, request.systemId);
              const info = await lookupRetroAchievementsGame(md5, activeHardcore, bootRaSession);
              if (!cancelled) {
                setRaGame(info);
                if (info.found && info.gameId > 0) {
                  const sessionRes = await startRetroAchievementsSession(
                    info.gameId,
                    activeHardcore,
                    bootRaSession
                  );
                  if (sessionRes.success) {
                    setRaStatusText(
                      activeHardcore
                        ? `Hardcore active · ${info.unlockedCount || 0}/${info.totalCount || 0} unlocked`
                        : `Softcore active · ${info.unlockedCount || 0}/${info.totalCount || 0} unlocked`
                    );
                  } else {
                    setRaStatusText(sessionRes.error || 'Could not start achievement session');
                  }
                } else {
                  setRaStatusText('ROM hash not matched on RetroAchievements');
                }
              }
            } catch {
              if (!cancelled) {
                setRaStatusText('RetroAchievements unavailable right now');
              }
            }
          }
        }

        if (cancelled) return;

        // Trim oldest unused cache items before fetching/decompressing core
        await enforceCacheBudget(bootPrefs.cacheLimitMb, {
          protectRomId: request.romId,
          protectCoreId: request.coreId,
        });

        setBootStage(`Loading latest nightly ${getCoreDescriptor(request.coreId).name} core...`);
        const coreFiles = await getOrDownloadCore(
          request.coreId,
          (msg) => {
            if (!cancelled) setBootStage(msg);
          },
          { persist: bootPrefs.coreLoadingMode === 'cache' }
        );
        if (cancelled) return;

        let biosRecords = await getAllCachedBios();
        const expectedBios = KNOWN_BIOS_BY_SYSTEM[request.systemId] || [];
        if (expectedBios.length > 0 && accessToken) {
          const cachedNames = new Set(biosRecords.map((b) => b.name.toLowerCase()));
          const missingBios = expectedBios.filter((name) => !cachedNames.has(name.toLowerCase()));
          const pinnedBios = loadPinnedBiosFolder();
          if (missingBios.length > 0 && pinnedBios) {
            setBootStage(`Checking "${pinnedBios.name}" for missing BIOS files...`);
            try {
              const found = await findBiosFilesInDrive(accessToken, missingBios, pinnedBios.id);
              for (const file of found) {
                if (file.size > 32 * 1024 * 1024) continue;
                setBootStage(`Fetching BIOS ${file.name}...`);
                const blob = await downloadDriveFile(
                  accessToken,
                  file.id,
                  file.size,
                  undefined,
                  32 * 1024 * 1024
                );
                await putCachedBios({
                  name: file.name,
                  driveId: file.id,
                  size: blob.size,
                  cachedAt: Date.now(),
                  blob,
                });
              }
              if (found.length > 0) {
                biosRecords = await getAllCachedBios();
              }
            } catch {
              // continue without BIOS if Drive lookup fails
            }
          }
        }
        const biosInputs = biosRecords.map((b) => ({
          fileName: b.name,
          fileContent: b.blob,
        }));

        const sramToLoad = localSram
          ? { fileName: localSram.name, fileContent: localSram.blob }
          : request.initialSram
            ? { fileName: request.initialSram.name, fileContent: request.initialSram.blob }
            : undefined;

        // Disallow pre-loading save states when launching into RetroAchievements Hardcore Mode
        const stateToLoad =
          !activeHardcore && request.initialState
            ? { fileName: request.initialState.name, fileContent: request.initialState.blob }
            : undefined;

        setBootStage(
          activeHardcore
            ? 'Starting RetroArch in Hardcore Mode...'
            : 'Starting RetroArch WebAssembly...'
        );

        const kb = bootPrefs.keyboardBindings;
        const gp = bootPrefs.gamepadBindings;
        const bootVideo = resolveSystemVideoSettings(bootPrefs, request.systemId);
        const retroarchConfig: Record<string, string | number | boolean> = {
          menu_driver: 'rgui',
          menu_swap_ok_cancel_buttons: true,
          input_autodetect_enable: true,
          input_player1_analog_dpad_mode: bootPrefs.analogToDpad ? 1 : 0,
          input_player2_analog_dpad_mode: bootPrefs.analogToDpad ? 1 : 0,
          // Xbox / Standard Gamepad remapping
          input_player1_a_btn: gp.a,
          input_player1_b_btn: gp.b,
          input_player1_x_btn: gp.x,
          input_player1_y_btn: gp.y,
          input_player1_l_btn: gp.l,
          input_player1_r_btn: gp.r,
          input_player1_l2_btn: gp.l2,
          input_player1_r2_btn: gp.r2,
          input_player1_start_btn: gp.start,
          input_player1_select_btn: gp.select,
          // Keyboard RetroPad remapping
          input_player1_up: kb.up,
          input_player1_down: kb.down,
          input_player1_left: kb.left,
          input_player1_right: kb.right,
          input_player1_a: kb.a,
          input_player1_b: kb.b,
          input_player1_x: kb.x,
          input_player1_y: kb.y,
          input_player1_l: kb.l,
          input_player1_r: kb.r,
          input_player1_l2: kb.l2,
          input_player1_r2: kb.r2,
          input_player1_start: kb.start,
          input_player1_select: kb.select,
          savestate_thumbnail_enable: !activeHardcore && !bootPrefs.lowMemoryMode,
          savestate_auto_load: false,
          savestate_auto_save: false,
          config_save_on_exit: false,
          pause_nonactive: true,
          video_vsync: true,
          video_hard_sync: false,
          video_max_swapchain_images: 2,
          video_threaded: false,
          video_smooth: bootVideo.videoSmooth || bootVideo.shaderPreset === 'sharp_bilinear',
          video_shader_enable: false,
          audio_driver: 'webaudio',
          audio_latency: bootPrefs.lowMemoryMode ? 128 : 96,
          audio_volume: volumePercentToDb(bootPrefs.audioVolume),
          audio_mute_enable: bootPrefs.audioMuted || bootPrefs.audioVolume === 0,
          rewind_enable: false,
          cheevos_enable: Boolean(bootPrefs.raEnabled && bootRaSession),
          cheevos_hardcore_mode_enable: activeHardcore,
          cheevos_username: bootPrefs.raEnabled && bootRaSession ? bootRaSession.username : '',
          cheevos_password: '',
          cheevos_token: bootPrefs.raEnabled && bootRaSession ? bootRaSession.token : '',
          cheevos_badges_enable: !bootPrefs.lowMemoryMode,
          cheevos_verbose_enable: true,
          cheevos_unlock_sound_enable: true,
          cheevos_richpresence_enable: true,
          cheevos_start_active: true,
          cheevos_challenge_indicators: true,
          cheevos_visibility_unlock: true,
          cheevos_visibility_mastery: true,
        };

        if (activeHardcore) {
          retroarchConfig.input_save_state = 'nul';
          retroarchConfig.input_load_state = 'nul';
          retroarchConfig.input_toggle_fast_forward = 'nul';
          retroarchConfig.input_hold_fast_forward = 'nul';
          retroarchConfig.input_rewind = 'nul';
          retroarchConfig.input_cheat_toggle = 'nul';
        }

        const nostalgist = await Nostalgist.launch({
          element: canvasRef.current,
          core: request.coreId,
          rom: { fileName: request.romName, fileContent: request.romBlob },
          sram: sramToLoad,
          state: stateToLoad,
          bios: biosInputs.length > 0 ? biosInputs : undefined,
          size: 'auto',
          respondToGlobalEvents: true,
          resolveCoreJs: async () => coreFiles.jsBlob,
          resolveCoreWasm: async () => coreFiles.wasmBlob,
          retroarchConfig: retroarchConfig as any,
          style: {
            width: '100%',
            height: '100%',
            display: 'block',
          },
        });

        if (cancelled) {
          nostalgist.exit({ removeCanvas: false });
          return;
        }

        nostalgistRef.current = nostalgist;
        setHardcoreEnforced(activeHardcore);
        setIsRunning(true);
        await touchRomPlayed(request.romId);
        await refreshRomSaves();
      } catch (err: any) {
        if (!cancelled) {
          setBootError(err?.message || 'Failed to launch RetroArch core.');
        }
      }
    }

    boot();

    return () => {
      cancelled = true;
      const inst = nostalgistRef.current;
      if (inst && inst.getStatus() !== 'terminated') {
        try {
          inst.exit({ removeCanvas: false });
        } catch {
          // ignore cleanup errors
        }
      }
      nostalgistRef.current = null;
      // Explicitly release canvas & WebGL backing store so Xbox One Edge frees GPU RAM
      const canvas = canvasRef.current;
      if (canvas) {
        try {
          const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
          gl?.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          // ignore
        }
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, [accessToken, refreshRomSaves, request]);

  // Xbox Edge emergency SRAM flush on Guide overlay / app suspend / pagehide
  useEffect(() => {
    if (!isRunning) return;
    const flushNow = () => {
      if (!exitingRef.current) {
        void persistSramLocally(true, true);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [isRunning, persistSramLocally]);

  // Keep TV / Xbox Edge awake during active play
  useEffect(() => {
    if (!isRunning) return;
    let wakeLock: any = null;
    let active = true;
    const acquire = async () => {
      try {
        if ((navigator as any).wakeLock?.request && document.visibilityState === 'visible') {
          const lock = await (navigator as any).wakeLock.request('screen');
          if (!active) {
            await lock.release().catch(() => {});
          } else {
            wakeLock = lock;
          }
        }
      } catch {
        // ignore unsupported wake lock
      }
    };
    void acquire();
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !wakeLock) void acquire();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      void wakeLock?.release?.().catch(() => {});
    };
  }, [isRunning]);

  // Guard against Xbox Edge B-button history-back exiting an active game
  useEffect(() => {
    if (!isRunning) return;
    const guardState = { xrdInGame: true };
    try {
      window.history.pushState(guardState, '');
    } catch {
      return;
    }
    const onPopState = () => {
      if (exitingRef.current) return;
      try {
        window.history.pushState(guardState, '');
      } catch {
        // ignore
      }
      void toggleMenuRef.current?.();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [isRunning]);

  // Periodic local SRAM auto-cache + optional background Google Drive sync
  useEffect(() => {
    if (!isRunning || prefs.autoSaveIntervalSec <= 0) return;
    const timer = window.setInterval(() => {
      if (!menuOpen && !exitingRef.current) {
        void persistSramLocally(true, true);
      }
    }, prefs.autoSaveIntervalSec * 1000);
    return () => clearInterval(timer);
  }, [isRunning, menuOpen, persistSramLocally, prefs.autoSaveIntervalSec]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Ensure keyboard events reach RetroArch immediately on launch and after closing menus
  useEffect(() => {
    if (!isRunning || menuOpen || confirmUpload || confirmStepDown) return;
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== canvasRef.current && typeof active.blur === 'function') {
      active.blur();
    }
    canvasRef.current?.focus({ preventScroll: true });
  }, [confirmStepDown, confirmUpload, isFullscreen, isRunning, menuOpen]);

  const toggleMenu = useCallback(async () => {
    const inst = nostalgistRef.current;
    if (!inst || !isRunning) return;
    if (!menuOpen) {
      inst.pause();
      await persistSramLocally(true, true);
      setMenuOpen(true);
    } else {
      setMenuOpen(false);
      inst.resume();
    }
  }, [isRunning, menuOpen, persistSramLocally]);

  useEffect(() => {
    toggleMenuRef.current = toggleMenu;
  }, [toggleMenu]);

  // Keyboard Quick Menu & Desktop gameplay hotkeys
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isRunning || confirmUpload || confirmStepDown) return;
      if (e.repeat) return;
      const mapped = keyboardEventToRetroArchKey(e);
      const kb = prefs.keyboardBindings;

      const isQuickMenuKey =
        e.key === 'Escape' ||
        e.key === 'F1' ||
        (mapped && mapped === kb.quickMenu);
      if (isQuickMenuKey) {
        e.preventDefault();
        void toggleMenu();
        return;
      }

      if (menuOpen || !mapped) return;

      if (mapped === kb.fastForward) {
        e.preventDefault();
        if (!hardcoreEnforced) {
          nostalgistRef.current?.sendCommand('FAST_FORWARD');
          setFastForward((prev) => !prev);
        }
        return;
      }
      if (mapped === kb.quickSave) {
        e.preventDefault();
        if (!hardcoreEnforced) {
          void handleSaveStateSlot(1);
        }
        return;
      }
      if (mapped === kb.quickLoad) {
        e.preventDefault();
        if (!hardcoreEnforced) {
          void handleLoadStateSlot(1);
        }
        return;
      }
      if (mapped === kb.mute) {
        e.preventDefault();
        handleToggleMute();
        return;
      }
      if (mapped === kb.fullscreen) {
        e.preventDefault();
        void handleToggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Xbox Controller chord detection while gameplay is active
  useInGameMenuChord(isRunning && !menuOpen, prefs.menuChord, () => {
    void toggleMenu();
  });

  // Controller navigation inside Quick Overlay (ConfirmDialog manages its own focus trap)
  useGamepadNavigation({
    enabled: menuOpen && !confirmUpload && !confirmStepDown,
    scopeSelector: '#quick-overlay-panel',
    onBack: () => {
      if (menuOpen) void toggleMenu();
    },
  });

  const handleSaveStateSlot = async (slot: number) => {
    if (hardcoreEnforced) {
      setStatusNotice('Save states are locked while RetroAchievements Hardcore Mode is active.');
      return;
    }
    const inst = nostalgistRef.current;
    if (!inst) return;
    try {
      const { state, thumbnail } = await inst.saveState();
      const stateName = `${getBaseName(request.romName)}.slot${slot}.state`;
      const existing = romSaves.find((s) => s.kind === 'state' && s.slot === slot);
      const hash = await computeBlobSha256(state);
      const record: CachedSaveRecord = {
        id: `${request.romId}:state:${slot}`,
        romId: request.romId,
        romTitle: request.title,
        name: stateName,
        kind: 'state',
        slot,
        size: state.size,
        updatedAt: Date.now(),
        syncedAt: existing?.syncedAt,
        remoteModifiedAt: existing?.remoteModifiedAt,
        syncStatus: existing?.driveFileId ? 'local-ahead' : 'local-only',
        driveFileId: existing?.driveFileId,
        driveFolderId: existing?.driveFolderId || request.driveFolderId,
        contentHash: hash,
        lastSyncedHash: existing?.lastSyncedHash,
        blob: state,
        thumbnailBlob: prefs.lowMemoryMode ? undefined : thumbnail,
      };
      await putCachedSave(record);
      await refreshRomSaves();
      setStatusNotice(`Saved Slot ${slot} locally.`);
    } catch (err: any) {
      setStatusNotice(err?.message || 'Failed to save state.');
    }
  };

  const handleLoadStateSlot = async (slot: number) => {
    if (hardcoreEnforced) {
      setStatusNotice('Loading save states is disabled in RetroAchievements Hardcore Mode.');
      return;
    }
    const inst = nostalgistRef.current;
    const target = romSaves.find((s) => s.kind === 'state' && s.slot === slot);
    if (!inst || !target) return;
    try {
      await inst.loadState(target.blob);
      setMenuOpen(false);
      inst.resume();
    } catch (err: any) {
      setStatusNotice(err?.message || 'Failed to load state.');
    }
  };

  const handleRequestSyncSramToDrive = async () => {
    const record = await persistSramLocally(true, false);
    if (!record) {
      setStatusNotice('No battery save data found yet for this game.');
      return;
    }
    setConfirmUpload({
      save: record,
      isOverwrite: Boolean(record.driveFileId),
    });
  };

  const handleConfirmDriveUpload = async () => {
    if (!confirmUpload) return;
    setUploadingDrive(true);
    try {
      const updated = await syncSaveRecordToDrive(confirmUpload.save, false);
      if (updated) {
        setStatusNotice(`Synced ${updated.name} to Google Drive.`);
        setConfirmUpload(null);
      }
    } finally {
      setUploadingDrive(false);
    }
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Edge fullscreen may require direct user click
    }
  };

  const handleToggleFastForward = () => {
    if (hardcoreEnforced) {
      setStatusNotice('Fast forward is disabled in RetroAchievements Hardcore Mode.');
      return;
    }
    const inst = nostalgistRef.current;
    if (!inst) return;
    inst.sendCommand('FAST_FORWARD');
    setFastForward((prev) => !prev);
  };

  const handleCycleAspect = () => {
    const order: ('4:3' | '16:9' | 'integer')[] = ['4:3', '16:9', 'integer'];
    const next = order[(order.indexOf(aspectRatio) + 1) % order.length];
    setAspectRatio(next);
    onPrefsChange({ ...prefs, defaultAspectRatio: next });
  };

  const handleCycleShader = () => {
    const idx = SHADER_PRESETS.findIndex((p) => p.id === shaderPreset);
    const nextPreset = SHADER_PRESETS[(idx + 1) % SHADER_PRESETS.length].id;
    setShaderPreset(nextPreset);
    onPrefsChange({
      ...prefs,
      shaderPreset: nextPreset,
      crtShaderEnabled: nextPreset === 'crt' || nextPreset === 'warm_phosphor',
    });
  };

  const handleToggleMute = () => {
    const nextMuted = !audioMuted;
    setAudioMuted(nextMuted);
    onPrefsChange({ ...prefs, audioMuted: nextMuted });
    try {
      nostalgistRef.current?.sendCommand('MUTE');
    } catch {
      // ignore if core doesn't accept command while loading
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(100, nextVol));
    const shouldMute = clamped === 0;
    if (shouldMute !== audioMuted) {
      try {
        nostalgistRef.current?.sendCommand('MUTE');
      } catch {
        // ignore
      }
    }
    setAudioVolume(clamped);
    setAudioMuted(shouldMute);
    onPrefsChange({ ...prefs, audioVolume: clamped, audioMuted: shouldMute });
  };

  const handleConfirmStepDown = () => {
    setHardcoreEnforced(false);
    setConfirmStepDown(false);
    setRaStatusText('Stepped down to Softcore · Save states & speed enabled');
    setStatusNotice('Hardcore Mode ended for this session. Relaunch game to re-enable Hardcore.');
  };

  const handleExitGame = async () => {
    exitingRef.current = true;
    await persistSramLocally(true, true);
    const inst = nostalgistRef.current;
    if (inst && inst.getStatus() !== 'terminated') {
      inst.exit({ removeCanvas: false });
    }
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
    onExit();
  };

  const chordLabel =
    prefs.menuChord === 'view_menu'
      ? 'View + Menu'
      : prefs.menuChord === 'l3_r3'
        ? 'L3 + R3'
        : 'LB + RB + Menu';

  const sramSave = romSaves.find((s) => s.kind === 'sram');

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-40 flex flex-col bg-black text-slate-100 select-none"
    >
      {/* Top thin HUD bar */}
      <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0D1014]/90 px-5 py-2.5">
        <div className="min-w-0 flex items-center gap-3">
          <span className="font-display text-sm font-semibold text-white truncate">
            {request.title}
          </span>
          <span className="text-xs text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
            {SYSTEMS[request.systemId].shortLabel} · {getCoreDescriptor(request.coreId).name}
          </span>
          {hardcoreEnforced && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300 whitespace-nowrap shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
              Hardcore
            </span>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden lg:inline-flex items-center gap-1.5 text-xs text-slate-400 whitespace-nowrap">
            <Cloud className="h-3.5 w-3.5 text-emerald-400" />
            {driveSyncLabel}
          </span>
          <span className="hidden md:inline text-xs text-slate-500">
            {chordLabel} / {formatRetroArchKeyLabel(prefs.keyboardBindings.quickMenu)}
          </span>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-[#171C24] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#202733] whitespace-nowrap"
          >
            {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            {isFullscreen ? 'Window' : 'Fullscreen'}
          </button>
          <button
            type="button"
            onClick={() => void toggleMenu()}
            disabled={!isRunning}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#107C10] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
          >
            {menuOpen ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            {menuOpen ? 'Resume' : 'Quick Menu'}
          </button>
        </div>
      </div>

      {/* Main RetroArch Viewport */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-black p-2">
        <div
          className={`relative flex items-center justify-center overflow-hidden bg-black ${
            aspectRatio === '4:3'
              ? 'h-full max-w-full aspect-[4/3]'
              : aspectRatio === '16:9'
                ? 'h-full w-full'
                : 'h-full max-w-full aspect-[4/3]'
          }`}
        >
          <canvas
            ref={canvasRef}
            tabIndex={-1}
            onMouseDown={() => canvasRef.current?.focus({ preventScroll: true })}
            className="h-full w-full object-contain outline-none"
            style={getCanvasDisplayStyle({
              shaderPreset,
              videoSmooth,
              brightness: prefs.brightness,
              contrast: prefs.contrast,
            })}
          />
          {getShaderPresetMeta(shaderPreset).overlayClass && (
            <div
              className={`${getShaderPresetMeta(shaderPreset).overlayClass} absolute inset-0`}
              style={{ opacity: Math.max(0, Math.min(1, prefs.shaderIntensity / 100)) }}
            />
          )}
        </div>

        {/* Boot / Error Overlay */}
        {!isRunning && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0D1014]/95 p-6">
            <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#171C24] p-6 text-center">
              {bootError ? (
                <>
                  <h2 className="font-display text-lg font-semibold text-red-400">
                    Could not start core
                  </h2>
                  <p className="mt-2 text-sm text-slate-300">{bootError}</p>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={onExit}
                    className="mt-5 rounded-lg bg-[#107C10] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#169C16]"
                  >
                    Return to Library
                  </button>
                </>
              ) : (
                <>
                  <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
                  <h2 className="mt-4 font-display text-lg font-semibold text-white">
                    Launching {request.title}
                  </h2>
                  <p className="mt-2 text-sm text-slate-400">{bootStage}</p>
                </>
              )}
            </div>
          </div>
        )}

        {/* In-Game Quick Overlay (Xbox Controller Navigable) */}
        {menuOpen && (
          <div
            id="quick-overlay-panel"
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/90 p-6"
          >
            <div className="w-full max-w-3xl rounded-xl border border-white/20 bg-[#171C24] p-6 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-white">{request.title}</h2>
                  <p className="mt-0.5 text-xs text-slate-400 font-mono-tabular">
                    {SYSTEMS[request.systemId].label} · {getCoreDescriptor(request.coreId).name}
                    {sramSave
                      ? ` · Local ${formatRelativeTime(sramSave.updatedAt)} · Cloud ${
                          sramSave.remoteModifiedAt || sramSave.syncedAt
                            ? formatRelativeTime((sramSave.remoteModifiedAt || sramSave.syncedAt)!)
                            : 'Never'
                        }`
                      : ''}{' '}
                    · {driveSyncLabel}
                  </p>
                </div>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => void toggleMenu()}
                  className="rounded-lg border border-white/15 bg-[#1D232E] p-2 text-slate-300 hover:bg-[#252D3B]"
                  aria-label="Close Quick Menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {statusNotice && (
                <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                  {statusNotice}
                </div>
              )}

              {/* RetroAchievements Session Strip */}
              {raActive && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#11151B] px-4 py-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {hardcoreEnforced ? (
                      <ShieldCheck className="h-5 w-5 text-amber-300 shrink-0" />
                    ) : (
                      <Trophy className="h-5 w-5 text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">
                        {hardcoreEnforced
                          ? 'RetroAchievements Hardcore Mode'
                          : 'RetroAchievements Softcore Mode'}
                        {raGame?.title ? ` · ${raGame.title}` : ''}
                      </div>
                      <div className="text-xs text-slate-400 font-mono-tabular truncate">
                        {raStatusText || `Signed in as ${raSession?.username}`}
                        {raGame?.totalPoints ? ` · ${raGame.earnedPoints || 0}/${raGame.totalPoints} pts` : ''}
                      </div>
                    </div>
                  </div>
                  {hardcoreEnforced && (
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setConfirmStepDown(true)}
                      className="rounded-md border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 whitespace-nowrap"
                    >
                      Step Down to Softcore
                    </button>
                  )}
                </div>
              )}

              <div className="mt-5 grid gap-6 md:grid-cols-2">
                {/* Left Column: Primary & Drive Save Actions */}
                <div className="space-y-2.5">
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => void toggleMenu()}
                    className="flex w-full items-center justify-between rounded-lg bg-[#107C10] px-4 py-3 text-sm font-semibold text-white hover:bg-[#169C16]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Play className="h-4 w-4" />
                      Resume Game
                    </span>
                    <span className="text-xs text-emerald-100 font-mono-tabular">B</span>
                  </button>

                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => void persistSramLocally(false, true)}
                    className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#1D232E] px-4 py-3 text-sm font-medium text-slate-100 hover:bg-[#252D3B]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Save className="h-4 w-4 text-emerald-400" />
                      {prefs.autoSyncDrive ? 'Save & Auto-Sync SRAM Now' : 'Cache Battery Save Locally'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => void handleRequestSyncSramToDrive()}
                    className="flex w-full items-center justify-between rounded-lg border border-white/10 bg-[#1D232E] px-4 py-3 text-sm font-medium text-slate-100 hover:bg-[#252D3B]"
                  >
                    <span className="flex items-center gap-2.5">
                      <CloudUpload className="h-4 w-4 text-emerald-400" />
                      Sync Battery Save to Google Drive
                    </span>
                  </button>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      data-focusable="true"
                      disabled={hardcoreEnforced}
                      onClick={handleToggleFastForward}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium disabled:opacity-40 ${
                        fastForward
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/10 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                      }`}
                    >
                      {hardcoreEnforced ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : (
                        <FastForward className="h-3.5 w-3.5" />
                      )}
                      {hardcoreEnforced ? 'Locked' : fastForward ? '2x On' : 'Speed'}
                    </button>

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={handleCycleAspect}
                      className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#1D232E] px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {aspectRatio}
                    </button>

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={handleCycleShader}
                      className={`flex items-center justify-center rounded-lg border px-2 py-2.5 text-xs font-medium truncate ${
                        shaderPreset !== 'none'
                          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                          : 'border-white/10 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                      }`}
                    >
                      {shaderPreset === 'none'
                        ? 'Shader Off'
                        : getShaderPresetMeta(shaderPreset).label.split(' ')[0]}
                    </button>
                  </div>

                  {/* Quick Menu Audio Volume Slider */}
                  <div className="rounded-lg border border-white/10 bg-[#11151B] px-3.5 py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={handleToggleMute}
                        className="inline-flex items-center gap-1.5 text-slate-200 hover:text-white"
                      >
                        {audioMuted || audioVolume === 0 ? (
                          <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                        ) : (
                          <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
                        )}
                        <span>{audioMuted ? 'Muted' : 'Audio Volume'}</span>
                      </button>
                      <span className="font-mono-tabular text-slate-300">
                        {audioMuted ? '0%' : `${audioVolume}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      data-focusable="true"
                      aria-label="In-game audio volume"
                      min={0}
                      max={100}
                      step={5}
                      value={audioMuted ? 0 : audioVolume}
                      onChange={(e) => handleVolumeChange(Number(e.target.value))}
                      className="xrd-slider w-full"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        nostalgistRef.current?.restart();
                        setMenuOpen(false);
                        nostalgistRef.current?.resume();
                      }}
                      className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#1D232E] px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restart Core
                    </button>

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => void handleExitGame()}
                      className="flex items-center justify-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20"
                    >
                      Exit to Deck
                    </button>
                  </div>
                </div>

                {/* Right Column: Instant Save State Slots */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-200">Save State Slots</h3>
                    {hardcoreEnforced && (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-300">
                        <Lock className="h-3 w-3" />
                        Disabled in Hardcore
                      </span>
                    )}
                  </div>

                  {[1, 2, 3].map((slot) => {
                    const existing = romSaves.find((s) => s.kind === 'state' && s.slot === slot);
                    return (
                      <div
                        key={slot}
                        className={`flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#1D232E] px-3.5 py-2.5 ${
                          hardcoreEnforced ? 'opacity-55' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-white">Slot {slot}</div>
                          <div className="text-xs text-slate-400 font-mono-tabular truncate">
                            {hardcoreEnforced
                              ? 'Battery saves allowed'
                              : existing
                                ? `Local ${formatRelativeTime(existing.updatedAt)} · Cloud ${
                                    existing.remoteModifiedAt || existing.syncedAt
                                      ? formatRelativeTime((existing.remoteModifiedAt || existing.syncedAt)!)
                                      : 'Never'
                                  }`
                                : 'Empty slot'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-focusable="true"
                            disabled={hardcoreEnforced}
                            onClick={() => void handleSaveStateSlot(slot)}
                            className="rounded-md bg-[#283140] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#333F52] disabled:opacity-40"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            data-focusable="true"
                            disabled={hardcoreEnforced || !existing}
                            onClick={() => void handleLoadStateSlot(slot)}
                            className="rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-40"
                          >
                            Load
                          </button>
                          {!hardcoreEnforced && existing && (
                            <button
                              type="button"
                              data-focusable="true"
                              onClick={() =>
                                setConfirmUpload({
                                  save: existing,
                                  isOverwrite: Boolean(existing.driveFileId),
                                })
                              }
                              className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                              aria-label={`Upload Slot ${slot} to Drive`}
                            >
                              Drive
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmUpload)}
        title={
          confirmUpload?.isOverwrite
            ? `Overwrite ${confirmUpload.save.name} in Google Drive?`
            : `Upload ${confirmUpload?.save.name} to Google Drive?`
        }
        description={
          confirmUpload?.isOverwrite
            ? 'This will update your save file in Google Drive with the latest local save data.'
            : 'This will upload your local save file into your XRetroDeck Saves folder in Google Drive.'
        }
        details={
          confirmUpload
            ? (() => {
                const cloudMs =
                  confirmUpload.save.remoteModifiedAt || confirmUpload.save.syncedAt;
                const cmp = getSaveComparisonLabel(confirmUpload.save.updatedAt, cloudMs);
                const statusLine =
                  cmp === 'cloud-newer'
                    ? 'Status: Cloud save is newer than local'
                    : cmp === 'local-newer'
                      ? 'Status: Local save is newer than cloud'
                      : cmp === 'same'
                        ? 'Status: Local and cloud match'
                        : 'Status: Local save has not been uploaded yet';
                return [
                  `Game: ${confirmUpload.save.romTitle} · ${confirmUpload.save.name}`,
                  `Local save last used: ${formatDateTime(confirmUpload.save.updatedAt)}`,
                  `Cloud save last updated: ${cloudMs ? formatDateTime(cloudMs) : 'Not synced yet'}`,
                  statusLine,
                ];
              })()
            : undefined
        }
        confirmLabel={confirmUpload?.isOverwrite ? 'Overwrite in Drive' : 'Upload to Drive'}
        busy={uploadingDrive}
        onCancel={() => setConfirmUpload(null)}
        onConfirm={() => void handleConfirmDriveUpload()}
      />

      <ConfirmDialog
        open={confirmStepDown}
        title="Step down from Hardcore Mode?"
        description="This will unlock save states and fast forward for the rest of this play session, and disable Hardcore achievement unlocks until you relaunch the game."
        confirmLabel="Step Down to Softcore"
        danger
        onCancel={() => setConfirmStepDown(false)}
        onConfirm={handleConfirmStepDown}
      />
    </div>
  );
}
