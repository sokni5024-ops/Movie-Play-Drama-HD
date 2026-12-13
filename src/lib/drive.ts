import type { DriveFileSummary } from '../types/app';

export function extractDriveFileId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Avoid misidentifying non-Drive URLs that happen to have /folders/ or ?id=
  const isUrl = /^https?:\/\//i.test(trimmed);
  if (isUrl && !/drive\.google\.com|docs\.google\.com/i.test(trimmed)) {
    return null;
  }

  // Match /file/d/<ID>/ or /folders/<ID>
  const pathMatch = trimmed.match(/\/(?:file\/d|folders)\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch?.[1]) return pathMatch[1];

  // Match ?id=<ID> or &id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch?.[1]) return queryMatch[1];

  // Raw Drive file ID
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function getDriveEmbedUrl(fileId: string): string {
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview?autoplay=1`;
}

export function getDriveDirectStreamUrl(fileId: string): string {
  return `/api/drive-stream/${encodeURIComponent(fileId)}`;
}

export function getDriveThumbnailUrl(fileId: string): string {
  return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1000`;
}

export function isDirectVideoUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.endsWith('.mp4') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.m3u8') ||
    lower.includes('.mp4?') ||
    lower.includes('.webm?') ||
    lower.includes('.m3u8?')
  );
}

export type VideoLinkProvider =
  | 'google_drive'
  | 'youtube'
  | 'tiktok'
  | 'terabox'
  | 'x_twitter'
  | 'telegram'
  | 'dailymotion'
  | 'linkedin'
  | 'direct_mp4'
  | 'unknown';

export interface ResolvedVideoSource {
  valid: boolean;
  provider: VideoLinkProvider;
  providerLabel: string;
  driveFileId: string;
  normalizedUrl: string;
  embedUrl: string | null;
  streamUrl?: string | null;
  playbackMode: 'drive_embed' | 'direct_mp4';
  suggestedThumbnailUrl: string;
  externalOnlyFallback: boolean;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      const seg = u.pathname.split('/').filter(Boolean)[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const vParam = u.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) return vParam;
      const parts = u.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractTeraBoxSurl(input: string): { isTeraBox: boolean; surl: string | null; isDirectEmbed: boolean } {
  const trimmed = input.trim();
  if (!trimmed) return { isTeraBox: false, surl: null, isDirectEmbed: false };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isTeraBox =
      /(?:^|\.)(?:terabox|1024terabox|teraboxapp|teraboxlink|4funbox|mirrobox|nephobox|freeterabox|momerybox)\.[a-z]+$/i.test(
        host
      );
    if (!isTeraBox) return { isTeraBox: false, surl: null, isDirectEmbed: false };
    const isDirectEmbed = u.pathname.includes('/sharing/embed');
    const surlParam = u.searchParams.get('surl');
    if (surlParam) {
      return { isTeraBox: true, surl: surlParam, isDirectEmbed };
    }
    const shareMatch = u.pathname.match(/\/s\/([a-zA-Z0-9_-]+)/);
    if (shareMatch?.[1]) {
      const rawCode = shareMatch[1];
      const normalized = rawCode.startsWith('1') && rawCode.length > 10 ? rawCode.slice(1) : rawCode;
      return { isTeraBox: true, surl: normalized, isDirectEmbed };
    }
    return { isTeraBox: true, surl: null, isDirectEmbed };
  } catch {
    return { isTeraBox: false, surl: null, isDirectEmbed: false };
  }
}

export function extractXStatus(input: string): { isX: boolean; statusId: string | null } {
  const trimmed = input.trim();
  if (!trimmed) return { isX: false, statusId: null };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isX = /^(?:www\.|mobile\.)?(?:x\.com|twitter\.com|fxtwitter\.com|vxtwitter\.com)$/i.test(host);
    if (!isX) return { isX: false, statusId: null };
    const match = u.pathname.match(/\/status\/(\d+)/);
    return { isX: true, statusId: match?.[1] || null };
  } catch {
    return { isX: false, statusId: null };
  }
}

