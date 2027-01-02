import type { LibretroCoreId, SystemId } from '../types';

export interface SystemDescriptor {
  id: SystemId;
  label: string;
  shortLabel: string;
  extensions: string[];
  defaultCore: LibretroCoreId;
  alternateCores: LibretroCoreId[];
  biosHint?: string;
}

export interface CoreDescriptor {
  id: LibretroCoreId;
  name: string;
  systemLabel: string;
  sramExtension: 'srm' | 'sav';
}

export const CORE_BUILD_REPO = 'arianrhodsandlot/retroarch-emscripten-build';
export const CORE_BUILD_BRANCH = 'main';
export const CORE_BUILD_TAG = 'nightly';

export interface CoreBuildInfo {
  ref: string;
  label: string;
  shortSha?: string;
  updatedAt?: string;
  source: 'github-nightly' | 'jsdelivr-latest' | 'fallback';
}

export function getCoreArchiveUrl(coreId: string, ref: string = CORE_BUILD_BRANCH): string {
  return `https://cdn.jsdelivr.net/gh/${CORE_BUILD_REPO}@${encodeURIComponent(ref)}/retroarch/${encodeURIComponent(coreId)}_libretro.zip`;
}

export const CORES: Record<string, CoreDescriptor> = {
  // Nintendo 8-bit & 16-bit
  fceumm: { id: 'fceumm', name: 'FCEUmm', systemLabel: 'NES / Famicom / FDS', sramExtension: 'srm' },
  nestopia: { id: 'nestopia', name: 'Nestopia UE', systemLabel: 'NES / Famicom / FDS', sramExtension: 'srm' },
  quicknes: { id: 'quicknes', name: 'QuickNES', systemLabel: 'NES (Lightweight)', sramExtension: 'srm' },
  snes9x: { id: 'snes9x', name: 'Snes9x', systemLabel: 'Super Nintendo', sramExtension: 'srm' },
  snes9x2010: { id: 'snes9x2010', name: 'Snes9x 2010', systemLabel: 'Super Nintendo (Fast)', sramExtension: 'srm' },
  snes9x2005: { id: 'snes9x2005', name: 'Snes9x 2005', systemLabel: 'Super Nintendo (Low RAM)', sramExtension: 'srm' },
  snes9x2002: { id: 'snes9x2002', name: 'Snes9x 2002', systemLabel: 'Super Nintendo (Legacy)', sramExtension: 'srm' },
  // Handhelds
  mgba: { id: 'mgba', name: 'mGBA', systemLabel: 'Game Boy Advance / GB / GBC', sramExtension: 'sav' },
  gambatte: { id: 'gambatte', name: 'Gambatte', systemLabel: 'Game Boy / Color', sramExtension: 'srm' },
  gearboy: { id: 'gearboy', name: 'Gearboy', systemLabel: 'Game Boy / Color', sramExtension: 'srm' },
  DoubleCherryGB: { id: 'DoubleCherryGB', name: 'DoubleCherryGB', systemLabel: 'Game Boy / Link', sramExtension: 'srm' },
  mednafen_vb: { id: 'mednafen_vb', name: 'Beetle VB', systemLabel: 'Virtual Boy', sramExtension: 'srm' },
  mednafen_ngp: { id: 'mednafen_ngp', name: 'Beetle NeoPop', systemLabel: 'Neo Geo Pocket / Color', sramExtension: 'srm' },
  mednafen_wswan: { id: 'mednafen_wswan', name: 'Beetle WonderSwan', systemLabel: 'WonderSwan / Color', sramExtension: 'srm' },
  mednafen_lynx: { id: 'mednafen_lynx', name: 'Beetle Lynx', systemLabel: 'Atari Lynx', sramExtension: 'srm' },
  handy: { id: 'handy', name: 'Handy', systemLabel: 'Atari Lynx', sramExtension: 'srm' },
  gw: { id: 'gw', name: 'Game & Watch', systemLabel: 'Nintendo Game & Watch', sramExtension: 'srm' },
  // Sega
  genesis_plus_gx: {
    id: 'genesis_plus_gx',
    name: 'Genesis Plus GX',
    systemLabel: 'Genesis / CD / SMS / GG',
    sramExtension: 'srm',
  },
  genesis_plus_gx_wide: {
    id: 'genesis_plus_gx_wide',
    name: 'Genesis Plus GX Wide',
    systemLabel: 'Genesis (Widescreen)',
    sramExtension: 'srm',
  },
  picodrive: { id: 'picodrive', name: 'PicoDrive', systemLabel: 'Genesis / 32X / CD', sramExtension: 'srm' },
  clownmdemu: { id: 'clownmdemu', name: 'ClownMDEmu', systemLabel: 'Sega Mega Drive', sramExtension: 'srm' },
  gearsystem: { id: 'gearsystem', name: 'Gearsystem', systemLabel: 'Master System / GG / SG-1000', sramExtension: 'srm' },
  // NEC / Atari / 3D / Coleco
  mednafen_pce_fast: {
    id: 'mednafen_pce_fast',
    name: 'Beetle PCE Fast',
    systemLabel: 'PC Engine / TurboGrafx-16',
    sramExtension: 'srm',
  },
  geargrafx: { id: 'geargrafx', name: 'Geargrafx', systemLabel: 'PC Engine / SuperGrafx', sramExtension: 'srm' },
  mupen64plus_next: {
    id: 'mupen64plus_next',
    name: 'Mupen64Plus-Next',
    systemLabel: 'Nintendo 64',
    sramExtension: 'srm',
  },
  pcsx_rearmed: {
    id: 'pcsx_rearmed',
    name: 'PCSX ReARMed',
    systemLabel: 'PlayStation',
    sramExtension: 'srm',
  },
  opera: { id: 'opera', name: 'Opera', systemLabel: '3DO Interactive', sramExtension: 'srm' },
  stella2014: { id: 'stella2014', name: 'Stella 2014', systemLabel: 'Atari 2600', sramExtension: 'srm' },
  gearcoleco: { id: 'gearcoleco', name: 'Gearcoleco', systemLabel: 'ColecoVision', sramExtension: 'srm' },
  o2em: { id: 'o2em', name: 'O2EM', systemLabel: 'Odyssey 2 / Videopac', sramExtension: 'srm' },
  // Arcade
  fbneo: { id: 'fbneo', name: 'FinalBurn Neo', systemLabel: 'Arcade / Neo Geo', sramExtension: 'srm' },
  fbalpha2012: { id: 'fbalpha2012', name: 'FB Alpha 2012', systemLabel: 'Arcade', sramExtension: 'srm' },
  fbalpha2012_cps1: { id: 'fbalpha2012_cps1', name: 'FB Alpha CPS-1', systemLabel: 'Capcom CPS-1', sramExtension: 'srm' },
  fbalpha2012_cps2: { id: 'fbalpha2012_cps2', name: 'FB Alpha CPS-2', systemLabel: 'Capcom CPS-2', sramExtension: 'srm' },
  fbalpha2012_neogeo: { id: 'fbalpha2012_neogeo', name: 'FB Alpha Neo Geo', systemLabel: 'SNK Neo Geo', sramExtension: 'srm' },
  mame2003_plus: { id: 'mame2003_plus', name: 'MAME 2003-Plus', systemLabel: 'Arcade', sramExtension: 'srm' },
  mame2003: { id: 'mame2003', name: 'MAME 2003', systemLabel: 'Arcade', sramExtension: 'srm' },
  mame2000: { id: 'mame2000', name: 'MAME 2000', systemLabel: 'Arcade (Lightweight)', sramExtension: 'srm' },
  neocd: { id: 'neocd', name: 'NeoCD', systemLabel: 'Neo Geo CD', sramExtension: 'srm' },
  // Classic Home / Handheld Additions
  melonds: { id: 'melonds', name: 'melonDS', systemLabel: 'Nintendo DS', sramExtension: 'sav' },
  desmume: { id: 'desmume', name: 'DeSmuME', systemLabel: 'Nintendo DS', sramExtension: 'sav' },
  pokemini: { id: 'pokemini', name: 'PokeMini', systemLabel: 'Pokémon Mini', sramExtension: 'srm' },
  a5200: { id: 'a5200', name: 'a5200', systemLabel: 'Atari 5200', sramExtension: 'srm' },
  prosystem: { id: 'prosystem', name: 'ProSystem', systemLabel: 'Atari 7800', sramExtension: 'srm' },
  freeintv: { id: 'freeintv', name: 'FreeIntv', systemLabel: 'Intellivision', sramExtension: 'srm' },
  vecx: { id: 'vecx', name: 'VecX', systemLabel: 'Vectrex', sramExtension: 'srm' },
  bluemsx: { id: 'bluemsx', name: 'blueMSX', systemLabel: 'MSX / Coleco / SG-1000', sramExtension: 'srm' },
  fmsx: { id: 'fmsx', name: 'fMSX', systemLabel: 'MSX / MSX2', sramExtension: 'srm' },
  // Engines / Homebrew
  prboom: { id: 'prboom', name: 'PrBoom', systemLabel: 'Doom Engine', sramExtension: 'srm' },
  nxengine: { id: 'nxengine', name: 'NXEngine', systemLabel: 'Cave Story', sramExtension: 'srm' },
  retro8: { id: 'retro8', name: 'Retro8', systemLabel: 'PICO-8 Fantasy Console', sramExtension: 'srm' },
  '2048': { id: '2048', name: '2048', systemLabel: 'Puzzle Homebrew', sramExtension: 'srm' },
};

