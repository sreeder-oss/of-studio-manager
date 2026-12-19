import {
  DRIVE_ROOT_MEDIA_FOLDER_ID,
  type DriveMediaItem,
} from '../data/driveCatalog';

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gisScriptPromise) return gisScriptPromise;

  gisScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script.'));
    document.head.appendChild(script);
  });
  return gisScriptPromise;
}

export async function requestDriveAccessToken(clientId: string): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('Add your Google OAuth Client ID (or Google Drive API Key) in Settings first.');
  }
  await loadGoogleIdentityScript();
  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google OAuth client did not initialize.');
  }

  return new Promise((resolve, reject) => {
    const tokenClient = window.google!.accounts!.oauth2!.initTokenClient({
      client_id: clientId.trim(),
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error || 'Google Drive sign-in was cancelled.'));
          return;
        }
        resolve(response.access_token);
      },
    });
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  thumbnailLink?: string;
  webViewLink?: string;
}

function slugifyFolder(name: string): string {
  const cleaned = name.replace(/^\d+\s*[-–—]\s*/, '').trim();
  return cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'general';
}

function cleanFolderLabel(name: string): string {
  return name.replace(/^\d+\s*[-–—]\s*/, '').trim() || name;
}

async function listDriveFolder(
  folderId: string,
  auth: { accessToken?: string; apiKey?: string }
): Promise<DriveApiFile[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent('files(id,name,mimeType,thumbnailLink,webViewLink)');
  const keyParam = auth.apiKey ? `&key=${encodeURIComponent(auth.apiKey)}` : '';
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=100&orderBy=name${keyParam}`;

  const headers: Record<string, string> = {};
  if (auth.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  }

  const resp = await fetch(url, { headers });
  if (!resp.ok) {
    if (resp.status === 401) {
      throw new Error('Google Drive session expired. Please reconnect in Settings.');
    }
    if (resp.status === 403) {
      throw new Error(
        'Google Drive denied access (403). If using an API Key, make sure the 04 - Images folder is set to "Anyone with the link can view", or use OAuth Client ID.'
      );
    }
    throw new Error(`Google Drive API error (${resp.status}).`);
  }

  const data = (await resp.json()) as { files?: DriveApiFile[] };
  return data.files || [];
}

/**
 * Recursively crawls `04 - Images, Infographics & Video` so root-level uploads
 * AND any newly created subfolders (e.g., 06 - Bentonville, 07 - ...) are auto-discovered.
 */
export async function fetchLiveDriveMedia(auth: {
  accessToken?: string;
  apiKey?: string;
}): Promise<DriveMediaItem[]> {
  const results: DriveMediaItem[] = [];

  async function crawl(
    folderId: string,
    catKey: string,
    catLabel: string,
    depth: number
  ): Promise<void> {
    if (depth > 3) return;
    const entries = await listDriveFolder(folderId, auth);
    const subfolders: DriveApiFile[] = [];

    for (const f of entries) {
      if (f.mimeType === 'application/vnd.google-apps.folder') {
        subfolders.push(f);
        continue;
      }
      const isMedia = f.mimeType.startsWith('image/') || f.mimeType.startsWith('video/');
      if (!isMedia) continue;

      const cleanTitle = f.name
        .replace(/\.[^.]+$/, '')
        .replace(/_/g, ' — ')
        .replace(/-/g, ' ');

      results.push({
        id: f.id,
        name: f.name,
        title: cleanTitle,
        category: catKey,
        categoryLabel: catLabel,
        mimeType: f.mimeType,
        isVideo: f.mimeType.startsWith('video/'),
        driveUrl: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
        // Upgrade thumbnail size from s220 to s640 when present
        thumbnailUrl: f.thumbnailLink
          ? f.thumbnailLink.replace(/=s\d+$/, '=s640')
          : undefined,
      });
    }

    for (const sf of subfolders) {
      await crawl(sf.id, slugifyFolder(sf.name), cleanFolderLabel(sf.name), depth + 1);
    }
  }

  await crawl(DRIVE_ROOT_MEDIA_FOLDER_ID, 'recent-uploads', 'New / Root Uploads', 0);
  return results;
}

export async function fetchDriveImageAsDataUrl(
  fileId: string,
  auth: { accessToken?: string; apiKey?: string }
): Promise<string | null> {
  try {
    const keyParam = auth.apiKey ? `&key=${encodeURIComponent(auth.apiKey)}` : '';
    const headers: Record<string, string> = {};
    if (auth.accessToken) {
      headers.Authorization = `Bearer ${auth.accessToken}`;
    }
    const resp = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media${keyParam}`,
      { headers }
    );
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Failed to read image blob'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
