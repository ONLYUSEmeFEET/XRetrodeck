import type {
  AppConfigSnapshot,
  CloudLibraryEntry,
  CloudSavePointer,
  ConfigSyncMeta,
  ControllerPreferences,
  CoreLoadingMode,
  CoreSyncEvent,
  DriveBreadcrumb,
  GamepadBindings,
  KeyboardBindings,
  LibretroCoreId,
  MenuChord,
  SaveKind,
  ShaderPreset,
  SystemId,
  SystemVideoOverride,
} from '../types';

const PREFS_KEY = 'xbox_retrodeck_prefs_v1';
const PINNED_FOLDER_KEY = 'xbox_retrodeck_pinned_folder_v1';
const PINNED_SAVES_FOLDER_KEY = 'xbox_retrodeck_pinned_saves_folder_v1';
const PINNED_BIOS_FOLDER_KEY = 'xbox_retrodeck_pinned_bios_folder_v1';
const CONFIG_SYNC_META_KEY = 'xbox_retrodeck_config_meta_v1';
const CLOUD_LIBRARY_KEY = 'xretrodeck_cloud_library_v1';
const CLOUD_SAVES_KEY = 'xretrodeck_cloud_saves_v1';
const CORE_SYNC_EVENTS_KEY = 'xretrodeck_core_sync_events_v1';

const VALID_SYSTEM_IDS: SystemId[] = [
  'nes',
  'snes',
  'gb',
  'gbc',
  'gba',
  'nds',
  'vb',
  'pokemini',
  'gw',
  'genesis',
  'sega32x',
  'sms',
  'gg',
  'sg1000',
  'pce',
  'supergrafx',
  'n64',
  'ps1',
  'ngp',
  'neocd',
  'wswan',
  'lynx',
  'atari2600',
  'atari5200',
  'atari7800',
  'coleco',
  'intellivision',
  'vectrex',
  'msx',
  '3do',
  'pico8',
  'arcade',
];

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