export function extractTelegramPost(input: string): {
  isTelegram: boolean;
  embedUrl: string | null;
  channelRef: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) return { isTelegram: false, embedUrl: null, channelRef: null };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isTelegram = /^(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)$/i.test(host);
    if (!isTelegram) return { isTelegram: false, embedUrl: null, channelRef: null };
    const parts = u.pathname.split('/').filter(Boolean);
    // Public post: t.me/<channel>/<msgId> or t.me/s/<channel>/<msgId>
    if (parts[0] === 's' && parts[1] && parts[2] && /^\d+$/.test(parts[2])) {
      return {
        isTelegram: true,
        embedUrl: `https://t.me/${encodeURIComponent(parts[1])}/${parts[2]}?embed=1&userpic=false&dark=1`,
        channelRef: `@${parts[1]}`,
      };
    }
    if (
      parts[0] &&
      parts[0] !== 'c' &&
      parts[0] !== 'joinchat' &&
      !parts[0].startsWith('+') &&
      parts[1] &&
      /^\d+$/.test(parts[1])
    ) {
      return {
        isTelegram: true,
        embedUrl: `https://t.me/${encodeURIComponent(parts[0])}/${parts[1]}?embed=1&userpic=false&dark=1`,
        channelRef: `@${parts[0]}`,
      };
    }
    return {
      isTelegram: true,
      embedUrl: null,
      channelRef: parts[0] && parts[0] !== 'c' && !parts[0].startsWith('+') ? `@${parts[0]}` : null,
    };
  } catch {
    return { isTelegram: false, embedUrl: null, channelRef: null };
  }
}

export function extractDailymotionVideo(input: string): {
  isDailymotion: boolean;
  videoId: string | null;
  embedUrl: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) return { isDailymotion: false, videoId: null, embedUrl: null };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isShort = host === 'dai.ly' || host.endsWith('.dai.ly');
    const isMain = host === 'dailymotion.com' || host.endsWith('.dailymotion.com');
    if (!isShort && !isMain) {
      return { isDailymotion: false, videoId: null, embedUrl: null };
    }

    let dmId: string | null = null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (isShort) {
      // dai.ly/x8abc... (public) or dai.ly/k5abc... (unlisted/private)
      dmId = parts[0] && /^[xk][a-zA-Z0-9]{4,}$/.test(parts[0]) ? parts[0] : parts[0] || null;
    } else {
      const videoIdx = parts.findIndex((p) => p === 'video');
      if (videoIdx >= 0 && parts[videoIdx + 1]) {
        dmId = parts[videoIdx + 1].split('_')[0];
      }
    }

    if (!dmId) {
      return { isDailymotion: true, videoId: null, embedUrl: null };
    }

    const secret = u.searchParams.get('secret') || u.searchParams.get('password');
    const baseEmbed = `https://www.dailymotion.com/embed/video/${encodeURIComponent(dmId)}`;
    const embedUrl = secret
      ? `${baseEmbed}?secret=${encodeURIComponent(secret)}&autoplay=1`
      : `${baseEmbed}?autoplay=1`;
    return { isDailymotion: true, videoId: dmId, embedUrl };
  } catch {
    return { isDailymotion: false, videoId: null, embedUrl: null };
  }
}

export function extractLinkedInVideo(input: string): {
  isLinkedIn: boolean;
  embedUrl: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) return { isLinkedIn: false, embedUrl: null };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isLinkedIn =
      host === 'linkedin.com' ||
      host.endsWith('.linkedin.com') ||
      host === 'lnkd.in' ||
      host.endsWith('.lnkd.in');
    if (!isLinkedIn) return { isLinkedIn: false, embedUrl: null };

    if (u.pathname.startsWith('/embed/feed/update/')) {
      return { isLinkedIn: true, embedUrl: trimmed };
    }
    const urnMatch = u.pathname.match(/(urn:li:(?:activity|ugcPost|share):\d+)/);
    if (urnMatch?.[1]) {
      return {
        isLinkedIn: true,
        embedUrl: `https://www.linkedin.com/embed/feed/update/${urnMatch[1]}`,
      };
    }
    const postActivityMatch = u.pathname.match(/-activity-(\d+)/);
    if (postActivityMatch?.[1]) {
      return {
        isLinkedIn: true,
        embedUrl: `https://www.linkedin.com/embed/feed/update/urn:li:activity:${postActivityMatch[1]}`,
      };
    }
    return { isLinkedIn: true, embedUrl: null };
  } catch {
    return { isLinkedIn: false, embedUrl: null };
  }
}

