import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clapperboard,
  Crop,
  HardDrive,
  Link2,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { CropPresetOption, ThumbnailCropModal } from './ThumbnailCropModal';
import {
  auth,
  clearCachedDriveToken,
  db,
  getCachedDriveToken,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
} from '../firebase';
import {
  extractTikTokVideo,
  getDriveThumbnailUrl,
  isDriveScopeOrAuthError,
  listDriveVideos,
  resolveVideoSource,
  setDriveFilePublicReader,
  uploadVideoToDrive,
} from '../lib/drive';
import { isShortVideoItem } from '../lib/reactions';
import {
  compressImageFile,
  formatDateTime,
  generateId,
  normalizeVideoCategory,
  VIDEO_CATEGORY_OPTIONS,
} from '../lib/utils';
import type {
  DriveFileSummary,
  Playlist,
  UserProfile,
  VideoItem,
} from '../types/app';

interface UploaderStudioProps {
  currentUser: UserProfile;
  playlists: Playlist[];
  videos: VideoItem[];
  onWatchVideo: (video: VideoItem) => void;
}

interface UploadDraft {
  title: string;
  description: string;
  tagsText: string;
  category: string;
  contentType: 'drama' | 'short';
  playlistId: string;
  episodeNumber: number;
  durationLabel: string;
  isVip: boolean;
  isAdRequired: boolean;
  adPromoUrl: string;
  adSkipDelaySec: number;
  driveLinkInput: string;
  linkVisibility: 'Public' | 'Unlisted' | 'Private';
  thumbnailUrl: string;
}

const DEFAULT_UPLOAD_DRAFT: UploadDraft = {
  title: '',
  description: '',
  tagsText: '',
  category: 'រឿងភាគ',
  contentType: 'drama',
  playlistId: '',
  episodeNumber: 1,
  durationLabel: '12:00',
  isVip: false,
  isAdRequired: false,
  adPromoUrl: '',
  adSkipDelaySec: 10,
  driveLinkInput: '',
  linkVisibility: 'Public',
  thumbnailUrl: '',
};