export function isXboxEdgeBrowser(): boolean {
  if (typeof navigator === 'undefined') return true;
  return /xbox/i.test(navigator.userAgent || '');
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

// RetroPad logical buttons mapped to standard W3C Gamepad API indices:
// 0=Xbox A (bottom), 1=Xbox B (right), 2=Xbox X (left), 3=Xbox Y (top),
// 4=LB, 5=RB, 6=LT, 7=RT, 8=View, 9=Menu
export const NINTENDO_GAMEPAD_BINDINGS: GamepadBindings = {
  b: 0, // Bottom face (Xbox A -> RetroPad B)
  a: 1, // Right face  (Xbox B -> RetroPad A)
  y: 2, // Left face   (Xbox X -> RetroPad Y)
  x: 3, // Top face    (Xbox Y -> RetroPad X)
  l: 4,
  r: 5,
  l2: 6,
  r2: 7,
  select: 8,
  start: 9,
};

export const XBOX_GAMEPAD_BINDINGS: GamepadBindings = {
  a: 0, // Xbox A -> RetroPad A
  b: 1, // Xbox B -> RetroPad B
  x: 2, // Xbox X -> RetroPad X
  y: 3, // Xbox Y -> RetroPad Y
  l: 4,
  r: 5,
  l2: 6,
  r2: 7,
  select: 8,
  start: 9,
};

export const XBOX_BUTTON_NAMES: Record<number, string> = {
  0: 'Xbox A',
  1: 'Xbox B',
  2: 'Xbox X',
  3: 'Xbox Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'View',
  9: 'Menu',
  10: 'L3',
  11: 'R3',
  12: 'D-Up',
  13: 'D-Down',
  14: 'D-Left',
  15: 'D-Right',
};

export function formatGamepadButtonLabel(index: number): string {
  return XBOX_BUTTON_NAMES[index] || `Btn ${index}`;
}

export const DEFAULT_KEYBOARD_BINDINGS: KeyboardBindings = {
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  a: 'x',
  b: 'z',
  x: 's',
  y: 'a',
  l: 'q',
  r: 'w',
  l2: 'e',
  r2: 'r',
  start: 'enter',
  select: 'rshift',
  quickMenu: 'escape',
  fastForward: 'space',
  quickSave: 'f2',
  quickLoad: 'f4',
  mute: 'f9',
  fullscreen: 'f11',
};

export const WASD_KEYBOARD_BINDINGS: KeyboardBindings = {
  up: 'w',
  down: 's',
  left: 'a',
  right: 'd',
  a: 'l',
  b: 'k',
  x: 'i',
  y: 'j',
  l: 'u',
  r: 'o',
  l2: 'num7',
  r2: 'num9',
  start: 'enter',
  select: 'rshift',
  quickMenu: 'escape',
  fastForward: 'space',
  quickSave: 'f2',
  quickLoad: 'f4',
  mute: 'f9',
  fullscreen: 'f11',
};

export const DEFAULT_PER_SYSTEM_VIDEO: Partial<Record<SystemId, SystemVideoOverride>> = {
  gb: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  gbc: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  gba: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  gg: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  ngp: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  wswan: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  lynx: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  pokemini: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  gw: { shaderPreset: 'lcd', aspectRatio: 'integer' },
  nds: { shaderPreset: 'lcd', aspectRatio: 'integer' },
};

export function keyboardEventToRetroArchKey(e: KeyboardEvent): string | null {
  const code = e.code || '';
  if (code === 'ArrowUp') return 'up';
  if (code === 'ArrowDown') return 'down';
  if (code === 'ArrowLeft') return 'left';
  if (code === 'ArrowRight') return 'right';
  if (code === 'Enter') return 'enter';
  if (code === 'NumpadEnter') return 'kp_enter';
  if (code === 'NumpadAdd') return 'add';
  if (code === 'NumpadSubtract') return 'subtract';
  if (code === 'NumpadMultiply') return 'multiply';
  if (code === 'NumpadDivide') return 'divide';
  if (code === 'NumpadDecimal') return 'kp_period';
  if (code === 'NumpadEqual') return 'kp_equals';
  if (/^Numpad([0-9])$/.test(code)) return `keypad${code.slice(6)}`;
  if (code === 'Space') return 'space';
  if (code === 'Tab') return 'tab';
  if (code === 'Backspace') return 'backspace';
  if (code === 'Escape') return 'escape';
  if (code === 'Insert') return 'insert';
  if (code === 'Delete') return 'del';
  if (code === 'Home') return 'home';
  if (code === 'End') return 'end';
  if (code === 'PageUp') return 'pageup';
  if (code === 'PageDown') return 'pagedown';
  if (code === 'ShiftRight') return 'rshift';
  if (code === 'ShiftLeft') return 'shift';
  if (code === 'ControlRight') return 'rctrl';
  if (code === 'ControlLeft') return 'ctrl';
  if (code === 'AltRight') return 'ralt';
  if (code === 'AltLeft') return 'alt';
  if (code === 'Comma') return 'comma';
  if (code === 'Period') return 'period';
  if (code === 'Slash') return 'slash';
  if (code === 'Backslash') return 'backslash';
  if (code === 'Backquote') return 'backquote';
  if (code === 'Semicolon') return 'semicolon';
  if (code === 'Quote') return 'quote';
  if (code === 'BracketLeft') return 'leftbracket';
  if (code === 'BracketRight') return 'rightbracket';
  if (code === 'Minus') return 'minus';
  if (code === 'Equal') return 'equals';
  if (/^Key([A-Z])$/.test(code)) return code.slice(3).toLowerCase();
  if (/^Digit([0-9])$/.test(code)) return `num${code.slice(5)}`;
  if (/^F([1-9]|1[0-2])$/.test(code)) return code.toLowerCase();

  const key = (e.key || '').toLowerCase();
  const isNumpadLocation = e.location === 3;
  if (isNumpadLocation) {
    if (/^[0-9]$/.test(key)) return `keypad${key}`;
    if (key === '+') return 'add';
    if (key === '-') return 'subtract';
    if (key === '*') return 'multiply';
    if (key === '/') return 'divide';
    if (key === '.') return 'kp_period';
    if (key === 'enter') return 'kp_enter';
    if (key === '=') return 'kp_equals';
  }
  if (/^[a-z]$/.test(key)) return key;
  if (/^[0-9]$/.test(key)) return `num${key}`;
  return null;
}

export function formatRetroArchKeyLabel(raKey: string): string {
  const map: Record<string, string> = {
    up: 'Arrow Up',
    down: 'Arrow Down',
    left: 'Arrow Left',
    right: 'Arrow Right',
    enter: 'Enter',
    kp_enter: 'Num Enter',
    kp_plus: 'Num +',
    add: 'Num +',
    kp_minus: 'Num -',
    subtract: 'Num -',
    multiply: 'Num *',
    divide: 'Num /',
    kp_period: 'Num .',
    kp_equals: 'Num =',
    space: 'Space',
    tab: 'Tab',
    backspace: 'Backspace',
    escape: 'Esc',
    insert: 'Insert',
    del: 'Delete',
    home: 'Home',
    end: 'End',
    pageup: 'Page Up',
    pagedown: 'Page Down',
    shift: 'Left Shift',
    rshift: 'Right Shift',
    ctrl: 'Left Ctrl',
    rctrl: 'Right Ctrl',
    alt: 'Left Alt',
    ralt: 'Right Alt',
    comma: ',',
    period: '.',
    slash: '/',
    backslash: '\\',
    backquote: '`',
    semicolon: ';',
    quote: "'",
    leftbracket: '[',
    rightbracket: ']',
    minus: '-',
    equals: '=',
  };
  if (map[raKey]) return map[raKey];
  if (/^keypad[0-9]$/.test(raKey)) return `Num ${raKey.slice(6)}`;
  if (/^num[0-9]$/.test(raKey)) return raKey.slice(3);
  return raKey.toUpperCase();
}

function sanitizeGamepadBindings(raw: unknown): GamepadBindings {
  if (!raw || typeof raw !== 'object') return { ...NINTENDO_GAMEPAD_BINDINGS };
  const input = raw as Record<string, unknown>;
  const clean = (key: keyof GamepadBindings): number =>
    clampNum(input[key], 0, 15, NINTENDO_GAMEPAD_BINDINGS[key]);
  return {
    a: clean('a'),
    b: clean('b'),
    x: clean('x'),
    y: clean('y'),
    l: clean('l'),
    r: clean('r'),
    l2: clean('l2'),
    r2: clean('r2'),
    start: clean('start'),
    select: clean('select'),
  };
}

function sanitizeKeyboardBindings(raw: unknown): KeyboardBindings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_KEYBOARD_BINDINGS };
  const input = raw as Record<string, unknown>;
  const clean = (key: keyof KeyboardBindings): string => {
    const v = input[key];
    if (typeof v === 'string' && /^[a-z0-9_]{1,20}$/.test(v.trim().toLowerCase())) {
      return v.trim().toLowerCase();
    }
    return DEFAULT_KEYBOARD_BINDINGS[key];
  };
  return {
    up: clean('up'),
    down: clean('down'),
    left: clean('left'),
    right: clean('right'),
    a: clean('a'),
    b: clean('b'),
    x: clean('x'),
    y: clean('y'),
    l: clean('l'),
    r: clean('r'),
    l2: clean('l2'),
    r2: clean('r2'),
    start: clean('start'),
    select: clean('select'),
    quickMenu: clean('quickMenu'),
    fastForward: clean('fastForward'),
    quickSave: clean('quickSave'),
    quickLoad: clean('quickLoad'),
    mute: clean('mute'),
    fullscreen: clean('fullscreen'),
  };
}

