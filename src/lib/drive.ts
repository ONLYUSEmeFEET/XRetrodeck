import type { DriveFileItem } from '../types';
import { getBaseName, isBiosFileName, isRomFileName, isSaveFileName } from './cores';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const SHORTCUT_MIME = 'application/vnd.google-apps.shortcut';
const DRIVE_FILE_FIELDS =
  'id,name,mimeType,size,modifiedTime,parents,md5Checksum,shortcutDetails(targetId,targetMimeType)';
export const DEFAULT_SAVES_FOLDER_NAME = 'XRetroDeck Saves';
const LEGACY_SAVES_FOLDER_NAME = 'Xbox RetroDeck Saves';
export const CONFIG_FILE_NAME = 'xretrodeck-config.json';

export class DriveAuthError extends Error {
  constructor(
    message = 'Your Google Drive session expired (Google tokens last about 1 hour or clear on reload). Your local saves are safe — sign in again to sync.'
  ) {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveApiError extends Error {
  status: number;
  reason?: string;

  constructor(message: string, status: number, reason?: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
    this.reason = reason;
  }
}

function isWriteAccessDenied(err: unknown): boolean {
  if (err instanceof DriveApiError) {
    if (err.status === 403 || err.status === 404) return true;
  }
  const msg = err instanceof Error ? err.message : '';
  return /not granted|write access|permission|not found|insufficient|forbidden/i.test(msg);
}

function mapDriveFile(raw: any): DriveFileItem {
  const isShortcut = raw.mimeType === SHORTCUT_MIME && raw.shortcutDetails?.targetId;
  const resolvedId = isShortcut ? String(raw.shortcutDetails.targetId) : raw.id;
  const resolvedMime = isShortcut
    ? String(raw.shortcutDetails.targetMimeType || 'application/octet-stream')
    : raw.mimeType || 'application/octet-stream';
  return {
    id: resolvedId,
    name: raw.name || 'XRetroDeck',
    mimeType: resolvedMime,
    size: Number(raw.size || 0),
    modifiedTime: raw.modifiedTime || new Date().toISOString(),
    parents: raw.parents,
    md5Checksum: raw.md5Checksum,
    isFolder: resolvedMime === FOLDER_MIME,
  };
}

async function driveFetch(url: string, accessToken: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new DriveAuthError();
  }

  if (!res.ok) {
    let detail = `Drive request failed (${res.status})`;
    let reason: string | undefined;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
      if (Array.isArray(errJson?.error?.errors) && errJson.error.errors[0]?.reason) {
        reason = String(errJson.error.errors[0].reason);
      }
    } catch {
      // ignore non-json body
    }
    throw new DriveApiError(detail, res.status, reason);
  }

  return res;
}

export async function listDriveFolder(
  accessToken: string,
  folderId: string = 'root',
  pageToken?: string
): Promise<{ files: DriveFileItem[]; nextPageToken?: string }> {
  const query = `'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`;
  const params = new URLSearchParams({
    q: query,
    pageSize: '200',
    orderBy: 'folder,name_natural',
    fields: `nextPageToken,files(${DRIVE_FILE_FIELDS})`,
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });
  if (pageToken) params.set('pageToken', pageToken);

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  const files = Array.isArray(data.files) ? data.files.map(mapDriveFile) : [];
  return { files, nextPageToken: data.nextPageToken };
}

