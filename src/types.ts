export type SystemId =
  | 'nes'
  | 'snes'
  | 'gb'
  | 'gbc'
  | 'gba'
  | 'nds'
  | 'vb'
  | 'pokemini'
  | 'gw'
  | 'genesis'
  | 'sega32x'
  | 'sms'
  | 'gg'
  | 'sg1000'
  | 'pce'
  | 'supergrafx'
  | 'n64'
  | 'ps1'
  | 'ngp'
  | 'neocd'
  | 'wswan'
  | 'lynx'
  | 'atari2600'
  | 'atari5200'
  | 'atari7800'
  | 'coleco'
  | 'intellivision'
  | 'vectrex'
  | 'msx'
  | '3do'
  | 'pico8'
  | 'arcade';

export type KnownCoreId =
  | 'fceumm'
  | 'nestopia'
  | 'quicknes'
  | 'snes9x'
  | 'snes9x2002'
  | 'snes9x2005'
  | 'snes9x2010'
  | 'mgba'
  | 'gambatte'
  | 'gearboy'
  | 'DoubleCherryGB'
  | 'melonds'
  | 'desmume'
  | 'pokemini'
  | 'genesis_plus_gx'
  | 'genesis_plus_gx_wide'
  | 'picodrive'
  | 'clownmdemu'
  | 'gearsystem'
  | 'gearcoleco'
  | 'geargrafx'
  | 'mednafen_pce_fast'
  | 'mednafen_ngp'
  | 'mednafen_wswan'
  | 'mednafen_lynx'
  | 'mednafen_vb'
  | 'handy'
  | 'mupen64plus_next'
  | 'pcsx_rearmed'
  | 'fbneo'
  | 'fbalpha2012'
  | 'fbalpha2012_cps1'
  | 'fbalpha2012_cps2'
  | 'fbalpha2012_neogeo'
  | 'mame2000'
  | 'mame2003'
  | 'mame2003_plus'
  | 'neocd'
  | 'opera'
  | 'stella2014'
  | 'a5200'
  | 'prosystem'
  | 'freeintv'
  | 'vecx'
  | 'bluemsx'
  | 'fmsx'
  | 'o2em'
  | 'gw'
  | 'prboom'
  | 'nxengine'
  | 'retro8'
  | '2048';

export type LibretroCoreId = KnownCoreId | (string & {});

export type AppTab = 'library' | 'drive' | 'saves' | 'achievements' | 'settings';
export type SettingsSubTab = 'controller' | 'keyboard' | 'video' | 'cores' | 'sync';

export type ShaderPreset =
  | 'none'
  | 'crt'
  | 'lcd'
  | 'sharp_bilinear'
  | 'warm_phosphor'
  | 'mono_gb';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  parents?: string[];
  md5Checksum?: string;
  isFolder: boolean;
}

export interface DriveBreadcrumb {
  id: string;
  name: string;
}

export interface CachedRomRecord {
  id: string; // drive:<fileId> or local:<hash/name>
  driveId?: string;
  driveFolderId?: string;
  name: string;
  title: string;
  size: number;
  systemId: SystemId;
  coreId: LibretroCoreId;
  modifiedTime?: string;
  cachedAt: number;
  lastPlayedAt?: number;
  blob: Blob;
  favorite?: boolean;
}

export type CachedRomSummary = Omit<CachedRomRecord, 'blob'>;

export type SaveKind = 'sram' | 'state';
export type SaveSyncStatus = 'local-only' | 'synced' | 'local-ahead' | 'conflict';

export interface CachedSaveRecord {
  id: string; // `${romId}:${kind}:${slot}`
  romId: string;
  romTitle: string;
  name: string; // e.g. SuperMetroid.srm or SuperMetroid.slot1.state
  kind: SaveKind;
  slot: number; // 0 for SRAM, 1..5 for save states
  size: number;
  updatedAt: number;
  syncedAt?: number;
  remoteModifiedAt?: number;
  conflictRemoteSize?: number;
  syncStatus: SaveSyncStatus;
  driveFileId?: string;
  driveFolderId?: string;
  contentHash?: string;
  lastSyncedHash?: string;
  blob: Blob;
  thumbnailBlob?: Blob;
}

export type CachedSaveSummary = Omit<CachedSaveRecord, 'blob' | 'thumbnailBlob'>;

export interface CachedCoreRecord {
  coreId: LibretroCoreId;
  jsBlob: Blob;
  wasmBlob: Blob;
  size: number;
  cachedAt: number;
  buildRef?: string;
  buildLabel?: string;
}

export type CachedCoreSummary = Omit<CachedCoreRecord, 'jsBlob' | 'wasmBlob'>;

export interface CachedBiosRecord {
  name: string;
  driveId?: string;
  size: number;
  cachedAt: number;
  blob: Blob;
}

export type CachedBiosSummary = Omit<CachedBiosRecord, 'blob'>;