function sanitizePerSystemVideo(
  raw: unknown
): Partial<Record<SystemId, SystemVideoOverride>> {
  if (!raw || typeof raw !== 'object') {
    return structuredCloneSafe(DEFAULT_PER_SYSTEM_VIDEO);
  }
  const input = raw as Record<string, unknown>;
  const out: Partial<Record<SystemId, SystemVideoOverride>> = {};
  for (const sysId of VALID_SYSTEM_IDS) {
    const entry = input[sysId];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const clean: SystemVideoOverride = {};
    if (VALID_SHADER_PRESETS.includes(obj.shaderPreset as ShaderPreset)) {
      clean.shaderPreset = obj.shaderPreset as ShaderPreset;
    }
    if (VALID_ASPECT_RATIOS.includes(obj.aspectRatio as '4:3' | '16:9' | 'integer')) {
      clean.aspectRatio = obj.aspectRatio as '4:3' | '16:9' | 'integer';
    }
    if (typeof obj.videoSmooth === 'boolean') {
      clean.videoSmooth = obj.videoSmooth;
    }
    if (Object.keys(clean).length > 0) {
      out[sysId] = clean;
    }
  }
  return out;
}

function structuredCloneSafe<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function getDefaultPreferencesForDevice(): ControllerPreferences {
  const isXbox = isXboxEdgeBrowser();
  return {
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
    lowMemoryMode: isXbox,
    coreLoadingMode: 'cache',
    cacheLimitMb: isXbox ? 512 : 2048,
    raEnabled: false,
    raHardcore: true,
    raUsername: '',
    gamepadBindings: { ...NINTENDO_GAMEPAD_BINDINGS },
    keyboardBindings: { ...DEFAULT_KEYBOARD_BINDINGS },
    perSystemVideo: structuredCloneSafe(DEFAULT_PER_SYSTEM_VIDEO),
  };
}