export function extractTikTokVideo(input: string): {
  isTikTok: boolean;
  videoId: string | null;
  embedUrl: string | null;
} {
  const trimmed = input.trim();
  if (!trimmed) return { isTikTok: false, videoId: null, embedUrl: null };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase();
    const isTikTok =
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com');
    if (!isTikTok) return { isTikTok: false, videoId: null, embedUrl: null };

    // Match /@user/video/<id> or /embed/v2/<id> or /v/<id>.html or /share/video/<id>
    const match = u.pathname.match(/\/(?:video|v|embed\/v2)\/(\d{6,})/);
    const videoId = match?.[1] || null;
    return {
      isTikTok: true,
      videoId,
      embedUrl: videoId ? `https://www.tiktok.com/embed/v2/${encodeURIComponent(videoId)}?autoplay=1` : null,
    };
  } catch {
    return { isTikTok: false, videoId: null, embedUrl: null };
  }
}

export function resolveVideoSource(
  inputUrl: string,
  existingDriveFileId = ''
): ResolvedVideoSource {
  const trimmed = (inputUrl || '').trim();
  const driveId = existingDriveFileId.trim() || extractDriveFileId(trimmed) || '';

  if (driveId) {
    return {
      valid: true,
      provider: 'google_drive',
      providerLabel: 'Google Drive',
      driveFileId: driveId,
      normalizedUrl: trimmed || `https://drive.google.com/file/d/${driveId}/view`,
      embedUrl: getDriveEmbedUrl(driveId),
      streamUrl: getDriveDirectStreamUrl(driveId),
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: getDriveThumbnailUrl(driveId),
      externalOnlyFallback: false,
    };
  }

  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    return {
      valid: true,
      provider: 'youtube',
      providerLabel: 'YouTube',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?autoplay=1&playsinline=1&rel=0&modestbranding=1`,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: `https://img.youtube.com/vi/${encodeURIComponent(ytId)}/hqdefault.jpg`,
      externalOnlyFallback: false,
    };
  }

  const tera = extractTeraBoxSurl(trimmed);
  if (tera.isTeraBox) {
    const embedUrl = tera.isDirectEmbed
      ? trimmed
      : tera.surl
      ? `https://www.terabox.com/sharing/embed?surl=${encodeURIComponent(tera.surl)}&resolution=1080&autoplay=true&mute=false`
      : null;
    return {
      valid: true,
      provider: 'terabox',
      providerLabel: 'TeraBox',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: !embedUrl,
    };
  }

  const xInfo = extractXStatus(trimmed);
  if (xInfo.isX) {
    return {
      valid: true,
      provider: 'x_twitter',
      providerLabel: 'X (Twitter)',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: xInfo.statusId
        ? `https://platform.twitter.com/embed/Tweet.html?id=${encodeURIComponent(xInfo.statusId)}&theme=dark&dnt=true`
        : null,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: !xInfo.statusId,
    };
  }

  const tg = extractTelegramPost(trimmed);
  if (tg.isTelegram) {
    return {
      valid: true,
      provider: 'telegram',
      providerLabel: 'Telegram Channel',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: tg.embedUrl,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: !tg.embedUrl,
    };
  }

  const dm = extractDailymotionVideo(trimmed);
  if (dm.isDailymotion) {
    return {
      valid: true,
      provider: 'dailymotion',
      providerLabel: 'Dailymotion',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: dm.embedUrl,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: dm.videoId
        ? `https://www.dailymotion.com/thumbnail/video/${encodeURIComponent(dm.videoId)}`
        : '',
      externalOnlyFallback: !dm.embedUrl,
    };
  }

  const li = extractLinkedInVideo(trimmed);
  if (li.isLinkedIn) {
    return {
      valid: true,
      provider: 'linkedin',
      providerLabel: 'LinkedIn',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: li.embedUrl,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: !li.embedUrl,
    };
  }

  const tt = extractTikTokVideo(trimmed);
  if (tt.isTikTok) {
    return {
      valid: true,
      provider: 'tiktok',
      providerLabel: 'TikTok',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: tt.embedUrl,
      playbackMode: 'drive_embed',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: !tt.embedUrl,
    };
  }

  if (trimmed && isDirectVideoUrl(trimmed)) {
    return {
      valid: true,
      provider: 'direct_mp4',
      providerLabel: 'Direct MP4 / Video URL',
      driveFileId: '',
      normalizedUrl: trimmed,
      embedUrl: null,
      streamUrl: trimmed,
      playbackMode: 'direct_mp4',
      suggestedThumbnailUrl: '',
      externalOnlyFallback: false,
    };
  }

  return {
    valid: false,
    provider: 'unknown',
    providerLabel: 'មិនស្គាល់ Link',
    driveFileId: '',
    normalizedUrl: trimmed,
    embedUrl: null,
    playbackMode: 'drive_embed',
    suggestedThumbnailUrl: '',
    externalOnlyFallback: true,
  };
}