export function UploaderStudio({
  currentUser,
  playlists,
  videos,
  onWatchVideo,
}: UploaderStudioProps) {
  const [draft, setDraft] = useState<UploadDraft>(() => {
    try {
      const saved = localStorage.getItem('uploader_video_draft_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<UploadDraft>;
        return {
          ...DEFAULT_UPLOAD_DRAFT,
          ...parsed,
          category: normalizeVideoCategory(parsed.category),
        };
      }
      return DEFAULT_UPLOAD_DRAFT;
    } catch {
      return DEFAULT_UPLOAD_DRAFT;
    }
  });

  const [sourceMode, setSourceMode] = useState<'drive_upload' | 'drive_link' | 'drive_pick'>(
    'drive_upload'
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [resolvingTikTok, setResolvingTikTok] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [cropModal, setCropModal] = useState<{
    src: string;
    preset: CropPresetOption['id'];
  } | null>(null);
  const [pendingPublicDriveFile, setPendingPublicDriveFile] = useState<DriveFileSummary | null>(null);
  const [makingDrivePublic, setMakingDrivePublic] = useState(false);

  useEffect(() => {
    localStorage.setItem('uploader_video_draft_v1', JSON.stringify(draft));
  }, [draft]);

  const myUploadedVideos = useMemo(
    () => videos.filter((v) => v.createdBy === currentUser.uid),
    [videos, currentUser.uid]
  );

  const ensureDriveToken = async (forceReauth = false): Promise<string> => {
    if (forceReauth) {
      clearCachedDriveToken();
    } else {
      const existingToken = getCachedDriveToken();
      if (existingToken) return existingToken;
    }
    const res = await signInWithGoogle(true);
    if (!res.driveAccessToken) {
      throw new Error(
        'មិនទាន់ទទួលបានសិទ្ធិ Google Drive Token ទេ។ សូមអនុញ្ញាត Google Drive នៅពេល Login។'
      );
    }
    return res.driveAccessToken;
  };

  const handleLoadDriveVideos = async (forceReauth = false) => {
    setDriveLoading(true);
    setStatusBanner(null);
    try {
      let token = await ensureDriveToken(forceReauth);
      let files;
      try {
        files = await listDriveVideos(token);
      } catch (listErr) {
        if (!forceReauth && isDriveScopeOrAuthError(listErr)) {
          clearCachedDriveToken();
          token = await ensureDriveToken(true);
          files = await listDriveVideos(token);
        } else {
          throw listErr;
        }
      }
      setDriveFiles(files);
      if (files.length === 0) {
        setStatusBanner({
          type: 'err',
          text: 'រកមិនឃើញឯកសារវីដេអូនៅក្នុង Google Drive របស់អ្នកទេ។',
        });
      }
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចទាញបញ្ជី Google Drive បានទេ។',
      });
    } finally {
      setDriveLoading(false);
    }
  };

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('មិនអាចអានឯកសាររូបភាពបានទេ។'));
        reader.readAsDataURL(file);
      });
      setCropModal({
        src: rawDataUrl,
        preset: (draft.contentType || 'drama') === 'short' ? '9:16' : '16:9',
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Thumbnail upload error',
      });
    }
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);

    if (!draft.title.trim()) {
      setStatusBanner({ type: 'err', text: 'សូមបញ្ចូលចំណងជើងវីដេអូ (Title)។' });
      return;
    }

    setPublishing(true);
    try {
      let driveFileId = '';
      let driveUrl = draft.driveLinkInput.trim();
      let playbackMode: 'drive_embed' | 'direct_mp4' = 'drive_embed';
      let autoThumb = draft.thumbnailUrl.trim();

      if (sourceMode === 'drive_upload') {
        if (!selectedFile) {
          throw new Error('សូមជ្រើសរើសឯកសារវីដេអូពីម៉ាស៊ីនរបស់អ្នកជាមុនសិន។');
        }
        const targetPlaylist = playlists.find((p) => p.id === draft.playlistId);
        let token = await ensureDriveToken();
        let uploaded;
        try {
          uploaded = await uploadVideoToDrive(token, selectedFile, {
            title: draft.title.trim(),
            folderId: targetPlaylist?.driveFolderId || undefined,
            makePublic: true,
            onProgress: (pct) => setUploadProgress(pct),
          });
        } catch (upErr) {
          if (isDriveScopeOrAuthError(upErr)) {
            clearCachedDriveToken();
            token = await ensureDriveToken(true);
            uploaded = await uploadVideoToDrive(token, selectedFile, {
              title: draft.title.trim(),
              folderId: targetPlaylist?.driveFolderId || undefined,
              makePublic: true,
              onProgress: (pct) => setUploadProgress(pct),
            });
          } else {
            throw upErr;
          }
        }
        driveFileId = uploaded.id;
        driveUrl = uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`;
        if (!autoThumb) {
          autoThumb = getDriveThumbnailUrl(uploaded.id);
        }
      } else {
        if (!driveUrl) {
          throw new Error(
            'សូមបញ្ចូល Link វីដេអូ (YouTube, TikTok, TeraBox, X, Telegram Channel, Google Drive, Dailymotion ឬ LinkedIn) ជាមុនសិន។'
          );
        }
        const ttCheck = extractTikTokVideo(driveUrl);
        if (ttCheck.isTikTok && !ttCheck.videoId) {
          try {
            const idToken = await auth.currentUser?.getIdToken();
            if (idToken) {
              const ttRes = await fetch('/api/resolve-tiktok-url', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ url: driveUrl }),
              });
              if (ttRes.ok) {
                const ttData = (await ttRes.json()) as {
                  resolvedUrl?: string;
                  thumbnailUrl?: string;
                };
                if (ttData.resolvedUrl) driveUrl = ttData.resolvedUrl;
                if (!autoThumb && ttData.thumbnailUrl) autoThumb = ttData.thumbnailUrl;
              }
            }
          } catch {
            // Keep original TikTok URL
          }
        }
        const resolved = resolveVideoSource(driveUrl);
        if (!resolved.valid) {
          throw new Error(
            'Link មិនត្រឹមត្រូវទេ។ សូមប្រើ Link YouTube, TikTok, TeraBox, X, Telegram Channel, Google Drive, Dailymotion, LinkedIn ឬ Direct .mp4 URL។'
          );
        }
        driveFileId = resolved.driveFileId;
        playbackMode = resolved.playbackMode;
        if (!autoThumb && resolved.suggestedThumbnailUrl) {
          autoThumb = resolved.suggestedThumbnailUrl;
        }
      }

      const isShort = draft.contentType === 'short';
      const targetPlaylistId = isShort ? '' : draft.playlistId;
      const videoId = generateId('vid');
      const baseTags = draft.tagsText
        .split(',')
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean);
      const visTag =
        sourceMode === 'drive_link' &&
        (draft.linkVisibility === 'Unlisted' || draft.linkVisibility === 'Private')
          ? draft.linkVisibility
          : '';
      const tags = Array.from(new Set(visTag ? [...baseTags, visTag] : baseTags)).slice(0, 10);

      await setDoc(doc(collection(db, 'videos'), videoId), {
        id: videoId,
        title: draft.title.trim().slice(0, 180),
        description: draft.description.trim().slice(0, 4000),
        thumbnailUrl: autoThumb.slice(0, 200000),
        driveFileId,
        driveUrl: driveUrl.slice(0, 1000),
        playbackMode,
        playlistId: targetPlaylistId,
        episodeNumber: isShort ? 0 : Number(draft.episodeNumber) || 0,
        durationLabel: draft.durationLabel.trim().slice(0, 32) || (isShort ? '0:45' : '10:00'),
        tags,
        category: isShort ? 'Shorts' : draft.category || 'រឿងភាគ',
        contentType: isShort ? 'short' : 'drama',
        isVip: Boolean(draft.isVip),
        isAdRequired: Boolean(draft.isAdRequired),
        adPromoUrl: draft.adPromoUrl.trim().slice(0, 1000),
        adSkipDelaySec: Number(draft.adSkipDelaySec) || 10,
        views: 0,
        likesCount: 0,
        votesCount: 0,
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const targetPlaylist = targetPlaylistId
        ? playlists.find((p) => p.id === targetPlaylistId)
        : undefined;
      if (targetPlaylist) {
        await updateDoc(doc(db, 'playlists', targetPlaylist.id), {
          episodeCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }

      const notifId = generateId('notif');
      await setDoc(doc(collection(db, 'notifications'), notifId), {
        id: notifId,
        targetScope: 'all',
        targetUid: '',
        type: targetPlaylist ? 'new_episode' : 'new_video',
        title: isShort
          ? `Shorts ថ្មី: ${draft.title.trim().slice(0, 100)}`
          : targetPlaylist
          ? `ភាគថ្មី: ${targetPlaylist.title} (ភាគ ${draft.episodeNumber || 1})`
          : `វីដេអូថ្មី: ${draft.title.trim().slice(0, 100)}`,
        message: draft.title.trim().slice(0, 480),
        videoId,
        playlistId: targetPlaylistId || '',
        thumbnailUrl: autoThumb.slice(0, 200000),
        actorName: currentUser.displayName,
        actorUniqueId: currentUser.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      localStorage.removeItem('uploader_video_draft_v1');
      setDraft({
        ...DEFAULT_UPLOAD_DRAFT,
        playlistId: draft.playlistId,
        episodeNumber: draft.playlistId ? Number(draft.episodeNumber || 0) + 1 : 1,
      });
      setSelectedFile(null);
      setUploadProgress(0);
      setStatusBanner({
        type: 'ok',
        text: 'បានបង្ហោះវីដេអូថ្មីដោយជោគជ័យ!',
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, 'videos');
      }
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការបង្ហោះវីដេអូ។',
      });
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
            <ShieldCheck className="w-4 h-4" />
            <span>សិទ្ធិបង្ហោះវីដេអូតែប៉ុណ្ណោះ (Upload-Only Access)</span>
          </div>
          <h1 className="text-2xl font-bold text-white mt-1">បង្ហោះវីដេអូថ្មី (Upload Video)</h1>
          <p className="text-xs text-slate-400 mt-1">
            គណនី {currentUser.displayName} ({currentUser.uniqueUserId}) ត្រូវបានអនុញ្ញាតឱ្យបង្ហោះវីដេអូថ្មីតែប៉ុណ្ណោះ ដោយមិនអាចកែសម្រួល លុប ឬចូលមើលការគ្រប់គ្រងរបស់ Admin បានទេ។
          </p>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {statusBanner.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{statusBanner.text}</span>
          </span>
          <button type="button" onClick={() => setStatusBanner(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handlePublishVideo}
          className="lg:col-span-7 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2">
            <Video className="w-5 h-5 text-rose-400" />
            <h2 className="text-lg font-bold text-white">ទម្រង់បង្ហោះវីដេអូថ្មី</h2>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#1A1D28] rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, contentType: 'drama' }))}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  (draft.contentType || 'drama') === 'drama'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Video className="w-4 h-4" />
                <span>រឿង / ភាគ (ទំព័រដើម)</span>
              </button>
              <button
                type="button"
                onClick={() => setDraft((p) => ({ ...p, contentType: 'short' }))}
                className={`py-2.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  draft.contentType === 'short'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Clapperboard className="w-4 h-4" />
                <span>Shorts វីដេអូខ្លី (ដាច់ដោយឡែក)</span>
              </button>
            </div>
            {draft.contentType === 'short' && (
              <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                វីដេអូ Shorts នេះនឹងបង្ហាញតែនៅក្នុងប៊ូតុង <strong>Shorts</strong> ដាច់ដោយឡែកប៉ុណ្ណោះ — មិនលាយឡំជាមួយ «រឿងទាំងអស់» ឡើយ។
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 p-1 bg-[#1A1D28] rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => setSourceMode('drive_upload')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                sourceMode === 'drive_upload'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload ចូល Drive</span>
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('drive_link')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                sourceMode === 'drive_link'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Paste Link វីដេអូ</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSourceMode('drive_pick');
                void handleLoadDriveVideos();
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                sourceMode === 'drive_pick'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>រើសពី Drive</span>
            </button>
          </div>

          {sourceMode === 'drive_upload' && (
            <div className="space-y-2">
              <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-rose-400/60 rounded-xl p-5 cursor-pointer bg-[#1A1D28]/60 transition-colors">
                <Upload className="w-6 h-6 text-rose-400 mb-1.5" />
                <span className="text-xs font-medium text-white">
                  {selectedFile ? selectedFile.name : 'ជ្រើសឯកសារវីដេអូ (MP4, MOV, MKV, WebM)'}
                </span>
                <span className="text-[11px] text-slate-400 mt-1">
                  វីដេអូនឹងត្រូវ Upload ផ្ទាល់ទៅកាន់ Google Drive របស់អ្នក
                </span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setSelectedFile(f);
                    if (f && !draft.title) {
                      setDraft((prev) => ({
                        ...prev,
                        title: f.name.replace(/\.[^/.]+$/, ''),
                      }));
                    }
                  }}
                  className="hidden"
                />
              </label>
              {uploadProgress > 0 && (
                <div className="space-y-1">
                  <progress
                    value={uploadProgress}
                    max={100}
                    className="w-full h-2 rounded-full overflow-hidden accent-rose-500"
                  />
                  <p className="text-[11px] text-slate-400 font-mono">
                    កំពុង Upload ទៅ Google Drive: {uploadProgress}%
                  </p>
                </div>
              )}
            </div>
          )}

          {sourceMode === 'drive_link' && (() => {
            const linkPreview = draft.driveLinkInput.trim()
              ? resolveVideoSource(draft.driveLinkInput)
              : null;
            return (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Link វីដេអូ (YouTube, TikTok, TeraBox, X, Telegram Channel, Google Drive, Dailymotion, LinkedIn)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft.driveLinkInput}
                      onChange={(e) => setDraft((p) => ({ ...p, driveLinkInput: e.target.value }))}
                      placeholder="https://tiktok.com/... ឬ youtube.com/... ឬ dailymotion.com/... ឬ linkedin.com/... ឬ terabox.com/..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                    />
                    {linkPreview?.provider === 'tiktok' && (
                      <button
                        type="button"
                        disabled={resolvingTikTok}
                        onClick={async () => {
                          setResolvingTikTok(true);
                          try {
                            const idToken = await auth.currentUser?.getIdToken();
                            if (!idToken) return;
                            const res = await fetch('/api/resolve-tiktok-url', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${idToken}`,
                              },
                              body: JSON.stringify({ url: draft.driveLinkInput.trim() }),
                            });
                            if (res.ok) {
                              const data = (await res.json()) as {
                                resolvedUrl?: string;
                                title?: string;
                                thumbnailUrl?: string;
                              };
                              setDraft((p) => ({
                                ...p,
                                driveLinkInput: data.resolvedUrl || p.driveLinkInput,
                                title: p.title || data.title || '',
                                thumbnailUrl: p.thumbnailUrl || data.thumbnailUrl || '',
                              }));
                            }
                          } finally {
                            setResolvingTikTok(false);
                          }
                        }}
                        className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white shrink-0"
                      >
                        {resolvingTikTok ? 'កំពុងទាញ...' : 'ទាញ TikTok'}
                      </button>
                    )}
                  </div>
                  {linkPreview ? (
                    <p
                      className={`text-[11px] font-medium ${
                        linkPreview.valid ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {linkPreview.valid
                        ? `ស្គាល់ប្រភព៖ ${linkPreview.providerLabel} (${draft.linkVisibility || 'Public'})${
                            linkPreview.suggestedThumbnailUrl ? ' · មាន Thumbnail ស្វ័យប្រវត្តិ' : ''
                          }`
                        : 'សូមពិនិត្យ Link ម្ដងទៀត — គាំទ្រ YouTube, TikTok, TeraBox, X, Telegram, Drive, Dailymotion, LinkedIn ឬ MP4'}
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      គាំទ្រ Link ប្រភេទ Public, Unlisted និង Private ពី YouTube · TikTok · TeraBox · X · Telegram · Google Drive · Dailymotion · LinkedIn
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2">
                  <span className="text-[11px] font-medium text-slate-300">
                    ប្រភេទ Link (Visibility):
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['Public', 'Unlisted', 'Private'] as const).map((vis) => {
                      const active = (draft.linkVisibility || 'Public') === vis;
                      return (
                        <button
                          key={vis}
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, linkVisibility: vis }))}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-rose-600 text-white'
                              : 'bg-[#12141C] text-slate-300 hover:text-white'
                          }`}
                        >
                          {vis}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {sourceMode === 'drive_pick' && (
            <div className="space-y-2 bg-[#1A1D28] border border-white/10 rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">វីដេអូក្នុង Google Drive</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleLoadDriveVideos(true)}
                    disabled={driveLoading}
                    className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200"
                  >
                    <span>អនុញ្ញាត Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadDriveVideos(false)}
                    disabled={driveLoading}
                    className="inline-flex items-center gap-1 text-xs text-rose-400 hover:text-rose-300"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh Drive</span>
                  </button>
                </div>
              </div>
              <div className="max-h-44 overflow-y-auto divide-y divide-white/5">
                {driveFiles.map((df) => (
                  <div
                    key={df.id}
                    className="py-2 px-2 hover:bg-white/5 rounded-lg flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-200 truncate flex-1">{df.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPendingPublicDriveFile(df)}
                        className="px-2 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium"
                      >
                        បើក Public
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSourceMode('drive_link');
                          setDraft((p) => ({
                            ...p,
                            title: p.title || df.name.replace(/\.[^/.]+$/, ''),
                            driveLinkInput:
                              df.webViewLink || `https://drive.google.com/file/d/${df.id}/view`,
                            thumbnailUrl: p.thumbnailUrl || getDriveThumbnailUrl(df.id),
                          }));
                        }}
                        className="text-rose-400 hover:text-rose-300 font-semibold"
                      >
                        ជ្រើស
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(draft.contentType || 'drama') !== 'short' && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  ស៊េរីរឿង (Playlist Optional)
                </label>
                <select
                  value={draft.playlistId}
                  onChange={(e) => setDraft((p) => ({ ...p, playlistId: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                >
                  <option value="">វីដេអូទោល (No Playlist)</option>
                  {playlists.map((pl) => (
                    <option key={pl.id} value={pl.id}>
                      {pl.title} ({pl.episodeCount} ភាគ)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    លេខភាគ (Ep #)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.episodeNumber}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, episodeNumber: Number(e.target.value) }))
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white tabular-nums focus:outline-none focus:border-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    ប្រភេទ (Category)
                  </label>
                  <select
                    value={normalizeVideoCategory(draft.category)}
                    onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                  >
                    {VIDEO_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              ចំណងជើងវីដេអូ (Title)
            </label>
            <input
              type="text"
              required
              maxLength={180}
              value={draft.title}
              onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder="បញ្ចូលចំណងជើងវីដេអូ..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              ការពិពណ៌នា (Description)
            </label>
            <textarea
              rows={3}
              maxLength={4000}
              value={draft.description}
              onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
              placeholder="សាច់រឿងសង្ខេប ឬព័ត៌មានវីដេអូ..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                រយៈពេល (Duration)
              </label>
              <input
                type="text"
                maxLength={32}
                value={draft.durationLabel}
                onChange={(e) => setDraft((p) => ({ ...p, durationLabel: e.target.value }))}
                placeholder="12:30"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tags (បំបែកដោយក្បៀស ,)
              </label>
              <input
                type="text"
                value={draft.tagsText}
                onChange={(e) => setDraft((p) => ({ ...p, tagsText: e.target.value }))}
                placeholder="រឿងភាគខ្មែរ, Drama, HD"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <label className="flex-1 flex items-center gap-3 px-4 py-3 rounded-xl bg-[#1A1D28] border border-white/10 cursor-pointer text-xs text-slate-200">
                  <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">
                    {draft.thumbnailUrl ? 'បានជ្រើស Thumbnail រួចរាល់' : 'Upload Thumbnail (ជម្រើសបន្ថែម)'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailUpload}
                    className="hidden"
                  />
                </label>
                {draft.thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropModal({
                        src: draft.thumbnailUrl,
                        preset: (draft.contentType || 'drama') === 'short' ? '9:16' : '16:9',
                      })
                    }
                    className="px-3 py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold text-rose-200 inline-flex items-center gap-1 shrink-0"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Crop</span>
                  </button>
                )}
              </div>
              {draft.thumbnailUrl && (
                <img
                  src={draft.thumbnailUrl}
                  alt="Thumbnail preview"
                  referrerPolicy="no-referrer"
                  className="h-20 rounded-lg object-cover border border-white/10"
                />
              )}
            </div>

            <label className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#1A1D28] border border-white/10 cursor-pointer">
              <span className="flex items-center gap-2 text-xs font-medium text-amber-300">
                <Lock className="w-4 h-4" />
                <span>ចាក់សោសម្រាប់សមាជិក VIP</span>
              </span>
              <input
                type="checkbox"
                checked={draft.isVip}
                onChange={(e) => setDraft((p) => ({ ...p, isVip: e.target.checked }))}
                className="w-4 h-4 accent-amber-500"
              />
            </label>

            <div className="space-y-3 pt-2">
              <label className="flex items-center justify-between px-4 py-3 rounded-xl bg-[#1A1D28] border border-white/10 cursor-pointer">
                <span className="flex items-center gap-2 text-xs font-medium text-rose-400">
                  <Play className="w-4 h-4" />
                  <span>តម្រូវឱ្យមើល Ads / Promotion Ad ទើបមើលបាន</span>
                </span>
                <input
                  type="checkbox"
                  checked={draft.isAdRequired}
                  onChange={(e) => setDraft((p) => ({ ...p, isAdRequired: e.target.checked }))}
                  className="w-4 h-4 accent-rose-600"
                />
              </label>

              {draft.isAdRequired && (
                <div className="space-y-3 p-4 rounded-xl bg-[#12141C] border border-rose-500/30">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Link Video Promotion Ad (YouTube, TikTok, Facebook or Direct URL)
                    </label>
                    <input
                      type="text"
                      value={draft.adPromoUrl}
                      onChange={(e) => setDraft((p) => ({ ...p, adPromoUrl: e.target.value }))}
                      placeholder="https://www.youtube.com/watch?v=... ឬ TikTok/FB link"
                      className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      រយៈពេលរំលង Ad (Skip Delay ជាវិនាទី)
                    </label>
                    <select
                      value={draft.adSkipDelaySec}
                      onChange={(e) => setDraft((p) => ({ ...p, adSkipDelaySec: Number(e.target.value) }))}
                      className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-500"
                    >
                      <option value={5}>5 វិនាទី (Fast Skip)</option>
                      <option value={10}>10 វិនាទី (Standard)</option>
                      <option value={15}>15 វិនាទី</option>
                      <option value={30}>30 វិនាទី</option>
                      <option value={60}>60 វិនាទី (1 នាទី)</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={publishing}
            className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-bold transition-colors"
          >
            {publishing ? 'កំពុងបង្ហោះវីដេអូ...' : 'បង្ហោះវីដេអូឥឡូវនេះ (Publish Video)'}
          </button>
        </form>

        {/* Read-only list of videos uploaded by this contributor */}
        <div className="lg:col-span-5 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white">
                វីដេអូដែលអ្នកបានបង្ហោះ ({myUploadedVideos.length})
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                បង្ហាញសម្រាប់ទស្សនាតែប៉ុណ្ណោះ (ការកែសម្រួល និងលុប ត្រូវបានការពារដោយ Admin)
              </p>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
            {myUploadedVideos.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-10">
                អ្នកមិនទាន់បានបង្ហោះវីដេអូនៅឡើយទេ។
              </p>
            ) : (
              myUploadedVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onWatchVideo(v)}
                  className="w-full text-left flex items-center gap-3 p-2.5 rounded-xl bg-[#1A1D28] border border-white/5 hover:border-white/20 transition-colors"
                >
                  <div className="w-24 aspect-video rounded-lg bg-slate-900 overflow-hidden shrink-0 relative">
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Play className="w-4 h-4 text-slate-500" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {isShortVideoItem(v) && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/30 text-[10px] font-bold text-rose-300 shrink-0">
                          Shorts
                        </span>
                      )}
                      <p className="text-xs font-semibold text-white truncate">{v.title}</p>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {isShortVideoItem(v) ? 'Shorts វីដេអូខ្លី' : normalizeVideoCategory(v.category)} ·{' '}
                      {formatDateTime(v.createdAt)}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {pendingPublicDriveFile && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#12141C] border border-white/15 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-white">
              បើកសិទ្ធិមើលជាសាធារណៈ (Public Drive File)
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              តើអ្នកយល់ព្រមបើកសិទ្ធិ «Anyone with the link can view» សម្រាប់ឯកសារ{' '}
              <strong className="text-white">"{pendingPublicDriveFile.name}"</strong>{' '}
              ដើម្បីឱ្យអ្នកទស្សនាទាំងអស់អាចចាក់វីដេអូ Auto Play បានរលូនដែរឬទេ?
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingPublicDriveFile(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-medium text-white"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={makingDrivePublic}
                onClick={async () => {
                  const target = pendingPublicDriveFile;
                  if (!target) return;
                  setMakingDrivePublic(true);
                  try {
                    const token = await ensureDriveToken();
                    await setDriveFilePublicReader(token, target.id);
                    setSourceMode('drive_link');
                    setDraft((p) => ({
                      ...p,
                      title: p.title || target.name.replace(/\.[^/.]+$/, ''),
                      driveLinkInput:
                        target.webViewLink || `https://drive.google.com/file/d/${target.id}/view`,
                      thumbnailUrl: p.thumbnailUrl || getDriveThumbnailUrl(target.id),
                    }));
                    setStatusBanner({
                      type: 'ok',
                      text: `បានបើកសិទ្ធិ Public និងជ្រើស "${target.name}" រួចរាល់!`,
                    });
                    setPendingPublicDriveFile(null);
                  } catch (err) {
                    setStatusBanner({
                      type: 'err',
                      text: err instanceof Error ? err.message : 'មិនអាចបើកសិទ្ធិ Public បានទេ។',
                    });
                  } finally {
                    setMakingDrivePublic(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white"
              >
                {makingDrivePublic ? 'កំពុងបើកសិទ្ធិ...' : 'យល់ព្រម បើក Public & ជ្រើសយក'}
              </button>
            </div>
          </div>
        </div>
      )}

      {cropModal && (
        <ThumbnailCropModal
          imageSrc={cropModal.src}
          initialPresetId={cropModal.preset}
          onCancel={() => setCropModal(null)}
          onApply={(croppedDataUrl) => {
            setDraft((prev) => ({ ...prev, thumbnailUrl: croppedDataUrl }));
            setCropModal(null);
          }}
        />
      )}
    </div>
  );
}
