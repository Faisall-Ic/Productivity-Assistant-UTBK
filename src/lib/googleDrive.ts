/**
 * Google Drive Pro (5 TB) Integration for Faisal's UTBK Bank Soal (7 Subtes).
 * Uses direct browser -> Google Drive Resumable Upload API so large 100-300 MB PDFs
 * bypass Vercel's 4.5 MB limit completely and sync across iPhone & Laptop at $0 cost.
 */
import type { SubtesCode } from '../types/models';

const DRIVE_TOKEN_KEY = 'fpa_gdrive_access_token';
const DRIVE_EXPIRES_KEY = 'fpa_gdrive_token_expires';
const ROOT_FOLDER_NAME = 'Faisal UTBK Bank Soal';

export function saveDriveAccessToken(token: string, expiresInSeconds = 3300): void {
  try {
    localStorage.setItem(DRIVE_TOKEN_KEY, token);
    localStorage.setItem(DRIVE_EXPIRES_KEY, String(Date.now() + expiresInSeconds * 1000));
  } catch {
    // ignore storage errors
  }
}

export function getDriveAccessToken(): string | null {
  try {
    const token = localStorage.getItem(DRIVE_TOKEN_KEY) || sessionStorage.getItem(DRIVE_TOKEN_KEY);
    const exp = Number(
      localStorage.getItem(DRIVE_EXPIRES_KEY) || sessionStorage.getItem(DRIVE_EXPIRES_KEY) || 0
    );
    if (!token || Date.now() >= exp - 60_000) return null;
    return token;
  } catch {
    return null;
  }
}

export function clearDriveAccessToken(): void {
  try {
    localStorage.removeItem(DRIVE_TOKEN_KEY);
    localStorage.removeItem(DRIVE_EXPIRES_KEY);
    sessionStorage.removeItem(DRIVE_TOKEN_KEY);
    sessionStorage.removeItem(DRIVE_EXPIRES_KEY);
  } catch {
    // ignore
  }
}

/**
 * Silently requests a fresh Google Drive access token from `/api/drive-token`
 * using the verified owner's Firebase ID Token (no Google login popup needed!).
 */
export async function fetchSilentServerDriveToken(
  firebaseIdToken: string
): Promise<{ configured: boolean; accessToken?: string; expiresIn?: number }> {
  try {
    const res = await fetch('/api/drive-token', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseIdToken}`,
        'Content-Type': 'application/json',
      },
    });
    if (!res.ok) return { configured: false };
    const data = (await res.json()) as {
      configured?: boolean;
      accessToken?: string;
      expiresIn?: number;
    };
    if (data.configured && data.accessToken) {
      saveDriveAccessToken(data.accessToken, data.expiresIn || 3300);
      return {
        configured: true,
        accessToken: data.accessToken,
        expiresIn: data.expiresIn || 3300,
      };
    }
    return { configured: Boolean(data.configured) };
  } catch {
    return { configured: false };
  }
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearDriveAccessToken();
    throw new Error('Sesi Google Drive kedaluwarsa. Klik "Hubungkan Google Drive" sekali lagi ya.');
  }
  return res;
}

async function findOrCreateFolder(
  token: string,
  name: string,
  parentId?: string
): Promise<string> {
  const escaped = name.replace(/'/g, "\\'");
  const qParts = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${escaped}'`,
    `trashed = false`,
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
    qParts.join(' and ')
  )}&fields=files(id,name)&pageSize=1`;

  const listRes = await driveFetch(listUrl, token);
  if (listRes.ok) {
    const data = (await listRes.json()) as { files?: Array<{ id: string }> };
    if (data.files?.[0]?.id) return data.files[0].id;
  }

  const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Gagal membuat folder Google Drive "${name}" (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

/**
 * Upload a PDF or image directly from browser to Faisal's 5 TB Google Drive
 * inside `Faisal UTBK Bank Soal / <SUBTES>` using Resumable Upload (supports 200+ MB files!).
 */
export async function uploadFileToDrive(
  file: File,
  subtes: SubtesCode | 'ALL',
  token: string,
  onProgress?: (pct: number) => void
): Promise<{ driveFileId: string; driveWebLink: string }> {
  onProgress?.(5);
  const rootId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const folderName = subtes === 'ALL' ? 'Campuran-7-Subtes' : subtes;
  const subFolderId = await findOrCreateFolder(token, folderName, rootId);
  onProgress?.(15);

  const mimeType =
    file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');

  // Step 1: Initiate resumable upload session
  const initRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink',
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: file.name,
        parents: [subFolderId],
      }),
    }
  );

  if (!initRes.ok) {
    throw new Error(`Gagal memulai upload ke Google Drive (${initRes.status}).`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive tidak mengembalikan upload session URL.');
  }

  // Step 2: Upload binary via XHR so we can emit real-time progress %
  const result = await new Promise<{ id: string; webViewLink?: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', mimeType);
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        const pct = Math.min(98, 15 + Math.round((ev.loaded / ev.total) * 83));
        onProgress?.(pct);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Respons upload Google Drive tidak valid.'));
        }
      } else {
        reject(new Error(`Upload Google Drive gagal (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Koneksi terputus saat mengunggah ke Google Drive.'));
    xhr.send(file);
  });

  onProgress?.(100);
  return {
    driveFileId: result.id,
    driveWebLink: result.webViewLink || `https://drive.google.com/file/d/${result.id}/view`,
  };
}

