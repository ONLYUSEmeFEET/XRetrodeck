import { useEffect, useRef, useState } from 'react';
import {
  CloudDownload,
  CloudUpload,
  Cpu,
  Download,
  Gamepad2,
  Keyboard,
  RotateCcw,
  Upload,
} from 'lucide-react';
import type { GamepadStatus } from '../hooks/useGamepadNavigation';
import { formatRelativeTime } from '../lib/cores';
import { CONFIG_FILE_NAME } from '../lib/drive';
import {
  DEFAULT_KEYBOARD_BINDINGS,
  NINTENDO_GAMEPAD_BINDINGS,
  WASD_KEYBOARD_BINDINGS,
  XBOX_BUTTON_NAMES,
  XBOX_GAMEPAD_BINDINGS,
  applyAppConfig,
  formatGamepadButtonLabel,
  formatRetroArchKeyLabel,
  getDefaultPreferencesForDevice,
  isXboxEdgeBrowser,
  keyboardEventToRetroArchKey,
  loadCloudLibrary,
  loadCloudSavePointers,
  loadConfigSyncMeta,
  loadPinnedBiosFolder,
  loadPinnedFolder,
  loadPinnedSavesFolder,
  parseAppConfig,
  saveCloudLibrary,
  saveCloudSavePointers,
} from '../lib/preferences';
import {
  buildFullProfileSnapshot,
  pullProfileFromDrive,
  pushProfileToDrive,
} from '../lib/profileSync';
import type {
  ControllerPreferences,
  CoreLoadingMode,
  GamepadBindings,
  KeyboardBindings,
  MenuChord,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface ControllerViewProps {
  section: 'controller' | 'keyboard' | 'sync';
  accessToken: string | null;
  gamepad: GamepadStatus;
  prefs: ControllerPreferences;
  installedCoreCount: number;
  cachedRomCount: number;
  pendingBatterySaveCount: number;
  conflictCount: number;
  onPrefsChange: (next: ControllerPreferences, options?: { skipDriveSync?: boolean }) => void;
  onRefreshCache: () => Promise<void>;
  onSyncLibraryState: () => void;
  onAuthExpired: () => void;
  onReconnectDrive: () => void;
}

const GAMEPAD_REMAP_ROWS: { key: keyof GamepadBindings; label: string }[] = [
  { key: 'a', label: 'RetroPad A (Right)' },
  { key: 'b', label: 'RetroPad B (Bottom)' },
  { key: 'x', label: 'RetroPad X (Top)' },
  { key: 'y', label: 'RetroPad Y (Left)' },
  { key: 'l', label: 'L1 / LB' },
  { key: 'r', label: 'R1 / RB' },
  { key: 'l2', label: 'L2 / LT' },
  { key: 'r2', label: 'R2 / RT' },
  { key: 'select', label: 'Select' },
  { key: 'start', label: 'Start' },
];

const KEYBOARD_RETROPAD_ROWS: { key: keyof KeyboardBindings; label: string }[] = [
  { key: 'up', label: 'D-Pad Up' },
  { key: 'down', label: 'D-Pad Down' },
  { key: 'left', label: 'D-Pad Left' },
  { key: 'right', label: 'D-Pad Right' },
  { key: 'a', label: 'A (Confirm)' },
  { key: 'b', label: 'B (Cancel)' },
  { key: 'x', label: 'X' },
  { key: 'y', label: 'Y' },
  { key: 'l', label: 'L1 / LB' },
  { key: 'r', label: 'R1 / RB' },
  { key: 'l2', label: 'L2 / LT' },
  { key: 'r2', label: 'R2 / RT' },
  { key: 'start', label: 'Start' },
  { key: 'select', label: 'Select' },
];

const KEYBOARD_HOTKEY_ROWS: { key: keyof KeyboardBindings; label: string; hardcoreNote?: string }[] = [
  { key: 'quickMenu', label: 'Quick Menu' },
  { key: 'fastForward', label: 'Fast-Forward Toggle', hardcoreNote: 'Off in Hardcore' },
  { key: 'quickSave', label: 'Quick Save (Slot 1)', hardcoreNote: 'Off in Hardcore' },
  { key: 'quickLoad', label: 'Quick Load (Slot 1)', hardcoreNote: 'Off in Hardcore' },
  { key: 'mute', label: 'Toggle Mute' },
  { key: 'fullscreen', label: 'Toggle Fullscreen' },
];

const BUTTON_LABELS: { index: number; label: string }[] = [
  { index: 0, label: 'A' },
  { index: 1, label: 'B' },
  { index: 2, label: 'X' },
  { index: 3, label: 'Y' },
  { index: 4, label: 'LB' },
  { index: 5, label: 'RB' },
  { index: 6, label: 'LT' },
  { index: 7, label: 'RT' },
  { index: 8, label: 'View' },
  { index: 9, label: 'Menu' },
  { index: 10, label: 'L3' },
  { index: 11, label: 'R3' },
  { index: 12, label: 'D-Up' },
  { index: 13, label: 'D-Down' },
  { index: 14, label: 'D-Left' },
  { index: 15, label: 'D-Right' },
];

const GAMEPAD_DROPDOWN_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export function ControllerView({
  section,
  accessToken,
  gamepad,
  prefs,
  installedCoreCount,
  cachedRomCount,
  pendingBatterySaveCount,
  conflictCount,
  onPrefsChange,
  onRefreshCache,
  onSyncLibraryState,
  onAuthExpired,
  onReconnectDrive,
}: ControllerViewProps) {
  const pressedSet = new Set(gamepad.buttonsPressed);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');
  const [busyAction, setBusyAction] = useState<'save-drive' | 'load-drive' | null>(null);
  const [syncStatusLine, setSyncStatusLine] = useState<string | null>(null);
  const [confirmDriveSave, setConfirmDriveSave] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [capturingKey, setCapturingKey] = useState<keyof KeyboardBindings | null>(null);
  const [capturingPadKey, setCapturingPadKey] = useState<keyof GamepadBindings | null>(null);
  const [syncMeta, setSyncMeta] = useState(() => loadConfigSyncMeta());
  const [pinnedRom, setPinnedRom] = useState(() => loadPinnedFolder());
  const [pinnedSaves, setPinnedSaves] = useState(() => loadPinnedSavesFolder());
  const [pinnedBios, setPinnedBios] = useState(() => loadPinnedBiosFolder());
  const configFileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (msg: string, tone: 'ok' | 'error' = 'ok') => {
    setNotice(msg);
    setNoticeTone(tone);
  };

  const updatePref = <K extends keyof ControllerPreferences>(
    key: K,
    value: ControllerPreferences[K],
    options?: { skipDriveSync?: boolean }
  ) => {
    onPrefsChange({ ...prefs, [key]: value }, options);
  };

  // Capture live Xbox controller press while remapping a RetroPad button
  useEffect(() => {
    if (!capturingPadKey) return;
    const prevPressed = new Set<number>(gamepad.buttonsPressed);
    let rafId = 0;

    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = pads.find((p) => p && p.connected);
      if (pad) {
        for (let idx = 0; idx <= 11; idx++) {
          const isDown = Boolean(pad.buttons[idx]?.pressed || pad.buttons[idx]?.value > 0.6);
          if (isDown && !prevPressed.has(idx)) {
            onPrefsChange({
              ...prefs,
              gamepadBindings: {
                ...prefs.gamepadBindings,
                [capturingPadKey]: idx,
              },
            });
            setCapturingPadKey(null);
            return;
          }
          if (!isDown) {
            prevPressed.delete(idx);
          }
        }
      }
      rafId = requestAnimationFrame(poll);
    };

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCapturingPadKey(null);
      }
    };
    window.addEventListener('keydown', onEsc, true);
    rafId = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onEsc, true);
    };
  }, [capturingPadKey, gamepad.buttonsPressed, onPrefsChange, prefs]);

  // Capture key press while remapping a keyboard binding or desktop hotkey
  useEffect(() => {
    if (!capturingKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && capturingKey !== 'quickMenu') {
        setCapturingKey(null);
        return;
      }
      const mapped = keyboardEventToRetroArchKey(e);
      if (!mapped) return;
      onPrefsChange({
        ...prefs,
        keyboardBindings: {
          ...prefs.keyboardBindings,
          [capturingKey]: mapped,
        },
      });
      setCapturingKey(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturingKey, onPrefsChange, prefs]);

  const refreshLocalMeta = () => {
    setSyncMeta(loadConfigSyncMeta());
    setPinnedRom(loadPinnedFolder());
    setPinnedSaves(loadPinnedSavesFolder());
    setPinnedBios(loadPinnedBiosFolder());
    onSyncLibraryState();
  };

  const handleExportLocal = async () => {
    try {
      const snapshot = await buildFullProfileSnapshot(prefs);
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = CONFIG_FILE_NAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotice(`Saved full profile backup (${CONFIG_FILE_NAME}) locally.`);
    } catch (err: any) {
      showNotice(err?.message || 'Failed to export configuration file.', 'error');
    }
  };

  const handleImportLocal = async (file: File | null) => {
    if (!file) return;
    if (file.size > 512 * 1024) {
      showNotice('Configuration file is too large (max 512 KB).', 'error');
      return;
    }
    try {
      const text = await file.text();
      const config = parseAppConfig(text);
      const nextPrefs = applyAppConfig(config);
      if (config.libraryEntries && config.libraryEntries.length > 0) {
        saveCloudLibrary(config.libraryEntries);
      }
      if (config.cloudSaves && config.cloudSaves.length > 0) {
        saveCloudSavePointers(config.cloudSaves);
      }
      onPrefsChange(nextPrefs);
      refreshLocalMeta();
      showNotice(
        `Loaded profile configuration from ${file.name} (this device's memory & cache limits were kept).`
      );
    } catch (err: any) {
      showNotice(err?.message || 'Could not load configuration file.', 'error');
    }
  };

  const handleConfirmSaveToDrive = async () => {
    if (!accessToken) {
      setConfirmDriveSave(false);
      onReconnectDrive();
      return;
    }
    setBusyAction('save-drive');
    setSyncStatusLine('Preparing full profile sync...');
    try {
      const res = await pushProfileToDrive(accessToken, {
        overridePrefs: prefs,
        syncPendingBatterySaves: true,
        onProgress: (msg) => setSyncStatusLine(msg),
      });
      await onRefreshCache();
      refreshLocalMeta();
      setConfirmDriveSave(false);
      const parts: string[] = [];
      const games = (res.snapshot.libraryEntries || []).filter((e) => !e.deletedAt).length;
      const cores = res.snapshot.installedCores?.length || 0;
      const saves = res.snapshot.cloudSaves?.length || 0;
      parts.push(`${games} game${games === 1 ? '' : 's'}`);
      parts.push(`${cores} core${cores === 1 ? '' : 's'}`);
      parts.push(`${saves} cloud save${saves === 1 ? '' : 's'}`);
      if (res.uploadedSavesCount > 0) {
        parts.push(`${res.uploadedSavesCount} newly uploaded`);
      }
      if (res.skippedConflictCount > 0) {
        parts.push(`${res.skippedConflictCount} conflict${res.skippedConflictCount === 1 ? '' : 's'} skipped`);
      }
      showNotice(`Synced full XRetroDeck profile to Google Drive (${parts.join(' · ')}).`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        setConfirmDriveSave(false);
        onAuthExpired();
        return;
      }
      showNotice(err?.message || 'Failed to sync profile to Google Drive.', 'error');
    } finally {
      setBusyAction(null);
      setSyncStatusLine(null);
    }
  };

  const handleLoadFromDrive = async () => {
    if (!accessToken) {
      onReconnectDrive();
      return;
    }
    setBusyAction('load-drive');
    setSyncStatusLine('Checking Google Drive for cloud profile...');
    try {
      const res = await pullProfileFromDrive(accessToken, {
        forceApplyPrefs: true,
        installMissingCores: true,
        onProgress: (msg) => setSyncStatusLine(msg),
        onIncrementalUpdate: () => {
          onSyncLibraryState();
          void onRefreshCache();
        },
      });
      if (!res.found) {
        showNotice(`No ${CONFIG_FILE_NAME} cloud profile found in Google Drive yet.`, 'error');
        return;
      }
      onPrefsChange(res.nextPrefs, { skipDriveSync: true });
      await onRefreshCache();
      refreshLocalMeta();
      const parts: string[] = ['settings & folders'];
      if (res.syncedLibraryCount > 0) {
        parts.push(`${res.syncedLibraryCount} library game${res.syncedLibraryCount === 1 ? '' : 's'}`);
      }
      if (res.syncedSavesCount > 0) {
        parts.push(`${res.syncedSavesCount} battery save${res.syncedSavesCount === 1 ? '' : 's'}`);
      }
      if (res.installedCoresCount > 0) {
        parts.push(`${res.installedCoresCount} core${res.installedCoresCount === 1 ? '' : 's'} installed`);
      }
      if (res.removedCoresCount > 0) {
        parts.push(`${res.removedCoresCount} core${res.removedCoresCount === 1 ? '' : 's'} removed`);
      }
      if (res.conflictCount > 0) {
        parts.push(`${res.conflictCount} save conflict${res.conflictCount === 1 ? '' : 's'} flagged`);
      }
      const when = res.fileModifiedTime ? ` (${formatRelativeTime(res.fileModifiedTime)})` : '';
      showNotice(`Pulled cloud profile from Google Drive${when}: ${parts.join(', ')}.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      showNotice(err?.message || 'Failed to pull profile from Google Drive.', 'error');
    } finally {
      setBusyAction(null);
      setSyncStatusLine(null);
    }
  };

  const handleConfirmResetDefaults = () => {
    const next = getDefaultPreferencesForDevice();
    onPrefsChange(next);
    setConfirmReset(false);
    refreshLocalMeta();
    showNotice('Restored default XRetroDeck settings for this device (pinned Drive folders kept).');
  };

  // --- SECTION 1: XBOX CONTROLLER & REMAP ---
  if (section === 'controller') {
    const isNintendoPreset =
      prefs.gamepadBindings.a === NINTENDO_GAMEPAD_BINDINGS.a &&
      prefs.gamepadBindings.b === NINTENDO_GAMEPAD_BINDINGS.b;
    const isXboxPreset =
      prefs.gamepadBindings.a === XBOX_GAMEPAD_BINDINGS.a &&
      prefs.gamepadBindings.b === XBOX_GAMEPAD_BINDINGS.b;

    return (
      <div className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Left: Live Xbox Controller Tester */}
          <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">Xbox Controller Input</h2>
                <p className="mt-1 text-sm text-slate-400">
                  {gamepad.connected
                    ? gamepad.name
                    : 'Press any button on your Xbox controller to wake browser input.'}
                </p>
              </div>
              <Gamepad2
                className={`h-6 w-6 shrink-0 ${gamepad.connected ? 'text-emerald-400' : 'text-slate-500'}`}
              />
            </div>

            <div className="border-t border-white/10 pt-4">
              <h3 className="text-xs font-semibold text-slate-300">Live Button Readout</h3>
              <div className="mt-3 grid grid-cols-4 gap-2">
                {BUTTON_LABELS.map((btn) => {
                  const active = pressedSet.has(btn.index);
                  return (
                    <div
                      key={btn.index}
                      className={`rounded-lg border px-3 py-2 text-center text-xs font-mono-tabular transition-colors ${
                        active
                          ? 'border-emerald-400 bg-[#107C10] text-white font-semibold'
                          : 'border-white/10 bg-[#11151B] text-slate-400'
                      }`}
                    >
                      {btn.label}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/10 pt-4 grid grid-cols-2 gap-4">
              <div className="rounded-lg border border-white/10 bg-[#11151B] p-3.5">
                <div className="text-xs text-slate-400">Left Analog Stick</div>
                <div className="mt-1 text-sm text-white font-mono-tabular">
                  X: {(gamepad.axes[0] ?? 0).toFixed(2)} · Y: {(gamepad.axes[1] ?? 0).toFixed(2)}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-[#11151B] p-3.5">
                <div className="text-xs text-slate-400">Right Analog Stick</div>
                <div className="mt-1 text-sm text-white font-mono-tabular">
                  X: {(gamepad.axes[2] ?? 0).toFixed(2)} · Y: {(gamepad.axes[3] ?? 0).toFixed(2)}
                </div>
              </div>
            </div>
          </section>

          {/* Right: Controller Behavior & Shortcuts */}
          <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
            <h2 className="font-display text-xl font-bold text-white">Controller Behavior</h2>

            <div className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  In-Game Quick Menu Shortcut Chord
                </span>
                <select
                  data-focusable="true"
                  value={prefs.menuChord}
                  onChange={(e) => updatePref('menuChord', e.target.value as MenuChord)}
                  className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
                >
                  <option value="view_menu">Hold View + Menu (320ms)</option>
                  <option value="l3_r3">Hold L3 + R3 (Click both sticks)</option>
                  <option value="lb_rb_menu">Hold LB + RB + Menu</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-300">
                  Local SRAM Auto-Cache Interval
                </span>
                <select
                  data-focusable="true"
                  value={prefs.autoSaveIntervalSec}
                  onChange={(e) => updatePref('autoSaveIntervalSec', Number(e.target.value))}
                  className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
                >
                  <option value={30}>Every 30 seconds</option>
                  <option value={60}>Every 60 seconds</option>
                  <option value={0}>Manual / On pause &amp; exit only</option>
                </select>
              </label>

              <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11151B] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-white">Map Left Analog Stick to D-Pad</div>
                  <div className="text-xs text-slate-400">
                    Useful for 8-bit and 16-bit systems without native analog sticks
                  </div>
                </div>
                <input
                  type="checkbox"
                  data-focusable="true"
                  checked={prefs.analogToDpad}
                  onChange={(e) => updatePref('analogToDpad', e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>

              <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11151B] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-white">Controller Rumble</div>
                  <div className="text-xs text-slate-400">
                    Enable force-feedback vibration for supported cores (PS1, N64, GBA)
                  </div>
                </div>
                <input
                  type="checkbox"
                  data-focusable="true"
                  checked={prefs.rumbleEnabled}
                  onChange={(e) => updatePref('rumbleEnabled', e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>
          </section>
        </div>

        {/* Xbox Controller Button Remapping */}
        <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-white">
                Xbox Controller Button Mapping
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Choose a Nintendo or Xbox face-button preset, or click any RetroPad button to press
                a new button on your controller (or pick from the dropdown). Synced across devices.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-focusable="true"
                onClick={() =>
                  updatePref('gamepadBindings', { ...NINTENDO_GAMEPAD_BINDINGS })
                }
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  isNintendoPreset
                    ? 'border-emerald-500 bg-[#107C10] text-white'
                    : 'border-white/15 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                }`}
              >
                Nintendo Layout (Xbox B=A, A=B)
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() =>
                  updatePref('gamepadBindings', { ...XBOX_GAMEPAD_BINDINGS })
                }
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  isXboxPreset
                    ? 'border-emerald-500 bg-[#107C10] text-white'
                    : 'border-white/15 bg-[#1D232E] text-slate-200 hover:bg-[#252D3B]'
                }`}
              >
                Xbox Layout (Xbox A=A, B=B)
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {GAMEPAD_REMAP_ROWS.map((row) => {
              const isCapturing = capturingPadKey === row.key;
              const currentIndex = prefs.gamepadBindings[row.key];
              return (
                <div
                  key={row.key}
                  className={`rounded-lg border p-3 space-y-2 ${
                    isCapturing
                      ? 'border-emerald-400 bg-emerald-500/15'
                      : 'border-white/10 bg-[#11151B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-300 truncate">
                      {row.label}
                    </span>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => setCapturingPadKey(isCapturing ? null : row.key)}
                      className={`rounded px-2 py-0.5 text-xs font-mono-tabular ${
                        isCapturing
                          ? 'bg-emerald-500 text-white font-semibold'
                          : 'bg-[#1D232E] text-emerald-300 hover:bg-[#252D3B]'
                      }`}
                    >
                      {isCapturing ? 'Press btn...' : formatGamepadButtonLabel(currentIndex)}
                    </button>
                  </div>
                  <select
                    data-focusable="true"
                    aria-label={`Map ${row.label}`}
                    value={currentIndex}
                    onChange={(e) =>
                      onPrefsChange({
                        ...prefs,
                        gamepadBindings: {
                          ...prefs.gamepadBindings,
                          [row.key]: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full rounded-md border border-white/10 bg-[#171C24] px-2 py-1 text-xs text-slate-200"
                  >
                    {GAMEPAD_DROPDOWN_INDICES.map((idx) => (
                      <option key={idx} value={idx}>
                        {XBOX_BUTTON_NAMES[idx]}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </section>

        {/* Xbox Edge Console Tips */}
        <section className="rounded-xl border border-white/10 bg-[#171C24] px-6 py-4">
          <div className="grid gap-4 md:grid-cols-3 text-xs text-slate-400 leading-relaxed">
            <div>
              <div className="font-semibold text-slate-200 mb-1">Full 1080p Edge-to-Edge</div>
              Disable <span className="text-slate-200">Apps can add a border</span> under Xbox
              Settings &gt; General &gt; TV &amp; display options &gt; Video fidelity &amp; overscan,
              and keep Edge zoom at 100%.
            </div>
            <div>
              <div className="font-semibold text-slate-200 mb-1">Game Controls Mode</div>
              Hold the <span className="text-slate-200">Menu</span> button on your controller to
              switch Edge between native game controls and the browser cursor. Press View to toggle
              Edge fullscreen.
            </div>
            <div>
              <div className="font-semibold text-slate-200 mb-1">Xbox Edge Safeguards</div>
              B-button back-navigation is guarded in-game (opens Quick Menu), screen Wake Lock stays
              active, and SRAM flushes immediately if you press the Xbox Guide button.
            </div>
          </div>
        </section>
      </div>
    );
  }

  // --- SECTION 2: KEYBOARD & DESKTOP HOTKEYS ---
  if (section === 'keyboard') {
    return (
      <div className="space-y-6">
        <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Keyboard className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  RetroPad Keyboard Controls
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Click any button below and press a key to remap. Works on Desktop browsers and USB
                  keyboards plugged into Xbox, and syncs across all signed-in devices.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-focusable="true"
                onClick={() =>
                  updatePref('keyboardBindings', { ...DEFAULT_KEYBOARD_BINDINGS })
                }
                className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
              >
                Arrows + ZXAS
              </button>
              <button
                type="button"
                data-focusable="true"
                onClick={() =>
                  updatePref('keyboardBindings', { ...WASD_KEYBOARD_BINDINGS })
                }
                className="rounded-lg border border-white/15 bg-[#1D232E] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B]"
              >
                WASD + IJKL
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {KEYBOARD_RETROPAD_ROWS.map((row) => {
              const isCapturing = capturingKey === row.key;
              const boundValue = prefs.keyboardBindings[row.key];
              return (
                <button
                  key={row.key}
                  type="button"
                  data-focusable="true"
                  onClick={() => setCapturingKey(isCapturing ? null : row.key)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    isCapturing
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-[#11151B] hover:bg-[#1D232E]'
                  }`}
                >
                  <span className="text-xs text-slate-400 truncate">{row.label}</span>
                  <span className="text-xs font-semibold font-mono-tabular text-white shrink-0">
                    {isCapturing ? 'Press key...' : formatRetroArchKeyLabel(boundValue)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Desktop Gameplay Hotkeys */}
        <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              Desktop Gameplay Hotkeys
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              In-game shortcuts for quick saves, speed, mute, and fullscreen. Fast-Forward and
              Save/Load State hotkeys automatically lock out when RetroAchievements Hardcore Mode is
              active.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {KEYBOARD_HOTKEY_ROWS.map((row) => {
              const isCapturing = capturingKey === row.key;
              const boundValue = prefs.keyboardBindings[row.key];
              return (
                <button
                  key={row.key}
                  type="button"
                  data-focusable="true"
                  onClick={() => setCapturingKey(isCapturing ? null : row.key)}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    isCapturing
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-[#11151B] hover:bg-[#1D232E]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{row.label}</div>
                    {row.hardcoreNote && (
                      <div className="text-xs text-slate-500">{row.hardcoreNote}</div>
                    )}
                  </div>
                  <span className="text-xs font-semibold font-mono-tabular text-emerald-300 shrink-0">
                    {isCapturing ? 'Press key...' : formatRetroArchKeyLabel(boundValue)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/10 pt-3 text-xs text-slate-400">
            Desktop launcher shortcuts: <span className="text-slate-200 font-mono-tabular">Alt+1</span>–
            <span className="text-slate-200 font-mono-tabular">Alt+5</span> switch tabs ·{' '}
            <span className="text-slate-200 font-mono-tabular">Esc</span> goes back in Drive or
            toggles the in-game Quick Menu.
          </div>
        </section>
      </div>
    );
  }

  // --- SECTION 3: CLOUD SYNC & DEVICE HARDWARE LIMITS ---
  const cloudLibraryCount = loadCloudLibrary().length;
  const cloudSavesCount = loadCloudSavePointers().length;
  const isXbox = isXboxEdgeBrowser();
  const metaParts: string[] = [
    accessToken ? 'Auto-syncs profile when signed in' : 'Offline — reconnect Drive to sync',
  ];
  if (syncMeta.lastSyncedAt) {
    metaParts.push(`Last Drive sync ${formatRelativeTime(syncMeta.lastSyncedAt)}`);
  } else {
    metaParts.push('Not synced to Drive yet');
  }
  metaParts.push(
    `${Math.max(cachedRomCount, cloudLibraryCount)} games · ${installedCoreCount} cores · ${cloudSavesCount} cloud saves`
  );
  if (conflictCount > 0) {
    metaParts.push(`${conflictCount} save conflict${conflictCount === 1 ? '' : 's'}`);
  }
  if (pinnedRom) metaParts.push(`ROM folder: ${pinnedRom.name}`);
  if (pinnedSaves) metaParts.push(`Saves folder: ${pinnedSaves.name}`);
  if (pinnedBios) metaParts.push(`BIOS folder: ${pinnedBios.name}`);

  return (
    <div className="space-y-6">
      {/* Device-Local Hardware Limits (Never Overwritten by Cloud Sync) */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
        <div className="flex items-start gap-3">
          <Cpu className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              This Device Hardware Limits{' '}
              <span className="text-xs font-mono-tabular font-normal text-slate-400">
                ({isXbox ? 'Xbox Edge detected' : 'Desktop browser detected'} · Device-local only)
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Memory, cache budget, and core caching mode stay local to this device and are never
              overwritten when syncing your cloud profile between Xbox Edge and Desktop.
            </p>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Local Cache Budget</span>
            <select
              data-focusable="true"
              value={prefs.cacheLimitMb}
              onChange={(e) =>
                updatePref('cacheLimitMb', Number(e.target.value), { skipDriveSync: true })
              }
              className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
            >
              <option value={256}>256 MB (Strict)</option>
              <option value={512}>512 MB (Xbox One Recommended)</option>
              <option value={1024}>1024 MB (Expanded)</option>
              <option value={2048}>2048 MB (Desktop Recommended)</option>
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-300">Libretro Core Loading Mode</span>
            <select
              data-focusable="true"
              value={prefs.coreLoadingMode}
              onChange={(e) =>
                updatePref('coreLoadingMode', e.target.value as CoreLoadingMode, {
                  skipDriveSync: true,
                })
              }
              className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="cache">Save Locally in IndexedDB (Fast offline launch)</option>
              <option value="dynamic">Dynamic RAM-Only (Saves browser storage)</option>
            </select>
          </label>
        </div>

        <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11151B] px-4 py-3 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-white">Low-Memory Mode</div>
            <div className="text-xs text-slate-400">
              Disables save state thumbnails and badge bitmaps to stay safely inside Xbox One Edge
              RAM limits (auto-enabled on Xbox, auto-off on Desktop).
            </div>
          </div>
          <input
            type="checkbox"
            data-focusable="true"
            checked={prefs.lowMemoryMode}
            onChange={(e) =>
              updatePref('lowMemoryMode', e.target.checked, { skipDriveSync: true })
            }
            className="h-4 w-4 accent-emerald-500"
          />
        </label>
      </section>

      {/* Cross-Device Cloud Profile Sync */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-white">
              Cross-Device Cloud Profile Sync
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Syncs controller &amp; keyboard bindings, per-system video defaults, pinned Drive
              folders, recently played &amp; favorite games (with removal tracking), installed
              Libretro cores, and battery saves across Xbox Edge and Desktop. Passwords and tokens
              are never uploaded.
            </p>
            <p className="mt-1.5 text-xs text-slate-500 font-mono-tabular">
              {metaParts.join(' · ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              data-focusable="true"
              disabled={busyAction !== null}
              onClick={() => (accessToken ? setConfirmDriveSave(true) : onReconnectDrive())}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
            >
              <CloudUpload className="h-4 w-4" />
              {busyAction === 'save-drive'
                ? 'Syncing...'
                : accessToken
                  ? 'Push Full Profile'
                  : 'Reconnect to Push'}
            </button>

            <button
              type="button"
              data-focusable="true"
              disabled={busyAction !== null}
              onClick={() => void handleLoadFromDrive()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap"
            >
              <CloudDownload className="h-4 w-4" />
              {busyAction === 'load-drive'
                ? 'Pulling...'
                : accessToken
                  ? 'Pull Full Profile'
                  : 'Reconnect to Pull'}
            </button>

            <button
              type="button"
              data-focusable="true"
              onClick={() => void handleExportLocal()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Export JSON
            </button>

            <input
              ref={configFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                void handleImportLocal(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              data-focusable="true"
              onClick={() => configFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Import JSON
            </button>

            <button
              type="button"
              data-focusable="true"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:text-red-300 hover:bg-[#252D3B] whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Defaults
            </button>
          </div>
        </div>

        {syncStatusLine && (
          <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-200 font-mono-tabular">
            {syncStatusLine}
          </div>
        )}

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
      </section>

      <ConfirmDialog
        open={confirmDriveSave}
        title={
          syncMeta.driveFileId
            ? `Push full XRetroDeck profile to Google Drive?`
            : `Save full XRetroDeck profile to Google Drive?`
        }
        description="This syncs your settings, controller/keyboard bindings, per-system video defaults, pinned folders, library/favorites, installed cores, and unsynced battery saves to Google Drive. Any saves flagged with conflicts are skipped until resolved."
        details={[
          `Library & Cores: ${Math.max(cachedRomCount, cloudLibraryCount)} games · ${installedCoreCount} installed cores`,
          `Battery Saves: ${cloudSavesCount} cloud-linked${pendingBatterySaveCount > 0 ? ` · ${pendingBatterySaveCount} pending upload` : ' · All up to date'}${conflictCount > 0 ? ` · ${conflictCount} conflict skipped` : ''}`,
          `Device Limits (kept local on each device): ${prefs.cacheLimitMb} MB · ${prefs.lowMemoryMode ? 'Low-Memory ON' : 'Low-Memory OFF'}`,
        ]}
        confirmLabel="Push Profile to Drive"
        busy={busyAction === 'save-drive'}
        onCancel={() => setConfirmDriveSave(false)}
        onConfirm={() => void handleConfirmSaveToDrive()}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset XRetroDeck settings to defaults?"
        description="This restores default controller mappings, keyboard bindings, video, memory, core loading, and cache budget settings for this device. Cached ROMs, saves, BIOS files, and pinned Drive folders are kept."
        confirmLabel="Reset Defaults"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleConfirmResetDefaults}
      />
    </div>
  );
}
