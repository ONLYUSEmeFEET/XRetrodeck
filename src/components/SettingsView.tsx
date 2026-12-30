import { Cloud, Cpu, Gamepad2, Keyboard, Sparkles } from 'lucide-react';
import type { GamepadStatus } from '../hooks/useGamepadNavigation';
import type {
  CachedCoreSummary,
  ControllerPreferences,
  SettingsSubTab,
} from '../types';
import { ControllerView } from './ControllerView';
import { VideoAndShadersView } from './VideoAndShadersView';
import { CoreDownloaderView } from './CoreDownloaderView';

interface SettingsViewProps {
  subTab: SettingsSubTab;
  onSelectSubTab: (tab: SettingsSubTab) => void;
  accessToken: string | null;
  gamepad: GamepadStatus;
  prefs: ControllerPreferences;
  installedCores: CachedCoreSummary[];
  cacheBytes: number;
  cachedRomCount: number;
  pendingBatterySaveCount: number;
  conflictCount: number;
  onPrefsChange: (next: ControllerPreferences, options?: { skipDriveSync?: boolean }) => void;
  onRefreshCache: () => Promise<void>;
  onCacheMutated: () => Promise<void>;
  onSyncLibraryState: () => void;
  onAuthExpired: () => void;
  onReconnectDrive: () => void;
}

const SETTINGS_SUBTABS: {
  id: SettingsSubTab;
  label: string;
  icon: typeof Gamepad2;
}[] = [
  { id: 'controller', label: 'Controller', icon: Gamepad2 },
  { id: 'keyboard', label: 'Keyboard & Hotkeys', icon: Keyboard },
  { id: 'video', label: 'Video & Shaders', icon: Sparkles },
  { id: 'cores', label: 'Cores', icon: Cpu },
  { id: 'sync', label: 'Cloud Sync & Device', icon: Cloud },
];

export function SettingsView({
  subTab,
  onSelectSubTab,
  accessToken,
  gamepad,
  prefs,
  installedCores,
  cacheBytes,
  cachedRomCount,
  pendingBatterySaveCount,
  conflictCount,
  onPrefsChange,
  onRefreshCache,
  onCacheMutated,
  onSyncLibraryState,
  onAuthExpired,
  onReconnectDrive,
}: SettingsViewProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">Settings</h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Xbox controller &amp; keyboard mappings, per-system video presets, nightly Libretro
            cores, and cross-device cloud sync.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-lg border border-white/10 bg-[#171C24] p-1"
        >
          {SETTINGS_SUBTABS.map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-focusable="true"
                onClick={() => onSelectSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-[#107C10] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {(subTab === 'controller' || subTab === 'keyboard' || subTab === 'sync') && (
        <ControllerView
          section={subTab}
          accessToken={accessToken}
          gamepad={gamepad}
          prefs={prefs}
          installedCoreCount={installedCores.length}
          cachedRomCount={cachedRomCount}
          pendingBatterySaveCount={pendingBatterySaveCount}
          conflictCount={conflictCount}
          onPrefsChange={onPrefsChange}
          onRefreshCache={onRefreshCache}
          onSyncLibraryState={onSyncLibraryState}
          onAuthExpired={onAuthExpired}
          onReconnectDrive={onReconnectDrive}
        />
      )}

      {subTab === 'video' && (
        <VideoAndShadersView prefs={prefs} onPrefsChange={onPrefsChange} />
      )}

      {subTab === 'cores' && (
        <CoreDownloaderView
          prefs={prefs}
          onPrefsChange={onPrefsChange}
          installedCores={installedCores}
          cacheBytes={cacheBytes}
          onRefreshCache={onCacheMutated}
        />
      )}
    </div>
  );
}