export function formatCoreLabel(coreId: string): string {
  if (CORES[coreId]) return CORES[coreId].name;
  return coreId
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function getCoreDescriptor(coreId: string): CoreDescriptor {
  if (CORES[coreId]) return CORES[coreId];
  return {
    id: coreId,
    name: formatCoreLabel(coreId),
    systemLabel: 'Libretro Core',
    sramExtension: 'srm',
  };
}

export type CoreCategory = 'nintendo' | 'sega' | 'sony_3d' | 'arcade' | 'handheld' | 'other';

export interface RemoteCoreEntry {
  id: LibretroCoreId;
  name: string;
  systemLabel: string;
  category: CoreCategory;
  sizeBytes?: number;
  isCurated: boolean;
}

export interface RemoteCoreCatalogResult {
  cores: RemoteCoreEntry[];
  source: 'jsdelivr-cdn' | 'github-api' | 'curated';
  build: CoreBuildInfo;
}

const FALLBACK_BUILD: CoreBuildInfo = {
  ref: CORE_BUILD_BRANCH,
  label: 'nightly (main)',
  source: 'fallback',
};

let latestBuildCache: CoreBuildInfo | null = null;
let latestBuildPromise: Promise<CoreBuildInfo> | null = null;

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveLatestCoreBuild(forceRefresh = false): Promise<CoreBuildInfo> {
  if (latestBuildCache && !forceRefresh) {
    return latestBuildCache;
  }
  if (latestBuildPromise && !forceRefresh) {
    return latestBuildPromise;
  }

  const run = async (): Promise<CoreBuildInfo> => {
    // 1. Primary: resolve latest commit SHA on main so jsDelivr serves the freshest nightly mirror without stale caching
    try {
      const res = await fetchWithTimeout(
        `https://api.github.com/repos/${CORE_BUILD_REPO}/commits/${CORE_BUILD_BRANCH}`,
        { headers: { Accept: 'application/vnd.github+json' } },
        5500
      );
      if (res.ok) {
        const data = await res.json();
        const sha = typeof data?.sha === 'string' ? data.sha.trim() : '';
        if (/^[a-f0-9]{40}$/i.test(sha)) {
          const shortSha = sha.slice(0, 7);
          const dateStr =
            typeof data?.commit?.committer?.date === 'string'
              ? data.commit.committer.date
              : typeof data?.commit?.author?.date === 'string'
                ? data.commit.author.date
                : undefined;
          const info: CoreBuildInfo = {
            ref: sha,
            shortSha,
            updatedAt: dateStr,
            label: `nightly · ${shortSha}`,
            source: 'github-nightly',
          };
          latestBuildCache = info;
          return info;
        }
      }
    } catch {
      // fall through to jsDelivr package metadata
    }

    // 2. Fallback: latest tagged release reported by jsDelivr metadata API
    try {
      const res = await fetchWithTimeout(
        `https://data.jsdelivr.com/v1/packages/gh/${CORE_BUILD_REPO}`,
        {},
        5500
      );
      if (res.ok) {
        const data = await res.json();
        const latestVersion =
          Array.isArray(data?.versions) && typeof data.versions[0]?.version === 'string'
            ? data.versions[0].version.trim()
            : '';
        if (latestVersion) {
          const info: CoreBuildInfo = {
            ref: latestVersion,
            label: `latest · ${latestVersion}`,
            source: 'jsdelivr-latest',
          };
          latestBuildCache = info;
          return info;
        }
      }
    } catch {
      // fall through to main branch fallback
    }

    return FALLBACK_BUILD;
  };

  latestBuildPromise = run();
  try {
    return await latestBuildPromise;
  } finally {
    latestBuildPromise = null;
  }
}

export function getCoreCategory(coreId: string, systemLabel = ''): CoreCategory {
  const s = `${coreId} ${systemLabel}`.toLowerCase();
  if (
    s.includes('nes') ||
    s.includes('snes') ||
    s.includes('famicom') ||
    s.includes('n64') ||
    s.includes('mupen') ||
    s.includes('virtual boy') ||
    s.includes('mednafen_vb') ||
    s.includes('game & watch')
  ) {
    return 'nintendo';
  }
  if (
    s.includes('gba') ||
    s.includes('game boy') ||
    s.includes('gambatte') ||
    s.includes('gearboy') ||
    s.includes('doublecherry') ||
    s.includes('lynx') ||
    s.includes('handy') ||
    s.includes('wswan') ||
    s.includes('wonderswan') ||
    s.includes('ngp') ||
    s.includes('neopop') ||
    s.includes('pokemon') ||
    s.includes('pokemini')
  ) {
    return 'handheld';
  }
  if (
    s.includes('sega') ||
    s.includes('genesis') ||
    s.includes('mega drive') ||
    s.includes('picodrive') ||
    s.includes('clownmdemu') ||
    s.includes('gearsystem') ||
    s.includes('master system') ||
    s.includes('game gear') ||
    s.includes('32x') ||
    s.includes('saturn') ||
    s.includes('dreamcast')
  ) {
    return 'sega';
  }
  if (
    s.includes('playstation') ||
    s.includes('pcsx') ||
    s.includes('ps1') ||
    s.includes('3do') ||
    s.includes('opera') ||
    s.includes('duckstation') ||
    s.includes('swanstation') ||
    s.includes('ppsspp')
  ) {
    return 'sony_3d';
  }
  if (
    s.includes('arcade') ||
    s.includes('mame') ||
    s.includes('fbneo') ||
    s.includes('fbalpha') ||
    s.includes('cps') ||
    s.includes('neogeo') ||
    s.includes('neocd')
  ) {
    return 'arcade';
  }
  return 'other';
}

let remoteCatalogCache: RemoteCoreCatalogResult | null = null;

function buildEntry(coreId: string, sizeBytes?: number): RemoteCoreEntry {
  const curated = CORES[coreId];
  const systemLabel = curated ? curated.systemLabel : 'Libretro Emscripten Core';
  return {
    id: coreId,
    name: curated ? curated.name : formatCoreLabel(coreId),
    systemLabel,
    category: getCoreCategory(coreId, systemLabel),
    sizeBytes,
    isCurated: Boolean(curated),
  };
}

function sortCoreEntries(entries: RemoteCoreEntry[]): RemoteCoreEntry[] {
  return entries.sort((a, b) => {
    if (a.isCurated !== b.isCurated) return a.isCurated ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function fetchRemoteCoreCatalog(
  forceRefresh = false
): Promise<RemoteCoreCatalogResult> {
  const build = await resolveLatestCoreBuild(forceRefresh);
  if (remoteCatalogCache && !forceRefresh && remoteCatalogCache.build.ref === build.ref) {
    return remoteCatalogCache;
  }

  // 1. Primary: jsDelivr CDN package file listing at the resolved latest nightly ref
  try {
    const jsDelivrCatalogUrl = `https://data.jsdelivr.com/v1/packages/gh/${CORE_BUILD_REPO}@${encodeURIComponent(build.ref)}?structure=flat`;
    const res = await fetchWithTimeout(jsDelivrCatalogUrl, {}, 8000);
    if (res.ok) {
      const data = await res.json();
      const files: unknown[] = Array.isArray(data?.files) ? data.files : [];
      const map = new Map<string, RemoteCoreEntry>();
      for (const f of files) {
        if (!f || typeof f !== 'object') continue;
        const entry = f as { name?: unknown; size?: unknown };
        if (typeof entry.name !== 'string') continue;
        const match = entry.name.match(/^\/retroarch\/([A-Za-z0-9_.-]+?)_libretro\.zip$/i);
        if (!match) continue;
        const coreId = match[1];
        map.set(coreId, buildEntry(coreId, typeof entry.size === 'number' ? entry.size : undefined));
      }
      if (map.size > 0) {
        const result: RemoteCoreCatalogResult = {
          cores: sortCoreEntries(Array.from(map.values())),
          source: 'jsdelivr-cdn',
          build,
        };
        remoteCatalogCache = result;
        return result;
      }
    }
  } catch {
    // fall through to GitHub API fallback
  }

  // 2. Fallback: GitHub API directory listing at the resolved latest ref
  try {
    const githubApiUrl = `https://api.github.com/repos/${CORE_BUILD_REPO}/contents/retroarch?ref=${encodeURIComponent(build.ref)}`;
    const res = await fetchWithTimeout(
      githubApiUrl,
      { headers: { Accept: 'application/vnd.github+json' } },
      8000
    );
    if (res.ok) {
      const items = await res.json();
      if (Array.isArray(items)) {
        const map = new Map<string, RemoteCoreEntry>();
        for (const item of items) {
          if (!item || typeof item.name !== 'string' || !item.name.endsWith('_libretro.zip')) {
            continue;
          }
          const coreId = item.name.slice(0, -'_libretro.zip'.length);
          map.set(
            coreId,
            buildEntry(coreId, typeof item.size === 'number' ? item.size : undefined)
          );
        }
        if (map.size > 0) {
          const result: RemoteCoreCatalogResult = {
            cores: sortCoreEntries(Array.from(map.values())),
            source: 'github-api',
            build,
          };
          remoteCatalogCache = result;
          return result;
        }
      }
    }
  } catch {
    // fall through to curated fallback
  }

  // 3. Offline fallback: built-in curated catalog
  return {
    cores: sortCoreEntries(Object.keys(CORES).map((id) => buildEntry(id))),
    source: 'curated',
    build,
  };
}

export function volumePercentToDb(percent: number): number {
  const clamped = Math.max(0, Math.min(100, percent));
  if (clamped <= 0) return -80;
  return Math.max(-40, Math.min(0, Math.round(20 * Math.log10(clamped / 100) * 10) / 10));
}

export const SYSTEMS: Record<SystemId, SystemDescriptor> = {
  nes: {
    id: 'nes',
    label: 'Nintendo Entertainment System',
    shortLabel: 'NES',
    extensions: ['.nes', '.fds', '.unf', '.unif', '.nes2'],
    defaultCore: 'fceumm',
    alternateCores: ['nestopia', 'quicknes'],
    biosHint: 'FDS games require disksys.rom in BIOS cache',
  },
  snes: {
    id: 'snes',
    label: 'Super Nintendo',
    shortLabel: 'SNES',
    extensions: ['.sfc', '.smc', '.fig', '.swc', '.bs'],
    defaultCore: 'snes9x',
    alternateCores: ['snes9x2010', 'snes9x2005', 'snes9x2002'],
  },
  gb: {
    id: 'gb',
    label: 'Game Boy',
    shortLabel: 'GB',
    extensions: ['.gb', '.dmg'],
    defaultCore: 'gambatte',
    alternateCores: ['mgba', 'gearboy', 'DoubleCherryGB'],
  },
  gbc: {
    id: 'gbc',
    label: 'Game Boy Color',
    shortLabel: 'GBC',
    extensions: ['.gbc', '.sgb'],
    defaultCore: 'gambatte',
    alternateCores: ['mgba', 'gearboy', 'DoubleCherryGB'],
  },
  gba: {
    id: 'gba',
    label: 'Game Boy Advance',
    shortLabel: 'GBA',
    extensions: ['.gba', '.agb'],
    defaultCore: 'mgba',
    alternateCores: [],
  },
  nds: {
    id: 'nds',
    label: 'Nintendo DS',
    shortLabel: 'NDS',
    extensions: ['.nds'],
    defaultCore: 'melonds',
    alternateCores: ['desmume'],
    biosHint: 'Optional bios7.bin / bios9.bin / firmware.bin improve compatibility',
  },
  vb: {
    id: 'vb',
    label: 'Virtual Boy',
    shortLabel: 'VB',
    extensions: ['.vb', '.vboy'],
    defaultCore: 'mednafen_vb',
    alternateCores: [],
  },
  pokemini: {
    id: 'pokemini',
    label: 'Pokémon Mini',
    shortLabel: 'PokeMini',
    extensions: ['.min'],
    defaultCore: 'pokemini',
    alternateCores: [],
  },
  gw: {
    id: 'gw',
    label: 'Game & Watch',
    shortLabel: 'G&W',
    extensions: ['.mgw'],
    defaultCore: 'gw',
    alternateCores: [],
  },
  ngp: {
    id: 'ngp',
    label: 'Neo Geo Pocket / Color',
    shortLabel: 'NGP/C',
    extensions: ['.ngp', '.ngc', '.npc'],
    defaultCore: 'mednafen_ngp',
    alternateCores: [],
  },
  neocd: {
    id: 'neocd',
    label: 'Neo Geo CD',
    shortLabel: 'NeoCD',
    extensions: ['.chd', '.cue'],
    defaultCore: 'neocd',
    alternateCores: [],
    biosHint: 'Requires neocd_z.rom / neocd.bin BIOS in BIOS cache',
  },
  wswan: {
    id: 'wswan',
    label: 'WonderSwan / Color',
    shortLabel: 'WS/C',
    extensions: ['.ws', '.wsc', '.pc2'],
    defaultCore: 'mednafen_wswan',
    alternateCores: [],
  },
  lynx: {
    id: 'lynx',
    label: 'Atari Lynx',
    shortLabel: 'Lynx',
    extensions: ['.lnx', '.lyx'],
    defaultCore: 'mednafen_lynx',
    alternateCores: ['handy'],
    biosHint: 'Optional lynxboot.img BIOS improves compatibility',
  },
  genesis: {
    id: 'genesis',
    label: 'Sega Genesis / Mega Drive',
    shortLabel: 'Genesis',
    extensions: ['.md', '.gen', '.smd'],
    defaultCore: 'genesis_plus_gx',
    alternateCores: ['genesis_plus_gx_wide', 'picodrive', 'clownmdemu'],
  },
  sega32x: {
    id: 'sega32x',
    label: 'Sega 32X',
    shortLabel: '32X',
    extensions: ['.32x'],
    defaultCore: 'picodrive',
    alternateCores: [],
  },
  sms: {
    id: 'sms',
    label: 'Sega Master System',
    shortLabel: 'SMS',
    extensions: ['.sms'],
    defaultCore: 'genesis_plus_gx',
    alternateCores: ['gearsystem', 'picodrive'],
  },
  gg: {
    id: 'gg',
    label: 'Sega Game Gear',
    shortLabel: 'GG',
    extensions: ['.gg'],
    defaultCore: 'genesis_plus_gx',
    alternateCores: ['gearsystem'],
  },
  sg1000: {
    id: 'sg1000',
    label: 'Sega SG-1000',
    shortLabel: 'SG-1000',
    extensions: ['.sg'],
    defaultCore: 'gearsystem',
    alternateCores: ['genesis_plus_gx', 'bluemsx'],
  },
  pce: {
    id: 'pce',
    label: 'PC Engine / TurboGrafx-16',
    shortLabel: 'PCE',
    extensions: ['.pce'],
    defaultCore: 'mednafen_pce_fast',
    alternateCores: ['geargrafx'],
    biosHint: 'CD games require syscard3.pce in BIOS cache',
  },
  supergrafx: {
    id: 'supergrafx',
    label: 'PC Engine SuperGrafx',
    shortLabel: 'SGX',
    extensions: ['.sgx'],
    defaultCore: 'geargrafx',
    alternateCores: ['mednafen_pce_fast'],
  },
  n64: {
    id: 'n64',
    label: 'Nintendo 64',
    shortLabel: 'N64',
    extensions: ['.n64', '.z64', '.v64'],
    defaultCore: 'mupen64plus_next',
    alternateCores: [],
  },
  ps1: {
    id: 'ps1',
    label: 'PlayStation',
    shortLabel: 'PS1',
    extensions: ['.chd', '.pbp', '.cue', '.iso', '.m3u'],
    defaultCore: 'pcsx_rearmed',
    alternateCores: [],
    biosHint: 'Optional scph5501.bin / scph1001.bin improves compatibility',
  },
  '3do': {
    id: '3do',
    label: '3DO Interactive',
    shortLabel: '3DO',
    extensions: ['.iso', '.chd', '.cue'],
    defaultCore: 'opera',
    alternateCores: [],
    biosHint: 'Requires panafz10.bin or panafz1.bin BIOS in BIOS cache',
  },
  atari2600: {
    id: 'atari2600',
    label: 'Atari 2600',
    shortLabel: 'A2600',
    extensions: ['.a26'],
    defaultCore: 'stella2014',
    alternateCores: [],
  },
  atari5200: {
    id: 'atari5200',
    label: 'Atari 5200',
    shortLabel: 'A5200',
    extensions: ['.a52'],
    defaultCore: 'a5200',
    alternateCores: [],
    biosHint: 'Requires 5200.rom BIOS in BIOS cache',
  },
  atari7800: {
    id: 'atari7800',
    label: 'Atari 7800',
    shortLabel: 'A7800',
    extensions: ['.a78'],
    defaultCore: 'prosystem',
    alternateCores: [],
  },
  coleco: {
    id: 'coleco',
    label: 'ColecoVision',
    shortLabel: 'Coleco',
    extensions: ['.col', '.cv'],
    defaultCore: 'gearcoleco',
    alternateCores: ['bluemsx'],
    biosHint: 'Requires colecovision.rom BIOS in BIOS cache',
  },
  intellivision: {
    id: 'intellivision',
    label: 'Mattel Intellivision',
    shortLabel: 'INTV',
    extensions: ['.int', '.itv'],
    defaultCore: 'freeintv',
    alternateCores: [],
    biosHint: 'Requires exec.bin and grom.bin BIOS in BIOS cache',
  },
  vectrex: {
    id: 'vectrex',
    label: 'Vectrex',
    shortLabel: 'Vectrex',
    extensions: ['.vec'],
    defaultCore: 'vecx',
    alternateCores: [],
  },
  msx: {
    id: 'msx',
    label: 'MSX / MSX2',
    shortLabel: 'MSX',
    extensions: ['.mx1', '.mx2', '.dsk'],
    defaultCore: 'bluemsx',
    alternateCores: ['fmsx'],
  },
  pico8: {
    id: 'pico8',
    label: 'PICO-8 Fantasy Console',
    shortLabel: 'PICO-8',
    extensions: ['.p8'],
    defaultCore: 'retro8',
    alternateCores: [],
  },
  arcade: {
    id: 'arcade',
    label: 'Arcade (FBNeo)',
    shortLabel: 'Arcade',
    extensions: ['.zip', '.7z'],
    defaultCore: 'fbneo',
    alternateCores: [
      'fbalpha2012',
      'fbalpha2012_cps1',
      'fbalpha2012_cps2',
      'fbalpha2012_neogeo',
      'mame2003_plus',
      'mame2003',
      'mame2000',
    ],
    biosHint: 'Neo Geo games require neogeo.zip in BIOS cache',
  },
};

export const XBOX_ROM_WARNING_BYTES = 48 * 1024 * 1024; // 48 MB
export const XBOX_MAX_SINGLE_ROM_BYTES = 256 * 1024 * 1024; // 256 MB hard guard for Xbox Edge UWP

export function isHeavyCore(coreId: LibretroCoreId): boolean {
  return (
    coreId === 'mupen64plus_next' ||
    coreId === 'pcsx_rearmed' ||
    coreId === 'melonds' ||
    coreId === 'desmume' ||
    coreId === 'fbneo' ||
    coreId === 'mame2003_plus' ||
    coreId === 'mame2003' ||
    coreId === 'opera' ||
    coreId === 'neocd'
  );
}

export function isXboxEdgeBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /xbox/i.test(ua);
}

export const ROM_EXTENSIONS = new Set<string>([
  ...Object.values(SYSTEMS).flatMap((s) => s.extensions),
  '.bin',
  '.rom',
]);

export const SAVE_EXTENSIONS = new Set<string>([
  '.srm',
  '.sav',
  '.state',
  '.st0',
  '.st1',
  '.st2',
  '.st3',
  '.st4',
  '.ngf',
  '.eep',
  '.fla',
  '.rtc',
  '.dsv',
]);

export const BIOS_EXTENSIONS = new Set<string>([
  '.bios',
  '.dat',
  '.ic1',
  '.ic2',
  '.bios7',
  '.bios9',
  '.img',
]);

const KNOWN_BIOS_FILES = new Set<string>([
  'scph5500.bin',
  'scph5501.bin',
  'scph5502.bin',
  'scph1001.bin',
  'scph7001.bin',
  'psxonpsp660.bin',
  'neogeo.zip',
  'neocd_z.rom',
  'neocd.bin',
  'disksys.rom',
  'syscard3.pce',
  'gba_bios.bin',
  'gb_bios.bin',
  'gbc_bios.bin',
  'sgb_bios.bin',
  'bios7.bin',
  'bios9.bin',
  'firmware.bin',
  'lynxboot.img',
  'colecovision.rom',
  '5200.rom',
  'exec.bin',
  'grom.bin',
  'panafz10.bin',
  'panafz1.bin',
  'bios_cd_u.bin',
  'bios_cd_e.bin',
  'bios_cd_j.bin',
  'bios_u.sms',
  'bios_e.sms',
  'bios_j.sms',
  'bios.gg',
  '64dd_ipl.bin',
]);

export const KNOWN_BIOS_BY_SYSTEM: Partial<Record<SystemId, string[]>> = {
  ps1: ['scph5501.bin', 'scph5500.bin', 'scph5502.bin', 'scph1001.bin', 'psxonpsp660.bin'],
  arcade: ['neogeo.zip'],
  neocd: ['neocd_z.rom', 'neocd.bin'],
  pce: ['syscard3.pce'],
  supergrafx: ['syscard3.pce'],
  nes: ['disksys.rom'],
  gba: ['gba_bios.bin'],
  gbc: ['gbc_bios.bin'],
  gb: ['gb_bios.bin'],
  nds: ['bios7.bin', 'bios9.bin', 'firmware.bin'],
  lynx: ['lynxboot.img'],
  coleco: ['colecovision.rom'],
  atari5200: ['5200.rom'],
  intellivision: ['exec.bin', 'grom.bin'],
  '3do': ['panafz10.bin', 'panafz1.bin'],
  genesis: ['bios_CD_U.bin', 'bios_CD_E.bin', 'bios_CD_J.bin'],
  sms: ['bios_U.sms', 'bios_E.sms', 'bios_J.sms'],
  gg: ['bios.gg'],
};

export function isBiosFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (KNOWN_BIOS_FILES.has(lower)) return true;
  if (BIOS_EXTENSIONS.has(getExtension(fileName))) return true;
  if (lower.includes('bios') || lower.startsWith('scph') || lower.includes('syscard')) return true;
  return false;
}

export function parseCoreIdFromZipName(fileName: string): LibretroCoreId | null {
  const match = fileName.match(/^([A-Za-z0-9_]+?)_libretro\.zip$/i);
  if (!match) return null;
  const rawId = match[1];
  if (rawId in CORES) return rawId;
  const lowerMatch = Object.keys(CORES).find((k) => k.toLowerCase() === rawId.toLowerCase());
  return lowerMatch || rawId;
}

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return '';
  return fileName.slice(idx).toLowerCase();
}

export function getBaseName(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  if (idx === -1) return fileName;
  return fileName.slice(0, idx);
}

export function isRomFileName(fileName: string): boolean {
  return ROM_EXTENSIONS.has(getExtension(fileName));
}

export function isSaveFileName(fileName: string): boolean {
  const ext = getExtension(fileName);
  return SAVE_EXTENSIONS.has(ext) || /\.state\d*$/i.test(fileName);
}

export function isSramFileName(fileName: string): boolean {
  const ext = getExtension(fileName);
  return ext === '.srm' || ext === '.sav';
}

export function isStateFileName(fileName: string): boolean {
  const ext = getExtension(fileName);
  return ext === '.state' || /^\.st\d+$/i.test(ext) || /\.state\d*$/i.test(fileName);
}

export function detectSystemFromFileName(fileName: string, folderHint?: string): SystemId {
  const ext = getExtension(fileName);
  const hint = (folderHint || '').toLowerCase();

  if (ext === '.zip' || ext === '.7z' || ext === '.bin' || ext === '.rom' || ext === '.chd' || ext === '.cue' || ext === '.iso') {
    if (hint.includes('ngp') || hint.includes('ngc') || hint.includes('neo geo pocket') || hint.includes('neogeo pocket')) return 'ngp';
    if (hint.includes('neocd') || hint.includes('neo geo cd') || hint.includes('neogeo cd')) return 'neocd';
    if (hint.includes('wswan') || hint.includes('wonderswan')) return 'wswan';
    if (hint.includes('lynx')) return 'lynx';
    if (hint.includes('virtual boy') || hint.includes('vboy') || /\bvb\b/.test(hint)) return 'vb';
    if (hint.includes('pokemini') || hint.includes('pokemon mini')) return 'pokemini';
    if (hint.includes('nds') || hint.includes('nintendo ds')) return 'nds';
    if (hint.includes('3do')) return '3do';
    if (hint.includes('32x')) return 'sega32x';
    if (hint.includes('sg-1000') || hint.includes('sg1000')) return 'sg1000';
    if (hint.includes('sms') || hint.includes('master system')) return 'sms';
    if (hint.includes('game gear') || /\bgg\b/.test(hint)) return 'gg';
    if (hint.includes('supergrafx') || /\bsgx\b/.test(hint)) return 'supergrafx';
    if (hint.includes('pce') || hint.includes('pc engine') || hint.includes('turbografx')) return 'pce';
    if (hint.includes('coleco')) return 'coleco';
    if (hint.includes('intellivision') || hint.includes('intv')) return 'intellivision';
    if (hint.includes('vectrex')) return 'vectrex';
    if (hint.includes('msx')) return 'msx';
    if (hint.includes('7800')) return 'atari7800';
    if (hint.includes('5200')) return 'atari5200';
    if (hint.includes('2600') || hint.includes('atari')) return 'atari2600';
    if (hint.includes('snes') || hint.includes('super')) return 'snes';
    if (hint.includes('nes') && !hint.includes('snes') && !hint.includes('genesis')) return 'nes';
    if (hint.includes('gba') || hint.includes('advance')) return 'gba';
    if (hint.includes('gbc')) return 'gbc';
    if (hint.includes('gb') && !hint.includes('gba')) return 'gb';
    if (hint.includes('genesis') || hint.includes('mega')) return 'genesis';
    if (hint.includes('n64')) return 'n64';
    if (hint.includes('ps1') || hint.includes('psx') || hint.includes('playstation')) return 'ps1';
    if (ext === '.chd' || ext === '.cue' || ext === '.iso') return 'ps1';
    if (ext === '.bin' || ext === '.rom') return 'genesis';
    return 'arcade';
  }

  for (const sys of Object.values(SYSTEMS)) {
    if (sys.extensions.includes(ext)) {
      return sys.id;
    }
  }
  return 'snes';
}

export function cleanRomTitle(fileName: string): string {
  return getBaseName(fileName)
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/_/g, ' ')
    .trim() || getBaseName(fileName);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value >= 100 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeTime(timestamp: number | string): string {
  const ms = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
  if (!Number.isFinite(ms)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

export function formatDateTime(timestamp: number | string | undefined | null): string {
  if (timestamp === undefined || timestamp === null) return 'Never';
  const ms = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
  if (!Number.isFinite(ms)) return 'Unknown';
  const dt = new Date(ms);
  return `${formatRelativeTime(ms)} (${dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })})`;
}

export function getSaveComparisonLabel(
  localMs?: number | null,
  cloudMs?: number | null
): 'local-newer' | 'cloud-newer' | 'same' | 'local-only' | 'cloud-only' {
  if (!localMs && cloudMs) return 'cloud-only';
  if (localMs && !cloudMs) return 'local-only';
  if (!localMs && !cloudMs) return 'local-only';
  const diff = (localMs || 0) - (cloudMs || 0);
  if (diff > 5000) return 'local-newer';
  if (diff < -5000) return 'cloud-newer';
  return 'same';
}