export const DEFAULT_PREFERENCES: ControllerPreferences = getDefaultPreferencesForDevice();

export function resolveSystemVideoSettings(
  prefs: ControllerPreferences,
  systemId: SystemId
): {
  shaderPreset: ShaderPreset;
  aspectRatio: '4:3' | '16:9' | 'integer';
  videoSmooth: boolean;
} {
  const override = prefs.perSystemVideo?.[systemId];
  return {
    shaderPreset: override?.shaderPreset ?? prefs.shaderPreset,
    aspectRatio: override?.aspectRatio ?? prefs.defaultAspectRatio,
    videoSmooth: override?.videoSmooth ?? prefs.videoSmooth,
  };
}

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
  const defaults = getDefaultPreferencesForDevice();
  if (!raw || typeof raw !== 'object') return defaults;
  const input = raw as Record<string, unknown>;
  const menuChord = VALID_MENU_CHORDS.includes(input.menuChord as MenuChord)
    ? (input.menuChord as MenuChord)
    : defaults.menuChord;
  const defaultAspectRatio = VALID_ASPECT_RATIOS.includes(
    input.defaultAspectRatio as '4:3' | '16:9' | 'integer'
  )
    ? (input.defaultAspectRatio as '4:3' | '16:9' | 'integer')
    : defaults.defaultAspectRatio;
  const coreLoadingMode = VALID_CORE_MODES.includes(input.coreLoadingMode as CoreLoadingMode)
    ? (input.coreLoadingMode as CoreLoadingMode)
    : defaults.coreLoadingMode;
  const autoSaveNum = Number(input.autoSaveIntervalSec);
  const autoSaveIntervalSec = VALID_AUTOSAVE_INTERVALS.includes(autoSaveNum)
    ? autoSaveNum
    : defaults.autoSaveIntervalSec;
  const cacheLimitNum = Number(input.cacheLimitMb);
  const cacheLimitMb = VALID_CACHE_LIMITS.includes(cacheLimitNum)
    ? cacheLimitNum
    : defaults.cacheLimitMb;
  const raUsername =
    typeof input.raUsername === 'string' ? input.raUsername.trim().slice(0, 64) : '';

  const legacyCrt =
    typeof input.crtShaderEnabled === 'boolean'
      ? input.crtShaderEnabled
      : defaults.crtShaderEnabled;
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
      typeof input.analogToDpad === 'boolean' ? input.analogToDpad : defaults.analogToDpad,
    rumbleEnabled:
      typeof input.rumbleEnabled === 'boolean' ? input.rumbleEnabled : defaults.rumbleEnabled,
    autoSaveIntervalSec,
    autoSyncDrive:
      typeof input.autoSyncDrive === 'boolean' ? input.autoSyncDrive : defaults.autoSyncDrive,
    defaultAspectRatio,
    crtShaderEnabled: shaderPreset === 'crt' || shaderPreset === 'warm_phosphor',
    shaderPreset,
    shaderIntensity: clampNum(input.shaderIntensity, 0, 100, defaults.shaderIntensity),
    videoSmooth: typeof input.videoSmooth === 'boolean' ? input.videoSmooth : defaults.videoSmooth,
    brightness: clampNum(input.brightness, 50, 150, defaults.brightness),
    contrast: clampNum(input.contrast, 50, 150, defaults.contrast),
    audioVolume: clampNum(input.audioVolume, 0, 100, defaults.audioVolume),
    audioMuted: typeof input.audioMuted === 'boolean' ? input.audioMuted : defaults.audioMuted,
    lowMemoryMode:
      typeof input.lowMemoryMode === 'boolean' ? input.lowMemoryMode : defaults.lowMemoryMode,
    coreLoadingMode,
    cacheLimitMb,
    raEnabled: typeof input.raEnabled === 'boolean' ? input.raEnabled : defaults.raEnabled,
    raHardcore: typeof input.raHardcore === 'boolean' ? input.raHardcore : defaults.raHardcore,
    raUsername,
    gamepadBindings: sanitizeGamepadBindings(input.gamepadBindings),
    keyboardBindings: sanitizeKeyboardBindings(input.keyboardBindings),
    perSystemVideo:
      input.perSystemVideo !== undefined
        ? sanitizePerSystemVideo(input.perSystemVideo)
        : structuredCloneSafe(DEFAULT_PER_SYSTEM_VIDEO),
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
    if (!raw) return getDefaultPreferencesForDevice();
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return getDefaultPreferencesForDevice();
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