export async function listSharedWithMe(
  accessToken: string
): Promise<DriveFileItem[]> {
  const params = new URLSearchParams({
    q: 'sharedWithMe = true and trashed = false',
    pageSize: '200',
    orderBy: 'folder,name_natural',
    fields: `files(${DRIVE_FILE_FIELDS})`,
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  return Array.isArray(data.files) ? data.files.map(mapDriveFile) : [];
}

export async function searchDriveFiles(
  accessToken: string,
  queryText: string,
  filterType: 'all' | 'roms' | 'saves' | 'bios' = 'all'
): Promise<DriveFileItem[]> {
  const clean = queryText.trim().replace(/'/g, "\\'");
  const clauses = ['trashed = false'];
  if (clean) {
    clauses.push(`name contains '${clean}'`);
  } else {
    clauses.push(`mimeType != '${FOLDER_MIME}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '150',
    orderBy: 'modifiedTime desc',
    fields: `files(${DRIVE_FILE_FIELDS})`,
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  const files: DriveFileItem[] = Array.isArray(data.files) ? data.files.map(mapDriveFile) : [];

  if (filterType === 'roms') {
    return files.filter((f) => f.isFolder || isRomFileName(f.name));
  }
  if (filterType === 'saves') {
    return files.filter((f) => f.isFolder || isSaveFileName(f.name));
  }
  if (filterType === 'bios') {
    return files.filter((f) => f.isFolder || isBiosFileName(f.name));
  }
  return files;
}

export async function findBiosFilesInDrive(
  accessToken: string,
  biosNames: string[],
  biosFolderId?: string
): Promise<DriveFileItem[]> {
  const wanted = new Set(biosNames.map((n) => n.toLowerCase()));
  if (wanted.size === 0) return [];

  if (biosFolderId) {
    const res = await listDriveFolder(accessToken, biosFolderId);
    const inFolder = res.files.filter((f) => !f.isFolder && wanted.has(f.name.toLowerCase()));
    if (inFolder.length > 0) return inFolder;
  }

  // Fallback: exact-name Drive query for each missing BIOS file
  const nameClauses = biosNames.map((n) => `name = '${n.replace(/'/g, "\\'")}'`);
  const params = new URLSearchParams({
    q: `trashed = false and mimeType != '${FOLDER_MIME}' and (${nameClauses.join(' or ')})`,
    pageSize: '25',
    fields: 'files(id,name,mimeType,size,modifiedTime,parents,md5Checksum)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  return Array.isArray(data.files) ? data.files.map(mapDriveFile) : [];
}

export async function findMatchingSavesInDrive(
  accessToken: string,
  romFileName: string,
  romFolderId?: string,
  savesFolderId?: string
): Promise<DriveFileItem[]> {
  const base = getBaseName(romFileName).replace(/'/g, "\\'");
  const clauses = [
    'trashed = false',
    `mimeType != '${FOLDER_MIME}'`,
    `name contains '${base}'`,
  ];

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,parents,md5Checksum)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  const mapped: DriveFileItem[] = Array.isArray(data.files) ? data.files.map(mapDriveFile) : [];
  const candidates = mapped.filter((f) => isSaveFileName(f.name));

  // Prefer files in the configured Saves folder first, then ROM folder, then most recently modified
  return candidates.sort((a, b) => {
    const aSaves = savesFolderId && a.parents?.includes(savesFolderId) ? 2 : 0;
    const bSaves = savesFolderId && b.parents?.includes(savesFolderId) ? 2 : 0;
    const aRom = romFolderId && a.parents?.includes(romFolderId) ? 1 : 0;
    const bRom = romFolderId && b.parents?.includes(romFolderId) ? 1 : 0;
    if (aSaves + aRom !== bSaves + bRom) return bSaves + bRom - (aSaves + aRom);
    return Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime);
  });
}

export async function downloadDriveFile(
  accessToken: string,
  fileId: string,
  expectedSize?: number,
  onProgress?: (loaded: number, total: number) => void,
  maxBytes?: number
): Promise<Blob> {
  if (maxBytes && expectedSize && expectedSize > maxBytes) {
    throw new Error(
      `File exceeds the safe single-file download limit (${Math.round(maxBytes / (1024 * 1024))} MB) for Xbox One Edge.`
    );
  }

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await driveFetch(url, accessToken);

  if (!res.body) {
    const blob = await res.blob();
    if (maxBytes && blob.size > maxBytes) {
      throw new Error(
        `File exceeds the safe single-file download limit (${Math.round(maxBytes / (1024 * 1024))} MB) for Xbox One Edge.`
      );
    }
    return blob;
  }

  const totalHeader = Number(res.headers.get('Content-Length') || expectedSize || 0);
  if (maxBytes && totalHeader > maxBytes) {
    await res.body.cancel().catch(() => {});
    throw new Error(
      `File exceeds the safe single-file download limit (${Math.round(maxBytes / (1024 * 1024))} MB) for Xbox One Edge.`
    );
  }

  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      loaded += value.byteLength;
      if (maxBytes && loaded > maxBytes) {
        await reader.cancel().catch(() => {});
        chunks.length = 0;
        throw new Error(
          `File exceeded the safe single-file download limit (${Math.round(maxBytes / (1024 * 1024))} MB) for Xbox One Edge.`
        );
      }
      chunks.push(value);
      onProgress?.(loaded, totalHeader || loaded);
    }
  }

  const blob = new Blob(chunks, {
    type: res.headers.get('Content-Type') || 'application/octet-stream',
  });
  chunks.length = 0;
  return blob;
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentId: string = 'root'
): Promise<DriveFileItem> {
  const trimmed = name.trim().slice(0, 120);
  if (!trimmed) {
    throw new Error('Enter a folder name.');
  }
  const metadata: Record<string, unknown> = {
    name: trimmed,
    mimeType: FOLDER_MIME,
  };
  if (parentId && parentId !== 'root') {
    metadata.parents = [parentId];
  }
  const createRes = await driveFetch(
    `${DRIVE_API_BASE}/files?fields=id,name,mimeType,size,modifiedTime,parents`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(metadata),
    }
  );
  return mapDriveFile(await createRes.json());
}

export async function getOrCreateSavesFolder(accessToken: string): Promise<DriveFileItem> {
  const params = new URLSearchParams({
    q: `(name = '${DEFAULT_SAVES_FOLDER_NAME}' or name = '${LEGACY_SAVES_FOLDER_NAME}') and mimeType = '${FOLDER_MIME}' and trashed = false`,
    pageSize: '10',
    fields: 'files(id,name,mimeType,size,modifiedTime,parents)',
  });

  const searchRes = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await searchRes.json();
  if (Array.isArray(data.files) && data.files.length > 0) {
    return mapDriveFile(data.files[0]);
  }

  return createDriveFolder(accessToken, DEFAULT_SAVES_FOLDER_NAME);
}

async function multipartUploadToDrive(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    blob: Blob;
    existingFileId?: string;
    folderId?: string;
    boundaryPrefix: string;
  }
): Promise<DriveFileItem> {
  const metadata: Record<string, unknown> = {
    name: options.name,
    mimeType: options.mimeType,
  };
  if (!options.existingFileId && options.folderId) {
    metadata.parents = [options.folderId];
  }

  const boundary = `${options.boundaryPrefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const delimiter = `--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const metadataPart = `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`;
  const mediaHeader = `${delimiter}Content-Type: ${options.mimeType}\r\n\r\n`;

  const body = new Blob([metadataPart, mediaHeader, options.blob, closeDelimiter], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const endpoint = options.existingFileId
    ? `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(options.existingFileId)}?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,parents`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,parents`;

  const res = await driveFetch(endpoint, accessToken, {
    method: options.existingFileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  return mapDriveFile(await res.json());
}

/**
 * Uploads a file using drive.file scope with safe fallbacks:
 * 1. PATCH existingFileId (if app-owned)
 * 2. POST new file into preferred folderId
 * 3. POST new file into existing XRetroDeck Saves folder (if different)
 * 4. Create a fresh app-owned XRetroDeck Saves folder and POST there
 */
async function uploadWithAppOwnedFallback(
  accessToken: string,
  options: {
    name: string;
    mimeType: string;
    blob: Blob;
    existingFileId?: string;
    folderId?: string;
    boundaryPrefix: string;
  }
): Promise<DriveFileItem> {
  // 1. Try in-place PATCH first if we have an existing Drive file ID.
  if (options.existingFileId) {
    try {
      return await multipartUploadToDrive(accessToken, options);
    } catch (err) {
      if (!isWriteAccessDenied(err)) throw err;
    }
  }

  // 2. Try creating a new file in the user's preferred folder (if set).
  const attemptedFolders = new Set<string>();
  if (options.folderId && options.folderId !== 'root') {
    attemptedFolders.add(options.folderId);
    try {
      return await multipartUploadToDrive(accessToken, {
        ...options,
        existingFileId: undefined,
        folderId: options.folderId,
      });
    } catch (err) {
      if (!isWriteAccessDenied(err)) throw err;
    }
  }

  // 3. Try the default XRetroDeck Saves folder (if not already tried).
  try {
    const savesFolder = await getOrCreateSavesFolder(accessToken);
    if (!attemptedFolders.has(savesFolder.id)) {
      attemptedFolders.add(savesFolder.id);
      return await multipartUploadToDrive(accessToken, {
        ...options,
        existingFileId: undefined,
        folderId: savesFolder.id,
      });
    }
  } catch (err) {
    if (!isWriteAccessDenied(err)) throw err;
  }

  // 4. Final fallback: create a brand-new app-owned XRetroDeck Saves folder so drive.file always permits writes.
  const freshFolder = await createDriveFolder(accessToken, DEFAULT_SAVES_FOLDER_NAME);
  return multipartUploadToDrive(accessToken, {
    ...options,
    existingFileId: undefined,
    folderId: freshFolder.id,
  });
}

export async function uploadSaveToDrive(
  accessToken: string,
  params: {
    fileName: string;
    blob: Blob;
    existingFileId?: string;
    folderId?: string;
  }
): Promise<DriveFileItem> {
  return uploadWithAppOwnedFallback(accessToken, {
    name: params.fileName,
    mimeType: 'application/octet-stream',
    blob: params.blob,
    existingFileId: params.existingFileId,
    folderId: params.folderId,
    boundaryPrefix: 'retrodeck',
  });
}

export async function findConfigInDrive(accessToken: string): Promise<DriveFileItem | null> {
  const params = new URLSearchParams({
    q: `(name = '${CONFIG_FILE_NAME}' or name = 'xbox-retrodeck-config.json') and mimeType != '${FOLDER_MIME}' and trashed = false`,
    pageSize: '10',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,size,modifiedTime,parents,md5Checksum)',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = await res.json();
  if (!Array.isArray(data.files) || data.files.length === 0) {
    return null;
  }
  return mapDriveFile(data.files[0]);
}

export async function downloadDriveConfig(accessToken: string, fileId: string): Promise<string> {
  const blob = await downloadDriveFile(accessToken, fileId, undefined, undefined, 256 * 1024);
  return blob.text();
}

export async function uploadConfigToDrive(
  accessToken: string,
  configJson: string,
  existingFileId?: string,
  folderId?: string
): Promise<DriveFileItem> {
  const blob = new Blob([configJson], { type: 'application/json' });
  return uploadWithAppOwnedFallback(accessToken, {
    name: CONFIG_FILE_NAME,
    mimeType: 'application/json',
    blob,
    existingFileId,
    folderId,
    boundaryPrefix: 'retrodeck_cfg',
  });
}