export function isDriveScopeOrAuthError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('insufficient') ||
    msg.includes('access_token_scope_insufficient') ||
    msg.includes('insufficientpermissions') ||
    msg.includes('unauthenticated')
  );
}

export async function listDriveVideos(
  accessToken: string,
  searchTerm = ''
): Promise<DriveFileSummary[]> {
  const safeSearch = searchTerm.replace(/'/g, "\\'").trim();
  const queryParts = ["trashed = false", "mimeType contains 'video/'"];
  if (safeSearch) {
    queryParts.push(`name contains '${safeSearch}'`);
  }
  const q = encodeURIComponent(queryParts.join(' and '));
  const fields = encodeURIComponent(
    'files(id,name,mimeType,size,thumbnailLink,webViewLink,parents,createdTime)'
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=30&orderBy=createdTime%20desc&fields=${fields}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive list failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files || [];
}

export async function createDriveFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<{ id: string; name: string }> {
  const metadata: Record<string, unknown> = {
    name: folderName.trim(),
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }
  const res = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to create Drive folder (${res.status}): ${errText}`);
  }
  return (await res.json()) as { id: string; name: string };
}

export async function setDriveFilePublicReader(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );
  if (!res.ok) {
    // Some Workspace domains restrict public sharing; surface clear warning without breaking upload
    const errText = await res.text();
    console.warn('Could not auto-set public Drive permission:', errText);
  }
}

export async function uploadVideoToDrive(
  accessToken: string,
  file: File,
  options: {
    title?: string;
    folderId?: string;
    makePublic?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<DriveFileSummary> {
  const metadata: Record<string, unknown> = {
    name: options.title?.trim() || file.name,
    mimeType: file.type || 'video/mp4',
  };
  if (options.folderId) {
    metadata.parents = [options.folderId];
  }

  // Step 1: Initiate resumable upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,thumbnailLink,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'video/mp4',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`Drive upload initiation failed (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload location.');
  }

  // Step 2: Upload binary file with XHR progress reporting
  const uploaded = await new Promise<DriveFileSummary>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && options.onProgress) {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
        options.onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as DriveFileSummary;
          if (options.onProgress) options.onProgress(100);
          resolve(parsed);
        } catch {
          reject(new Error('Invalid JSON response from Google Drive upload.'));
        }
      } else {
        reject(new Error(`Drive upload failed (${xhr.status}): ${xhr.responseText}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading video to Google Drive.'));
    xhr.send(file);
  });

  if (options.makePublic !== false && uploaded.id) {
    await setDriveFilePublicReader(accessToken, uploaded.id);
  }

  return uploaded;
}

export async function deleteDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok && res.status !== 404) {
    const errText = await res.text();
    throw new Error(`Failed to delete Drive file (${res.status}): ${errText}`);
  }
}