/**
 * Download PDF / image Blob from Google Drive for client-side pdf.js Smart Page Slicing or viewing.
 */
export async function downloadFileFromDrive(driveFileId: string, token: string): Promise<Blob> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    token
  );
  if (!res.ok) {
    throw new Error(`Gagal mengunduh file dari Google Drive (${res.status}).`);
  }
  return res.blob();
}

export async function moveFileSubtesFolderInDrive(
  driveFileId: string,
  newSubtes: SubtesCode | 'ALL',
  token: string
): Promise<void> {
  const rootId = await findOrCreateFolder(token, ROOT_FOLDER_NAME);
  const folderName = newSubtes === 'ALL' ? 'Campuran-7-Subtes' : newSubtes;
  const targetFolderId = await findOrCreateFolder(token, folderName, rootId);

  const metaRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?fields=parents`,
    token
  );
  if (!metaRes.ok) {
    throw new Error(`Gagal membaca folder file di Google Drive (${metaRes.status}).`);
  }
  const meta = (await metaRes.json()) as { parents?: string[] };
  const currentParents = (meta.parents || []).filter((p) => p !== targetFolderId);
  if ((meta.parents || []).includes(targetFolderId) && currentParents.length === 0) {
    return;
  }

  const params = new URLSearchParams({ addParents: targetFolderId, fields: 'id,parents' });
  if (currentParents.length > 0) {
    params.set('removeParents', currentParents.join(','));
  }

  const moveRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?${params.toString()}`,
    token,
    { method: 'PATCH' }
  );
  if (!moveRes.ok) {
    throw new Error(`Gagal memindahkan folder di Google Drive (${moveRes.status}).`);
  }
}

export async function deleteFileFromDrive(driveFileId: string, token: string): Promise<void> {
  try {
    await driveFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
      token,
      { method: 'DELETE' }
    );
  } catch {
    // ignore cleanup failures
  }
}

/**
 * Extract Google Drive file ID from a pasted Google Drive share URL
 * (e.g. https://drive.google.com/file/d/<ID>/view or ?id=<ID>).
 */
export function extractDriveFileIdFromUrl(url: string): string | null {
  const trimmed = url.trim();
  const matchD = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]{15,})/);
  if (matchD) return matchD[1];
  const matchParam = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (matchParam) return matchParam[1];
  return null;
}
