export type SystemId =
  | 'nes'
  | 'snes'
  | 'gb'
  | 'gbc'
  | 'gba'
  | 'genesis'
  | 'sms'
  | 'gg'
  | 'pce'
  | 'n64'
  | 'ps1'
  | 'arcade'
  | 'atari2600';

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
  | 'o2em'
  | 'gw'
  | 'prboom'
  | 'nxengine'
  | 'retro8'
  | '2048';

export type LibretroCoreId = KnownCoreId | (string & {});

export type AppTab = 'library' | 'drive' | 'saves' | 'cores' | 'video' | 'achievements' | 'controller';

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
export type SaveSyncStatus = 'local-only' | 'synced' | 'local-ahead';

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
  lowMemoryMode: boolean; // Aggressive RAM/buffer trimming for Xbox One Edge UWP app
  coreLoadingMode: CoreLoadingMode; // 'cache' saves cores in IndexedDB; 'dynamic' streams into RAM on launch
  cacheLimitMb: number; // Local IndexedDB cache budget (default 512 MB)
  raEnabled: boolean;
  raHardcore: boolean;
  raUsername: string;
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

export interface AppConfigSnapshot {
  app: 'xbox-retrodeck';
  version: 1;
  updatedAt: number;
  preferences: ControllerPreferences;
  pinnedRomFolder: DriveBreadcrumb | null;
  pinnedSavesFolder: DriveBreadcrumb | null;
  pinnedBiosFolder: DriveBreadcrumb | null;
}

export interface ConfigSyncMeta {
  driveFileId?: string;
  lastSyncedAt?: number;
  lastUpdatedAt?: number;
}
