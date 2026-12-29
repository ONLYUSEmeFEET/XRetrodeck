import { useRef, useState } from 'react';
import { CloudDownload, CloudUpload, Download, Gamepad2, RotateCcw, Upload, Volume2, VolumeX } from 'lucide-react';
import type { GamepadStatus } from '../hooks/useGamepadNavigation';
import { formatRelativeTime } from '../lib/cores';
import {
  CONFIG_FILE_NAME,
  downloadDriveConfig,
  findConfigInDrive,
  uploadConfigToDrive,
} from '../lib/drive';
import {
  DEFAULT_PREFERENCES,
  applyAppConfig,
  exportAppConfig,
  loadConfigSyncMeta,
  loadPinnedBiosFolder,
  loadPinnedFolder,
  loadPinnedSavesFolder,
  parseAppConfig,
  saveConfigSyncMeta,
} from '../lib/preferences';
import type { ControllerPreferences, MenuChord } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface ControllerViewProps {
  accessToken: string;
  gamepad: GamepadStatus;
  prefs: ControllerPreferences;
  onPrefsChange: (next: ControllerPreferences, options?: { skipDriveSync?: boolean }) => void;
  onAuthExpired: () => void;
}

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

export function ControllerView({
  accessToken,
  gamepad,
  prefs,
  onPrefsChange,
  onAuthExpired,
}: ControllerViewProps) {
  const pressedSet = new Set(gamepad.buttonsPressed);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');
  const [busyAction, setBusyAction] = useState<'save-drive' | 'load-drive' | null>(null);
  const [confirmDriveSave, setConfirmDriveSave] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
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
    value: ControllerPreferences[K]
  ) => {
    onPrefsChange({ ...prefs, [key]: value });
  };

  const refreshLocalMeta = () => {
    setSyncMeta(loadConfigSyncMeta());
    setPinnedRom(loadPinnedFolder());
    setPinnedSaves(loadPinnedSavesFolder());
    setPinnedBios(loadPinnedBiosFolder());
  };

  const handleExportLocal = () => {
    try {
      const snapshot = exportAppConfig(prefs);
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
      showNotice(`Saved ${CONFIG_FILE_NAME} locally.`);
    } catch (err: any) {
      showNotice(err?.message || 'Failed to export configuration file.', 'error');
    }
  };

  const handleImportLocal = async (file: File | null) => {
    if (!file) return;
    if (file.size > 256 * 1024) {
      showNotice('Configuration file is too large (max 256 KB).', 'error');
      return;
    }
    try {
      const text = await file.text();
      const config = parseAppConfig(text);
      const nextPrefs = applyAppConfig(config);
      onPrefsChange(nextPrefs);
      refreshLocalMeta();
      showNotice(`Loaded configuration from ${file.name}.`);
    } catch (err: any) {
      showNotice(err?.message || 'Could not load configuration file.', 'error');
    }
  };

  const handleConfirmSaveToDrive = async () => {
    setBusyAction('save-drive');
    try {
      const snapshot = exportAppConfig(prefs);
      const json = JSON.stringify(snapshot, null, 2);
      const meta = loadConfigSyncMeta();
      let existingId = meta.driveFileId;
      if (!existingId) {
        const found = await findConfigInDrive(accessToken);
        existingId = found?.id;
      }
      const uploaded = await uploadConfigToDrive(
        accessToken,
        json,
        existingId,
        loadPinnedSavesFolder()?.id
      );
      const nextMeta = {
        driveFileId: uploaded.id,
        lastSyncedAt: Date.now(),
        lastUpdatedAt: snapshot.updatedAt,
      };
      saveConfigSyncMeta(nextMeta);
      setSyncMeta(nextMeta);
      setConfirmDriveSave(false);
      showNotice(`Saved ${CONFIG_FILE_NAME} to your XRetroDeck Saves folder in Google Drive.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        setConfirmDriveSave(false);
        onAuthExpired();
        return;
      }
      showNotice(err?.message || 'Failed to save configuration to Google Drive.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleLoadFromDrive = async () => {
    setBusyAction('load-drive');
    try {
      const meta = loadConfigSyncMeta();
      let fileId = meta.driveFileId;
      let fileModified: string | undefined;
      if (!fileId) {
        const found = await findConfigInDrive(accessToken);
        if (!found) {
          showNotice(`No ${CONFIG_FILE_NAME} backup found in Google Drive yet.`, 'error');
          return;
        }
        fileId = found.id;
        fileModified = found.modifiedTime;
      }
      const rawJson = await downloadDriveConfig(accessToken, fileId);
      const config = parseAppConfig(rawJson);
      const nextPrefs = applyAppConfig(config);
      const nextMeta = {
        driveFileId: fileId,
        lastSyncedAt: Date.now(),
        lastUpdatedAt: config.updatedAt,
      };
      saveConfigSyncMeta(nextMeta);
      onPrefsChange(nextPrefs, { skipDriveSync: true });
      refreshLocalMeta();
      const when = fileModified ? ` (${formatRelativeTime(fileModified)})` : '';
      showNotice(`Loaded XRetroDeck configuration from Google Drive${when}.`);
    } catch (err: any) {
      if (err?.name === 'DriveAuthError') {
        onAuthExpired();
        return;
      }
      showNotice(err?.message || 'Failed to load configuration from Google Drive.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmResetDefaults = () => {
    const next = { ...DEFAULT_PREFERENCES };
    onPrefsChange(next);
    setConfirmReset(false);
    refreshLocalMeta();
    showNotice('Restored default XRetroDeck settings locally (pinned Drive folders kept).');
  };

  const metaParts: string[] = ['Auto-saved locally'];
  if (syncMeta.lastSyncedAt) {
    metaParts.push(`Last Drive sync ${formatRelativeTime(syncMeta.lastSyncedAt)}`);
  } else {
    metaParts.push('Not synced to Drive yet');
  }
  if (pinnedRom) metaParts.push(`ROM folder: ${pinnedRom.name}`);
  if (pinnedSaves) metaParts.push(`Saves folder: ${pinnedSaves.name}`);
  if (pinnedBios) metaParts.push(`BIOS folder: ${pinnedBios.name}`);

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Left: Live Xbox Controller Tester */}
        <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Xbox Controller Input</h1>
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
            <h2 className="text-xs font-semibold text-slate-300">Live Button Readout</h2>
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

          <div className="border-t border-white/10 pt-4 space-y-2 text-xs text-slate-300 leading-relaxed">
            <h2 className="font-semibold text-white">Xbox One Edge Browser Setup</h2>
            <p className="text-slate-400">
              1. Press the <span className="text-slate-200 font-medium">Menu</span> button on your
              Xbox controller inside Edge and choose{' '}
              <span className="text-slate-200 font-medium">Use game controls</span> so D-Pad and B
              inputs go directly to RetroArch instead of navigating Edge tabs.
            </p>
            <p className="text-slate-400">
              2. Standard Xbox buttons automatically map to RetroPad (A/B/X/Y, LB/RB, LT/RT, Start,
              Select).
            </p>
          </div>
        </section>

        {/* Right: RetroArch & Controller Preferences */}
        <section className="lg:col-span-6 rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-5">
          <h2 className="font-display text-xl font-bold text-white">RetroArch Preferences</h2>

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
                <option value={0}>Manual / On pause & exit only</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Default Video Aspect Ratio</span>
              <select
                data-focusable="true"
                value={prefs.defaultAspectRatio}
                onChange={(e) =>
                  updatePref('defaultAspectRatio', e.target.value as '4:3' | '16:9' | 'integer')
                }
                className="w-full rounded-lg border border-white/15 bg-[#11151B] px-3.5 py-2.5 text-sm text-white"
              >
                <option value="4:3">4:3 Classic Console</option>
                <option value="16:9">16:9 Widescreen Stretch</option>
                <option value="integer">Integer / Sharp Fit</option>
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
                <div className="text-sm font-medium text-white">Low-Memory Mode (Xbox One Edge)</div>
                <div className="text-xs text-slate-400">
                  Disables save state thumbnails, achievement badge bitmaps, and shaders to stay
                  within console browser RAM limits
                </div>
              </div>
              <input
                type="checkbox"
                data-focusable="true"
                checked={prefs.lowMemoryMode}
                onChange={(e) => updatePref('lowMemoryMode', e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-white/10 bg-[#11151B] px-4 py-3 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-white">CRT Scanline Overlay</div>
                <div className="text-xs text-slate-400">
                  Lightweight CSS scanlines with zero WebGL shader overhead on Xbox Edge
                </div>
              </div>
              <input
                type="checkbox"
                data-focusable="true"
                checked={prefs.shaderPreset === 'crt' || prefs.crtShaderEnabled}
                onChange={(e) =>
                  onPrefsChange({
                    ...prefs,
                    crtShaderEnabled: e.target.checked,
                    shaderPreset: e.target.checked ? 'crt' : 'none',
                  })
                }
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <div className="rounded-lg border border-white/10 bg-[#11151B] px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  {prefs.audioMuted || prefs.audioVolume === 0 ? (
                    <VolumeX className="h-4 w-4 text-slate-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 text-emerald-400" />
                  )}
                  <label htmlFor="settings-audio-volume" className="text-sm font-medium text-white">
                    Master Audio Volume
                  </label>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-mono-tabular text-slate-300">
                    {prefs.audioMuted ? 'Muted' : `${prefs.audioVolume}%`}
                  </span>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={() => updatePref('audioMuted', !prefs.audioMuted)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                      prefs.audioMuted
                        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                        : 'border-white/15 bg-[#1D232E] text-slate-300 hover:bg-[#252D3B]'
                    }`}
                  >
                    {prefs.audioMuted ? 'Unmute' : 'Mute'}
                  </button>
                </div>
              </div>
              <input
                id="settings-audio-volume"
                type="range"
                data-focusable="true"
                min={0}
                max={100}
                step={5}
                value={prefs.audioMuted ? 0 : prefs.audioVolume}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onPrefsChange({
                    ...prefs,
                    audioVolume: val,
                    audioMuted: val === 0,
                  });
                }}
                className="xrd-slider w-full"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Xbox Edge Console Setup */}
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

      {/* App Configuration Backup & Sync */}
      <section className="rounded-xl border border-white/10 bg-[#171C24] p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-white">
              App Configuration Backup & Sync
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Saves your controller mappings, video/memory settings, core loading mode, cache
              budget, RetroAchievements username/mode, and pinned Drive ROM, Saves, and BIOS
              folders. Passwords and sign-in tokens are never included.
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
              onClick={() => setConfirmDriveSave(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#107C10] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#169C16] disabled:opacity-50 whitespace-nowrap"
            >
              <CloudUpload className="h-4 w-4" />
              {busyAction === 'save-drive' ? 'Saving...' : 'Save to Drive'}
            </button>

            <button
              type="button"
              data-focusable="true"
              disabled={busyAction !== null}
              onClick={() => void handleLoadFromDrive()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#1D232E] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-[#252D3B] disabled:opacity-50 whitespace-nowrap"
            >
              <CloudDownload className="h-4 w-4" />
              {busyAction === 'load-drive' ? 'Loading...' : 'Load from Drive'}
            </button>

            <button
              type="button"
              data-focusable="true"
              onClick={handleExportLocal}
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
            ? `Update ${CONFIG_FILE_NAME} in Google Drive?`
            : `Save ${CONFIG_FILE_NAME} to Google Drive?`
        }
        description="This writes your XRetroDeck preferences and pinned Drive folder shortcuts to your XRetroDeck Saves folder in Google Drive. Passwords and tokens are never uploaded."
        details={[
          `Core loading: ${prefs.coreLoadingMode === 'cache' ? 'Save Locally' : 'Dynamic (RAM Only)'}`,
          `Cache budget: ${prefs.cacheLimitMb} MB · Low-Memory: ${prefs.lowMemoryMode ? 'On' : 'Off'}`,
          `Auto-sync saves: ${prefs.autoSyncDrive ? 'Enabled' : 'Off'} · Aspect ratio: ${prefs.defaultAspectRatio}`,
        ]}
        confirmLabel={syncMeta.driveFileId ? 'Update on Drive' : 'Save to Drive'}
        busy={busyAction === 'save-drive'}
        onCancel={() => setConfirmDriveSave(false)}
        onConfirm={() => void handleConfirmSaveToDrive()}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset XRetroDeck settings to defaults?"
        description="This restores default controller chords, video, memory, core loading, and cache budget settings locally. Your cached ROMs, saves, BIOS files, and pinned Drive folders are kept."
        confirmLabel="Reset Defaults"
        danger
        onCancel={() => setConfirmReset(false)}
        onConfirm={handleConfirmResetDefaults}
      />
    </div>
  );
}