function sanitizeCoreIdList(raw: unknown): LibretroCoreId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: LibretroCoreId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed as LibretroCoreId);
    if (out.length >= 40) break;
  }
  return out;
}

function sanitizeCoreSyncEvents(raw: unknown): Record<string, CoreSyncEvent> {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const out: Record<string, CoreSyncEvent> = {};
  let count = 0;
  for (const [coreId, val] of Object.entries(input)) {
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(coreId)) continue;
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    if (typeof obj.installed !== 'boolean') continue;
    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0;
    if (updatedAt <= 0) continue;
    out[coreId] = { installed: obj.installed, updatedAt };
    count += 1;
    if (count >= 80) break;
  }
  return out;
}

export function loadCoreSyncEvents(): Record<string, CoreSyncEvent> {
  try {
    const raw = localStorage.getItem(CORE_SYNC_EVENTS_KEY);
    if (!raw) return {};
    return sanitizeCoreSyncEvents(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveCoreSyncEvents(events: Record<string, CoreSyncEvent>): void {
  try {
    localStorage.setItem(CORE_SYNC_EVENTS_KEY, JSON.stringify(sanitizeCoreSyncEvents(events)));
  } catch {
    // ignore
  }
}

export function recordCoreSyncEvent(coreId: LibretroCoreId, installed: boolean): void {
  const events = loadCoreSyncEvents();
  events[coreId] = { installed, updatedAt: Date.now() };
  saveCoreSyncEvents(events);
}

function sanitizeLibraryEntries(raw: unknown): CloudLibraryEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CloudLibraryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const driveId = typeof obj.driveId === 'string' ? obj.driveId.trim().slice(0, 200) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 260) : '';
    const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 260) : name;
    const systemId = VALID_SYSTEM_IDS.includes(obj.systemId as SystemId)
      ? (obj.systemId as SystemId)
      : null;
    const coreId =
      typeof obj.coreId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(obj.coreId.trim())
        ? (obj.coreId.trim() as LibretroCoreId)
        : null;
    if (!driveId || !name || !systemId || !coreId) continue;
    const id = `drive:${driveId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      driveId,
      driveFolderId:
        typeof obj.driveFolderId === 'string' && obj.driveFolderId.trim()
          ? obj.driveFolderId.trim().slice(0, 200)
          : undefined,
      name,
      title: title || name,
      size: typeof obj.size === 'number' && Number.isFinite(obj.size) && obj.size >= 0 ? obj.size : 0,
      systemId,
      coreId,
      modifiedTime:
        typeof obj.modifiedTime === 'string' ? obj.modifiedTime.slice(0, 64) : undefined,
      lastPlayedAt:
        typeof obj.lastPlayedAt === 'number' && Number.isFinite(obj.lastPlayedAt)
          ? obj.lastPlayedAt
          : undefined,
      favorite: typeof obj.favorite === 'boolean' ? obj.favorite : undefined,
      favoriteUpdatedAt:
        typeof obj.favoriteUpdatedAt === 'number' && Number.isFinite(obj.favoriteUpdatedAt)
          ? obj.favoriteUpdatedAt
          : undefined,
      deletedAt:
        typeof obj.deletedAt === 'number' && Number.isFinite(obj.deletedAt)
          ? obj.deletedAt
          : undefined,
    });
    if (out.length >= 120) break;
  }
  return out.sort((a, b) => (b.lastPlayedAt || 0) - (a.lastPlayedAt || 0));
}

function sanitizeCloudSaves(raw: unknown): CloudSavePointer[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: CloudSavePointer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim().slice(0, 240) : '';
    const romId = typeof obj.romId === 'string' ? obj.romId.trim().slice(0, 220) : '';
    const romTitle = typeof obj.romTitle === 'string' ? obj.romTitle.trim().slice(0, 240) : '';
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 240) : '';
    const driveFileId =
      typeof obj.driveFileId === 'string' ? obj.driveFileId.trim().slice(0, 200) : '';
    const kind: SaveKind = obj.kind === 'state' ? 'state' : 'sram';
    const slot =
      typeof obj.slot === 'number' && Number.isFinite(obj.slot)
        ? Math.max(0, Math.min(10, Math.round(obj.slot)))
        : 0;
    if (!id || !romId || !name || !driveFileId || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      romId,
      romTitle: romTitle || name,
      name,
      kind,
      slot,
      driveFileId,
      driveFolderId:
        typeof obj.driveFolderId === 'string' && obj.driveFolderId.trim()
          ? obj.driveFolderId.trim().slice(0, 200)
          : undefined,
      updatedAt:
        typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
          ? obj.updatedAt
          : Date.now(),
      remoteModifiedAt:
        typeof obj.remoteModifiedAt === 'number' && Number.isFinite(obj.remoteModifiedAt)
          ? obj.remoteModifiedAt
          : undefined,
      size:
        typeof obj.size === 'number' && Number.isFinite(obj.size) && obj.size >= 0
          ? obj.size
          : undefined,
    });
    if (out.length >= 200) break;
  }
  return out;
}

export function loadCloudLibraryRaw(): CloudLibraryEntry[] {
  try {
    const raw = localStorage.getItem(CLOUD_LIBRARY_KEY);
    if (!raw) return [];
    return sanitizeLibraryEntries(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function loadCloudLibrary(): CloudLibraryEntry[] {
  return loadCloudLibraryRaw().filter((e) => !e.deletedAt);
}

export function saveCloudLibrary(entries: CloudLibraryEntry[]): void {
  try {
    const sanitized = sanitizeLibraryEntries(entries);
    localStorage.setItem(CLOUD_LIBRARY_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}

export function upsertCloudLibraryEntry(entry: CloudLibraryEntry): CloudLibraryEntry[] {
  const existing = loadCloudLibraryRaw();
  const idx = existing.findIndex((item) => item.id === entry.id || item.driveId === entry.driveId);
  if (idx >= 0) {
    const prev = existing[idx];
    const nextFav = entry.favorite !== undefined ? entry.favorite : prev.favorite;
    const nextFavTime =
      entry.favorite !== undefined && entry.favorite !== prev.favorite
        ? entry.favoriteUpdatedAt || Date.now()
        : prev.favoriteUpdatedAt;
    existing[idx] = {
      ...prev,
      ...entry,
      lastPlayedAt: Math.max(prev.lastPlayedAt || 0, entry.lastPlayedAt || 0) || undefined,
      favorite: nextFav,
      favoriteUpdatedAt: nextFavTime,
      deletedAt: undefined, // playing/adding resurrects any prior removal tombstone
    };
  } else {
    existing.unshift({ ...entry, deletedAt: undefined });
  }
  saveCloudLibrary(existing);
  return loadCloudLibrary();
}

export function removeCloudLibraryEntry(romId: string): CloudLibraryEntry[] {
  const now = Date.now();
  const next = loadCloudLibraryRaw().map((item) =>
    item.id === romId ? { ...item, deletedAt: now } : item
  );
  saveCloudLibrary(next);
  return loadCloudLibrary();
}

export function toggleCloudLibraryFavorite(
  romId: string,
  explicitFavorite?: boolean
): CloudLibraryEntry[] {
  const now = Date.now();
  const list = loadCloudLibraryRaw().map((item) => {
    if (item.id !== romId) return item;
    const nextFav = explicitFavorite !== undefined ? explicitFavorite : !item.favorite;
    return {
      ...item,
      favorite: nextFav,
      favoriteUpdatedAt: now,
    };
  });
  saveCloudLibrary(list);
  return loadCloudLibrary();
}

export function updateCloudLibraryCore(
  romId: string,
  coreId: LibretroCoreId
): CloudLibraryEntry[] {
  const list = loadCloudLibraryRaw().map((item) =>
    item.id === romId ? { ...item, coreId } : item
  );
  saveCloudLibrary(list);
  return loadCloudLibrary();
}

export function loadCloudSavePointers(): CloudSavePointer[] {
  try {
    const raw = localStorage.getItem(CLOUD_SAVES_KEY);
    if (!raw) return [];
    return sanitizeCloudSaves(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCloudSavePointers(pointers: CloudSavePointer[]): void {
  try {
    const sanitized = sanitizeCloudSaves(pointers);
    localStorage.setItem(CLOUD_SAVES_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore
  }
}

export function exportAppConfig(
  overridePrefs?: ControllerPreferences,
  extras?: {
    installedCores?: LibretroCoreId[];
    coreSyncEvents?: Record<string, CoreSyncEvent>;
    libraryEntries?: CloudLibraryEntry[];
    cloudSaves?: CloudSavePointer[];
  }
): AppConfigSnapshot {
  return {
    app: 'xbox-retrodeck',
    version: 3,
    updatedAt: Date.now(),
    preferences: sanitizePreferences(overridePrefs || loadPreferences()),
    pinnedRomFolder: loadPinnedFolder(),
    pinnedSavesFolder: loadPinnedSavesFolder(),
    pinnedBiosFolder: loadPinnedBiosFolder(),
    installedCores: extras?.installedCores
      ? sanitizeCoreIdList(extras.installedCores)
      : undefined,
    coreSyncEvents: extras?.coreSyncEvents
      ? sanitizeCoreSyncEvents(extras.coreSyncEvents)
      : loadCoreSyncEvents(),
    libraryEntries: extras?.libraryEntries
      ? sanitizeLibraryEntries(extras.libraryEntries)
      : loadCloudLibraryRaw(),
    cloudSaves: extras?.cloudSaves
      ? sanitizeCloudSaves(extras.cloudSaves)
      : loadCloudSavePointers(),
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
    version: obj.version === 3 ? 3 : obj.version === 2 ? 2 : 1,
    updatedAt,
    preferences: sanitizePreferences(prefsSource),
    pinnedRomFolder: sanitizeBreadcrumb(obj.pinnedRomFolder),
    pinnedSavesFolder: sanitizeBreadcrumb(obj.pinnedSavesFolder),
    pinnedBiosFolder: sanitizeBreadcrumb(obj.pinnedBiosFolder),
    installedCores: sanitizeCoreIdList(obj.installedCores),
    coreSyncEvents: sanitizeCoreSyncEvents(obj.coreSyncEvents),
    libraryEntries: sanitizeLibraryEntries(obj.libraryEntries),
    cloudSaves: sanitizeCloudSaves(obj.cloudSaves),
  };
}

/**
 * Applies synced cloud preferences while ALWAYS preserving device-local hardware limits
 * (lowMemoryMode, cacheLimitMb, coreLoadingMode) so Xbox Edge and Desktop never overwrite
 * each other's memory/storage constraints.
 */
export function applyAppConfig(config: AppConfigSnapshot): ControllerPreferences {
  const localCurrent = loadPreferences();
  const incoming = sanitizePreferences(config.preferences);
  const merged: ControllerPreferences = {
    ...incoming,
    lowMemoryMode: localCurrent.lowMemoryMode,
    cacheLimitMb: localCurrent.cacheLimitMb,
    coreLoadingMode: localCurrent.coreLoadingMode,
  };
  savePreferences(merged);
  savePinnedFolder(config.pinnedRomFolder);
  savePinnedSavesFolder(config.pinnedSavesFolder);
  savePinnedBiosFolder(config.pinnedBiosFolder);
  return merged;
}
