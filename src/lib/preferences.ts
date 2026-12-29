import type {
  AppConfigSnapshot,
  ConfigSyncMeta,
  ControllerPreferences,
  CoreLoadingMode,
  DriveBreadcrumb,
  MenuChord,
  ShaderPreset,
} from '../types';

const PREFS_KEY = 'xbox_retrodeck_prefs_v1';
const PINNED_FOLDER_KEY = 'xbox_retrodeck_pinned_folder_v1';
const PINNED_SAVES_FOLDER_KEY = 'xbox_retrodeck_pinned_saves_folder_v1';
const PINNED_BIOS_FOLDER_KEY = 'xbox_retrodeck_pinned_bios_folder_v1';
const CONFIG_SYNC_META_KEY = 'xbox_retrodeck_config_meta_v1';

const VALID_MENU_CHORDS: MenuChord[] = ['view_menu', 'l3_r3', 'lb_rb_menu'];
const VALID_ASPECT_RATIOS: Array<'4:3' | '16:9' | 'integer'> = ['4:3', '16:9', 'integer'];
const VALID_CORE_MODES: CoreLoadingMode[] = ['cache', 'dynamic'];
const VALID_SHADER_PRESETS: ShaderPreset[] = [
  'none',
  'crt',
  'lcd',
  'sharp_bilinear',
  'warm_phosphor',
  'mono_gb',
];
const VALID_AUTOSAVE_INTERVALS = [0, 30, 60];
const VALID_CACHE_LIMITS = [256, 512, 1024, 2048];

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export const DEFAULT_PREFERENCES: ControllerPreferences = {
  menuChord: 'view_menu',
  analogToDpad: true,
  rumbleEnabled: true,
  autoSaveIntervalSec: 30,
  autoSyncDrive: false,
  defaultAspectRatio: '4:3',
  crtShaderEnabled: false,
  shaderPreset: 'none',
  shaderIntensity: 45,
  videoSmooth: false,
  brightness: 100,
  contrast: 100,
  audioVolume: 80,
  audioMuted: false,
  lowMemoryMode: true,
  coreLoadingMode: 'cache',
  cacheLimitMb: 512,
  raEnabled: false,
  raHardcore: true,
  raUsername: '',
};

function sanitizeBreadcrumb(raw: unknown): DriveBreadcrumb | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) return null;
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) return null;
  return {
    id: candidate.id.trim().slice(0, 200),
    name: candidate.name.trim().slice(0, 200),
  };
}

export function sanitizePreferences(raw: unknown): ControllerPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFERENCES };
  const input = raw as Record<string, unknown>;
  const menuChord = VALID_MENU_CHORDS.includes(input.menuChord as MenuChord)
    ? (input.menuChord as MenuChord)
    : DEFAULT_PREFERENCES.menuChord;
  const defaultAspectRatio = VALID_ASPECT_RATIOS.includes(
    input.defaultAspectRatio as '4:3' | '16:9' | 'integer'
  )
    ? (input.defaultAspectRatio as '4:3' | '16:9' | 'integer')
    : DEFAULT_PREFERENCES.defaultAspectRatio;
  const coreLoadingMode = VALID_CORE_MODES.includes(input.coreLoadingMode as CoreLoadingMode)
    ? (input.coreLoadingMode as CoreLoadingMode)
    : DEFAULT_PREFERENCES.coreLoadingMode;
  const autoSaveNum = Number(input.autoSaveIntervalSec);
  const autoSaveIntervalSec = VALID_AUTOSAVE_INTERVALS.includes(autoSaveNum)
    ? autoSaveNum
    : DEFAULT_PREFERENCES.autoSaveIntervalSec;
  const cacheLimitNum = Number(input.cacheLimitMb);
  const cacheLimitMb = VALID_CACHE_LIMITS.includes(cacheLimitNum)
    ? cacheLimitNum
    : DEFAULT_PREFERENCES.cacheLimitMb;
  const raUsername =
    typeof input.raUsername === 'string' ? input.raUsername.trim().slice(0, 64) : '';

  const legacyCrt =
    typeof input.crtShaderEnabled === 'boolean'
      ? input.crtShaderEnabled
      : DEFAULT_PREFERENCES.crtShaderEnabled;
  const shaderPreset: ShaderPreset = VALID_SHADER_PRESETS.includes(
    input.shaderPreset as ShaderPreset
  )
    ? (input.shaderPreset as ShaderPreset)
    : legacyCrt
      ? 'crt'
      : 'none';

  return {
    menuChord,
    analogToDpad:
      typeof input.analogToDpad === 'boolean'
        ? input.analogToDpad
        : DEFAULT_PREFERENCES.analogToDpad,
    rumbleEnabled:
      typeof input.rumbleEnabled === 'boolean'
        ? input.rumbleEnabled
        : DEFAULT_PREFERENCES.rumbleEnabled,
    autoSaveIntervalSec,
    autoSyncDrive:
      typeof input.autoSyncDrive === 'boolean'
        ? input.autoSyncDrive
        : DEFAULT_PREFERENCES.autoSyncDrive,
    defaultAspectRatio,
    crtShaderEnabled: shaderPreset === 'crt' || shaderPreset === 'warm_phosphor',
    shaderPreset,
    shaderIntensity: clampNum(input.shaderIntensity, 0, 100, DEFAULT_PREFERENCES.shaderIntensity),
    videoSmooth:
      typeof input.videoSmooth === 'boolean' ? input.videoSmooth : DEFAULT_PREFERENCES.videoSmooth,
    brightness: clampNum(input.brightness, 50, 150, DEFAULT_PREFERENCES.brightness),
    contrast: clampNum(input.contrast, 50, 150, DEFAULT_PREFERENCES.contrast),
    audioVolume: clampNum(input.audioVolume, 0, 100, DEFAULT_PREFERENCES.audioVolume),
    audioMuted:
      typeof input.audioMuted === 'boolean' ? input.audioMuted : DEFAULT_PREFERENCES.audioMuted,
    lowMemoryMode:
      typeof input.lowMemoryMode === 'boolean'
        ? input.lowMemoryMode
        : DEFAULT_PREFERENCES.lowMemoryMode,
    coreLoadingMode,
    cacheLimitMb,
    raEnabled:
      typeof input.raEnabled === 'boolean' ? input.raEnabled : DEFAULT_PREFERENCES.raEnabled,
    raHardcore:
      typeof input.raHardcore === 'boolean' ? input.raHardcore : DEFAULT_PREFERENCES.raHardcore,
    raUsername,
  };
}