export type MenuChord = 'view_menu' | 'l3_r3' | 'lb_rb_menu';
export type CoreLoadingMode = 'cache' | 'dynamic';

export interface GamepadBindings {
  a: number;
  b: number;
  x: number;
  y: number;
  l: number;
  r: number;
  l2: number;
  r2: number;
  start: number;
  select: number;
}

export interface KeyboardBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  a: string;
  b: string;
  x: string;
  y: string;
  l: string;
  r: string;
  l2: string;
  r2: string;
  start: string;
  select: string;
  quickMenu: string;
  fastForward: string;
  quickSave: string;
  quickLoad: string;
  mute: string;
  fullscreen: string;
}

export interface SystemVideoOverride {
  shaderPreset?: ShaderPreset;
  aspectRatio?: '4:3' | '16:9' | 'integer';
  videoSmooth?: boolean;
}

export interface ControllerPreferences {
  menuChord: MenuChord;
  analogToDpad: boolean;
  rumbleEnabled: boolean;
  autoSaveIntervalSec: number; // 0 = off, 30, 60
  autoSyncDrive: boolean; // Automatically push changed battery SRAM to Google Drive when opted in
  defaultAspectRatio: '4:3' | '16:9' | 'integer';
  crtShaderEnabled: boolean;
  shaderPreset: ShaderPreset;
  shaderIntensity: number; // 0..100
  videoSmooth: boolean; // false = sharp pixelated nearest-neighbor, true = bilinear
  brightness: number; // 50..150
  contrast: number; // 50..150
  audioVolume: number; // 0..100
  audioMuted: boolean;
  lowMemoryMode: boolean; // Device-local: aggressive RAM/buffer trimming for Xbox One Edge UWP
  coreLoadingMode: CoreLoadingMode; // Device-local: 'cache' saves cores in IndexedDB; 'dynamic' streams into RAM
  cacheLimitMb: number; // Device-local: IndexedDB cache budget
  raEnabled: boolean;
  raHardcore: boolean;
  raUsername: string;
  gamepadBindings: GamepadBindings;
  keyboardBindings: KeyboardBindings;
  perSystemVideo: Partial<Record<SystemId, SystemVideoOverride>>;
}

export interface RetroAchievementsSession {
  username: string;
  token: string;
  score: number;
  softcoreScore: number;
  userPic?: string;
}

export interface RetroAchievementItem {
  id: number;
  title: string;
  description: string;
  points: number;
  badgeName: string;
  type?: string;
  unlocked: boolean;
}

export interface RetroAchievementsGameInfo {
  found: boolean;
  md5: string;
  gameId: number;
  requiresAuth?: boolean;
  title?: string;
  consoleId?: number;
  imageIcon?: string;
  achievements?: RetroAchievementItem[];
  unlockedCount?: number;
  totalCount?: number;
  earnedPoints?: number;
  totalPoints?: number;
}

export interface LaunchRequest {
  romId: string;
  romName: string;
  title: string;
  systemId: SystemId;
  coreId: LibretroCoreId;
  romBlob: Blob;
  driveId?: string;
  driveFolderId?: string;
  initialSram?: { name: string; blob: Blob; driveFileId?: string };
  initialState?: { name: string; blob: Blob; driveFileId?: string };
}

export interface CloudLibraryEntry {
  id: string; // drive:<fileId>
  driveId: string;
  driveFolderId?: string;
  name: string;
  title: string;
  size: number;
  systemId: SystemId;
  coreId: LibretroCoreId;
  modifiedTime?: string;
  lastPlayedAt?: number;
  favorite?: boolean;
  favoriteUpdatedAt?: number;
  deletedAt?: number;
}

export interface CloudSavePointer {
  id: string; // `${romId}:${kind}:${slot}`
  romId: string;
  romTitle: string;
  name: string;
  kind: SaveKind;
  slot: number;
  driveFileId: string;
  driveFolderId?: string;
  updatedAt: number;
  remoteModifiedAt?: number;
  size?: number;
}

export interface CoreSyncEvent {
  installed: boolean;
  updatedAt: number;
}

export interface AppConfigSnapshot {
  app: 'xbox-retrodeck';
  version: 1 | 2 | 3;
  updatedAt: number;
  preferences: ControllerPreferences;
  pinnedRomFolder: DriveBreadcrumb | null;
  pinnedSavesFolder: DriveBreadcrumb | null;
  pinnedBiosFolder: DriveBreadcrumb | null;
  installedCores?: LibretroCoreId[];
  coreSyncEvents?: Record<string, CoreSyncEvent>;
  libraryEntries?: CloudLibraryEntry[];
  cloudSaves?: CloudSavePointer[];
}

export interface ConfigSyncMeta {
  driveFileId?: string;
  lastSyncedAt?: number;
  lastUpdatedAt?: number;
}