export function loadConfigSyncMeta(): ConfigSyncMeta {
  try {
    const raw = localStorage.getItem(CONFIG_SYNC_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      driveFileId: typeof parsed.driveFileId === 'string' ? parsed.driveFileId : undefined,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
          ? parsed.lastSyncedAt
          : undefined,
      lastUpdatedAt:
        typeof parsed.lastUpdatedAt === 'number' && Number.isFinite(parsed.lastUpdatedAt)
          ? parsed.lastUpdatedAt
          : undefined,
    };
  } catch {
    return {};
  }
}

export function saveConfigSyncMeta(meta: ConfigSyncMeta): void {
  try {
    localStorage.setItem(CONFIG_SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPreferences(): ControllerPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: ControllerPreferences): void {
  try {
    const sanitized = sanitizePreferences(prefs);
    localStorage.setItem(PREFS_KEY, JSON.stringify(sanitized));
    const meta = loadConfigSyncMeta();
    saveConfigSyncMeta({ ...meta, lastUpdatedAt: Date.now() });
  } catch {
    // ignore storage quota errors
  }
}

export function loadPinnedFolder(): DriveBreadcrumb | null {
  try {
    const raw = localStorage.getItem(PINNED_FOLDER_KEY);
    if (!raw) return null;
    return sanitizeBreadcrumb(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function savePinnedFolder(folder: DriveBreadcrumb | null): void {
  try {
    if (!folder) {
      localStorage.removeItem(PINNED_FOLDER_KEY);
    } else {
      localStorage.setItem(PINNED_FOLDER_KEY, JSON.stringify(folder));
    }
    const meta = loadConfigSyncMeta();
    saveConfigSyncMeta({ ...meta, lastUpdatedAt: Date.now() });
  } catch {
    // ignore
  }
}

export function loadPinnedSavesFolder(): DriveBreadcrumb | null {
  try {
    const raw = localStorage.getItem(PINNED_SAVES_FOLDER_KEY);
    if (!raw) return null;
    return sanitizeBreadcrumb(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function savePinnedSavesFolder(folder: DriveBreadcrumb | null): void {
  try {
    if (!folder) {
      localStorage.removeItem(PINNED_SAVES_FOLDER_KEY);
    } else {
      localStorage.setItem(PINNED_SAVES_FOLDER_KEY, JSON.stringify(folder));
    }
    const meta = loadConfigSyncMeta();
    saveConfigSyncMeta({ ...meta, lastUpdatedAt: Date.now() });
  } catch {
    // ignore
  }
}

export function loadPinnedBiosFolder(): DriveBreadcrumb | null {
  try {
    const raw = localStorage.getItem(PINNED_BIOS_FOLDER_KEY);
    if (!raw) return null;
    return sanitizeBreadcrumb(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function savePinnedBiosFolder(folder: DriveBreadcrumb | null): void {
  try {
    if (!folder) {
      localStorage.removeItem(PINNED_BIOS_FOLDER_KEY);
    } else {
      localStorage.setItem(PINNED_BIOS_FOLDER_KEY, JSON.stringify(folder));
    }
    const meta = loadConfigSyncMeta();
    saveConfigSyncMeta({ ...meta, lastUpdatedAt: Date.now() });
  } catch {
    // ignore
  }
}

export function exportAppConfig(overridePrefs?: ControllerPreferences): AppConfigSnapshot {
  return {
    app: 'xbox-retrodeck',
    version: 1,
    updatedAt: Date.now(),
    preferences: sanitizePreferences(overridePrefs || loadPreferences()),
    pinnedRomFolder: loadPinnedFolder(),
    pinnedSavesFolder: loadPinnedSavesFolder(),
    pinnedBiosFolder: loadPinnedBiosFolder(),
  };
}

export function parseAppConfig(rawText: string): AppConfigSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Configuration file is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Configuration file has an invalid format.');
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.app && obj.app !== 'xbox-retrodeck' && obj.app !== 'xretrodeck') {
    throw new Error('This file is not an XRetroDeck configuration backup.');
  }
  const prefsSource =
    obj.preferences && typeof obj.preferences === 'object' ? obj.preferences : obj;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : Date.now();

  return {
    app: 'xbox-retrodeck',
    version: 1,
    updatedAt,
    preferences: sanitizePreferences(prefsSource),
    pinnedRomFolder: sanitizeBreadcrumb(obj.pinnedRomFolder),
    pinnedSavesFolder: sanitizeBreadcrumb(obj.pinnedSavesFolder),
    pinnedBiosFolder: sanitizeBreadcrumb(obj.pinnedBiosFolder),
  };
}

export function applyAppConfig(config: AppConfigSnapshot): ControllerPreferences {
  const sanitized = sanitizePreferences(config.preferences);
  savePreferences(sanitized);
  savePinnedFolder(config.pinnedRomFolder);
  savePinnedSavesFolder(config.pinnedSavesFolder);
  savePinnedBiosFolder(config.pinnedBiosFolder);
  return sanitized;
}
