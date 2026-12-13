import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clapperboard,
  Clock,
  Crop,
  Crown,
  Eye,
  EyeOff,
  FolderPlus,
  HardDrive,
  Link2,
  Megaphone,
  MessageCircle,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Type as TypeIcon,
  Upload,
  Users,
  Video,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { HeroEditorPanel } from './HeroEditorModal';
import { SponsorManagerPanel } from './SponsorManagerPanel';
import { CropPresetOption, ThumbnailCropModal } from './ThumbnailCropModal';
import { VipCountdownClock } from './VipCountdownClock';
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
  createDriveFolder,
  deleteDriveFile,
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
  ADMIN_CONTACT_QR_DEFAULT_URL,
  ADMIN_TELEGRAM_DEFAULT_URL,
  auditShopMembersAndListings,
  compressImageFile,
  DEFAULT_HERO_BANNER,
  formatDateTime,
  formatViews,
  formatVipRemainingLabel,
  generateId,
  isUserVipActive,
  normalizeVideoCategory,
  RECOMMENDED_SAFE_PLACEMENTS,
  SHOP_PRODUCT_DEFAULT_IMAGE,
  toDateTimeLocalInput,
  toMillis,
  VIDEO_CATEGORY_OPTIONS,
} from '../lib/utils';
import type { ShopAuditIssue } from '../lib/utils';
import type {
  AdNetworkType,
  AdPlacementConfig,
  AppSettings,
  DriveFileSummary,
  PaymentRequest,
  Playlist,
  ShopOrder,
  ShopProduct,
  SupportChatMessage,
  SupportChatThread,
  UserProfile,
  VideoItem,
} from '../types/app';

interface AdminManagerProps {
  currentUser: UserProfile;
  videos: VideoItem[];
  playlists: Playlist[];
  users: UserProfile[];
  payments: PaymentRequest[];
  supportChats: SupportChatThread[];
  shopProducts: ShopProduct[];
  shopOrders: ShopOrder[];
  settings: AppSettings;
  onWatchVideo: (video: VideoItem) => void;
  requestedTab?: { tab: AdminTab; nonce: number } | null;
}

export type AdminTab =
  | 'upload'
  | 'hero_fonts'
  | 'sponsors'
  | 'ads'
  | 'vip_payments'
  | 'members'
  | 'shop_manager'
  | 'support_chats'
  | 'ai_copilot';

interface VideoDraft {
  title: string;
  description: string;
  tagsText: string;
  category: string;
  contentType: 'drama' | 'short';
  playlistId: string;
  episodeNumber: number;
  durationLabel: string;
  isVip: boolean;
  driveLinkInput: string;
  linkVisibility: 'Public' | 'Unlisted' | 'Private';
  thumbnailUrl: string;
}

const DEFAULT_DRAFT: VideoDraft = {
  title: '',
  description: '',
  tagsText: '',
  category: 'រឿងភាគ',
  contentType: 'drama',
  playlistId: '',
  episodeNumber: 1,
  durationLabel: '12:00',
  isVip: false,
  driveLinkInput: '',
  linkVisibility: 'Public',
  thumbnailUrl: '',
};

interface EditVideoDraft {
  title: string;
  description: string;
  tagsText: string;
  category: string;
  contentType: 'drama' | 'short';
  playlistId: string;
  episodeNumber: number;
  durationLabel: string;
  isVip: boolean;
  driveUrl: string;
  thumbnailUrl: string;
}

export function AdminManager({
  currentUser,
  videos,
  playlists,
  users,
  payments,
  supportChats,
  shopProducts,
  shopOrders,
  settings,
  onWatchVideo,
  requestedTab,
}: AdminManagerProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('upload');

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.nonce]);

  // Auto-saved Video Draft
  const [draft, setDraft] = useState<VideoDraft>(() => {
    try {
      const saved = localStorage.getItem('admin_video_draft_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<VideoDraft>;
        return {
          ...DEFAULT_DRAFT,
          ...parsed,
          category: normalizeVideoCategory(parsed.category),
        };
      }
      return DEFAULT_DRAFT;
    } catch {
      return DEFAULT_DRAFT;
    }
  });
  const [sourceMode, setSourceMode] = useState<'drive_upload' | 'drive_link' | 'drive_pick'>('drive_upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [aiMetaLoading, setAiMetaLoading] = useState(false);
  const [resolvingTikTok, setResolvingTikTok] = useState(false);
  const [videoListFilter, setVideoListFilter] = useState<'all' | 'drama' | 'short'>('all');
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cropModal, setCropModal] = useState<{
    src: string;
    target: 'thumbnail' | 'playlist_cover' | 'edit_thumbnail';
    preset: CropPresetOption['id'];
  } | null>(null);
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [editDraft, setEditDraft] = useState<EditVideoDraft | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingPublicDriveFile, setPendingPublicDriveFile] = useState<DriveFileSummary | null>(null);
  const [makingDrivePublic, setMakingDrivePublic] = useState(false);

  // Playlist Creator State
  const [showPlaylistModal, setShowPlaylistModal] = useState(false);
  const [plTitle, setPlTitle] = useState(() => localStorage.getItem('admin_pl_title') || '');
  const [plDesc, setPlDesc] = useState(() => localStorage.getItem('admin_pl_desc') || '');
  const [plCategory, setPlCategory] = useState<string>('រឿងភាគ');
  const [plVip, setPlVip] = useState(false);
  const [plCover, setPlCover] = useState('');
  const [plCreateDriveFolder, setPlCreateDriveFolder] = useState(true);
  const [savingPlaylist, setSavingPlaylist] = useState(false);

  // Delete Confirmation Modal (mandatory before Drive/Firestore deletion)
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'video' | 'playlist' | 'payment' | 'payments_reviewed' | 'support_chat';
    id: string;
    title: string;
    driveFileId?: string;
  } | null>(null);
  const [deleteAlsoDrive, setDeleteAlsoDrive] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Ads & QR Local Editable Settings (auto-saved draft + publish to Firestore)
  const [adConfig, setAdConfig] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem('admin_settings_draft_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<AppSettings>;
        return { ...settings, ...parsed };
      }
    } catch {
      // ignore
    }
    return settings;
  });
  const [savingSettings, setSavingSettings] = useState(false);
  const [aiAdAdvice, setAiAdAdvice] = useState<string>('');
  const [aiAdLoading, setAiAdLoading] = useState(false);

  // Receipt lightbox & review notes
  const [lightboxReceipt, setLightboxReceipt] = useState<PaymentRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Members search & VIP expiration modal
  const [memberSearch, setMemberSearch] = useState('');
  const [vipEditorUser, setVipEditorUser] = useState<UserProfile | null>(null);
  const [vipExpiryInput, setVipExpiryInput] = useState('');
  const [savingVipMember, setSavingVipMember] = useState(false);
  const [memberNowMs, setMemberNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (activeTab !== 'members' && activeTab !== 'shop_manager' && !vipEditorUser) return;
    setMemberNowMs(Date.now());
    const id = window.setInterval(() => setMemberNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTab, vipEditorUser]);

  // Shop Manager & AI VIP/Non-VIP Audit Scanner state
  const [shopMemberFilter, setShopMemberFilter] = useState<'all' | 'vip' | 'paid' | 'novip'>('all');
  const [shopAuditLoading, setShopAuditLoading] = useState(false);
  const [shopAiReport, setShopAiReport] = useState<{
    reportKhmer: string;
    engine: string;
    auditedAt: string;
  } | null>(null);
  const [fixingIssueId, setFixingIssueId] = useState<string | null>(null);
  const [savingShopToggle, setSavingShopToggle] = useState(false);

  // Admin Support Chat state
  const [selectedChatUid, setSelectedChatUid] = useState<string | null>(null);
  const [supportMessages, setSupportMessages] = useState<SupportChatMessage[]>([]);
  const [supportReply, setSupportReply] = useState('');
  const [sendingSupportReply, setSendingSupportReply] = useState(false);
  const supportEndRef = useRef<HTMLDivElement | null>(null);

  // AI Copilot Chat
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'ai'; text: string }>>([
    {
      role: 'ai',
      text: 'សួស្តី Admin! ខ្ញុំជា AI App Manager របស់ Movie Play Drama HD។ អ្នកអាចសួរខ្ញុំអំពីការគ្រប់គ្រងវីដេអូ Google Drive, ការរៀបចំពាណិជ្ជកម្ម Adsterra/AdMob/Google Ads កុំឱ្យខូចគណនី, ឬការគ្រប់គ្រងសមាជិក VIP បានគ្រប់ពេល។',
    },
  ]);
  const [chatLoading, setChatLoading] = useState(false);

  // Sync incoming Firestore settings if admin hasn't modified draft
  useEffect(() => {
    if (!localStorage.getItem('admin_settings_dirty')) {
      setAdConfig(settings);
    }
  }, [settings]);

  // Auto-save drafts in localStorage
  useEffect(() => {
    localStorage.setItem('admin_video_draft_v1', JSON.stringify(draft));
  }, [draft]);

  useEffect(() => {
    localStorage.setItem('admin_pl_title', plTitle);
    localStorage.setItem('admin_pl_desc', plDesc);
  }, [plTitle, plDesc]);

  const pendingPayments = useMemo(
    () => payments.filter((p) => p.status === 'pending'),
    [payments]
  );

  const reviewedPayments = useMemo(
    () => payments.filter((p) => p.status !== 'pending'),
    [payments]
  );

  const unreadSupportCount = useMemo(
    () => supportChats.reduce((acc, c) => acc + (c.unreadForAdmin || 0), 0),
    [supportChats]
  );

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = !q
      ? users
      : users.filter((u) => {
          const hay = `${u.displayName} ${u.uniqueUserId} ${u.email} ${u.role}`.toLowerCase();
          return hay.includes(q);
        });
    return [...list].sort((a, b) => {
      if (a.role === 'admin' && b.role !== 'admin') return -1;
      if (b.role === 'admin' && a.role !== 'admin') return 1;
      return toMillis(b.updatedAt) - toMillis(a.updatedAt);
    });
  }, [users, memberSearch]);

  const activeChatThread = useMemo(
    () => supportChats.find((c) => c.uid === selectedChatUid) || null,
    [supportChats, selectedChatUid]
  );

  const activeChatUser = useMemo(
    () => users.find((u) => u.uid === selectedChatUid) || null,
    [users, selectedChatUid]
  );

  // Auto-select most recent support chat when switching to support_chats tab
  useEffect(() => {
    if (activeTab !== 'support_chats') return;
    if (!selectedChatUid && supportChats.length > 0) {
      setSelectedChatUid(supportChats[0].uid);
    }
  }, [activeTab, selectedChatUid, supportChats]);

  // Live subscribe to selected user support chat messages ONLY while viewing support_chats tab
  useEffect(() => {
    if (activeTab !== 'support_chats' || !selectedChatUid) {
      setSupportMessages([]);
      return;
    }

    const q = query(
      collection(db, 'supportChats', selectedChatUid, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(80)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setSupportMessages(snap.docs.map((d) => d.data() as SupportChatMessage)),
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `supportChats/${selectedChatUid}/messages`
        )
    );
    return unsub;
  }, [activeTab, selectedChatUid]);

  // Mark thread as read by admin when opened
  useEffect(() => {
    if (
      activeTab !== 'support_chats' ||
      !selectedChatUid ||
      !activeChatThread ||
      activeChatThread.unreadForAdmin <= 0
    ) {
      return;
    }
    updateDoc(doc(db, 'supportChats', selectedChatUid), {
      unreadForAdmin: 0,
      updatedAt: serverTimestamp(),
    }).catch((err) => console.warn('Failed clearing unreadForAdmin:', err));
  }, [activeTab, selectedChatUid, activeChatThread?.unreadForAdmin]);

  useEffect(() => {
    if (activeTab === 'support_chats') {
      supportEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeTab, supportMessages.length]);

  const ensureDriveToken = async (forceReauth = false): Promise<string> => {
    if (forceReauth) {
      clearCachedDriveToken();
    } else {
      const existingToken = getCachedDriveToken();
      if (existingToken) return existingToken;
    }
    const res = await signInWithGoogle(true);
    if (!res.driveAccessToken) {
      throw new Error('មិនទាន់ទទួលបានសិទ្ធិ Google Drive Token ទេ។ សូមអនុញ្ញាត Google Drive នៅពេល Login។');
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

  const handleAiGenerateMetadata = async () => {
    const topic = draft.title.trim() || selectedFile?.name || draft.driveLinkInput.trim();
    if (!topic) {
      setStatusBanner({
        type: 'err',
        text: 'សូមបញ្ចូលចំណងជើងបឋម ឬជ្រើសរើសឯកសារវីដេអូជាមុនសិន ដើម្បីឱ្យ AI បង្កើតព័ត៌មាន។',
      });
      return;
    }
    setAiMetaLoading(true);
    setStatusBanner(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const playlistObj = playlists.find((p) => p.id === draft.playlistId);
      const res = await fetch('/api/ai/video-metadata', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          topic,
          playlistTitle: playlistObj?.title || '',
          episodeNumber: draft.episodeNumber,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI metadata request failed');
      setDraft((prev) => ({
        ...prev,
        title: data.title || prev.title,
        description: data.description || prev.description,
        category: data.category ? normalizeVideoCategory(data.category) : prev.category,
        tagsText: Array.isArray(data.tags) ? data.tags.join(', ') : prev.tagsText,
      }));
      setStatusBanner({ type: 'ok', text: 'AI បានបង្កើត Title, Description និង Tags រួចរាល់!' });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI generation failed',
      });
    } finally {
      setAiMetaLoading(false);
    }
  };

  const readImageFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('មិនអាចអានឯកសាររូបភាពបានទេ។'));
      reader.readAsDataURL(file);
    });

  const handleThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rawDataUrl = await readImageFileAsDataUrl(file);
      setCropModal({
        src: rawDataUrl,
        target: 'thumbnail',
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
        // Automatically expand shortened TikTok share links (vm.tiktok.com / vt.tiktok.com) if needed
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
            // Keep original TikTok URL as graceful fallback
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

      // Send YouTube-style Notification to ALL Users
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

      localStorage.removeItem('admin_video_draft_v1');
      setDraft({
        ...DEFAULT_DRAFT,
        playlistId: draft.playlistId,
        episodeNumber: draft.playlistId ? Number(draft.episodeNumber || 0) + 1 : 1,
      });
      setSelectedFile(null);
      setUploadProgress(0);
      setStatusBanner({
        type: 'ok',
        text: 'បានបង្ហោះវីដេអូ និងផ្ញើការជូនដំណឹងទៅកាន់អ្នកទស្សនាទាំងអស់ជោគជ័យ!',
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

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plTitle.trim()) return;
    setSavingPlaylist(true);
    try {
      let driveFolderId = '';
      if (plCreateDriveFolder) {
        try {
          const token = await ensureDriveToken();
          const folder = await createDriveFolder(token, plTitle.trim());
          driveFolderId = folder.id;
        } catch (driveErr) {
          console.warn('Playlist Drive folder creation skipped:', driveErr);
        }
      }

      const plId = generateId('pl');
      await setDoc(doc(collection(db, 'playlists'), plId), {
        id: plId,
        title: plTitle.trim().slice(0, 160),
        description: plDesc.trim().slice(0, 2000),
        coverUrl: plCover || '/src/assets/images/poster_royal_destiny_1797048302684.jpg',
        driveFolderId,
        category: plCategory,
        isVip: plVip,
        episodeCount: 0,
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      localStorage.removeItem('admin_pl_title');
      localStorage.removeItem('admin_pl_desc');
      setPlTitle('');
      setPlDesc('');
      setPlCover('');
      setShowPlaylistModal(false);
      setDraft((prev) => ({ ...prev, playlistId: plId }));
      setStatusBanner({ type: 'ok', text: `បានបង្កើត Playlist "${plTitle.trim()}" រួចរាល់!` });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'playlists');
    } finally {
      setSavingPlaylist(false);
    }
  };

  const openEditVideoModal = (v: VideoItem) => {
    const isShort = isShortVideoItem(v);
    setEditingVideo(v);
    setEditDraft({
      title: v.title || '',
      description: v.description || '',
      tagsText: Array.isArray(v.tags) ? v.tags.join(', ') : '',
      category: isShort ? 'Shorts' : normalizeVideoCategory(v.category),
      contentType: isShort ? 'short' : 'drama',
      playlistId: isShort ? '' : v.playlistId || '',
      episodeNumber: isShort ? 0 : Number(v.episodeNumber) || 0,
      durationLabel: v.durationLabel || (isShort ? '0:45' : '10:00'),
      isVip: Boolean(v.isVip),
      driveUrl: v.driveUrl || '',
      thumbnailUrl: v.thumbnailUrl || '',
    });
  };

  const handleEditThumbnailUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editDraft) return;
    try {
      const rawDataUrl = await readImageFileAsDataUrl(file);
      setCropModal({
        src: rawDataUrl,
        target: 'edit_thumbnail',
        preset: editDraft.contentType === 'short' ? '9:16' : '16:9',
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Thumbnail upload error',
      });
    }
  };

  const handleSaveEditedVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVideo || !editDraft) return;
    if (!editDraft.title.trim()) {
      setStatusBanner({ type: 'err', text: 'សូមបញ្ចូលចំណងជើងវីដេអូ (Title)។' });
      return;
    }
    let nextUrl = editDraft.driveUrl.trim();
    if (!nextUrl) {
      setStatusBanner({ type: 'err', text: 'សូមបញ្ចូល Link វីដេអូ (Video Link)។' });
      return;
    }

    setSavingEdit(true);
    setStatusBanner(null);
    try {
      let nextThumb = editDraft.thumbnailUrl.trim();
      const ttCheck = extractTikTokVideo(nextUrl);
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
              body: JSON.stringify({ url: nextUrl }),
            });
            if (ttRes.ok) {
              const ttData = (await ttRes.json()) as {
                resolvedUrl?: string;
                thumbnailUrl?: string;
              };
              if (ttData.resolvedUrl) nextUrl = ttData.resolvedUrl;
              if (!nextThumb && ttData.thumbnailUrl) nextThumb = ttData.thumbnailUrl;
            }
          }
        } catch {
          // Keep original TikTok URL as fallback
        }
      }

      const urlChanged = nextUrl !== (editingVideo.driveUrl || '').trim();
      const resolved = resolveVideoSource(nextUrl, urlChanged ? '' : editingVideo.driveFileId || '');
      if (!resolved.valid) {
        throw new Error(
          'Link មិនត្រឹមត្រូវទេ។ សូមប្រើ Link YouTube, TikTok, TeraBox, X, Telegram Channel, Google Drive, Dailymotion, LinkedIn ឬ Direct .mp4 URL។'
        );
      }
      if (!nextThumb && resolved.suggestedThumbnailUrl) {
        nextThumb = resolved.suggestedThumbnailUrl;
      }

      const isShort = editDraft.contentType === 'short';
      const oldPlaylistId = editingVideo.playlistId || '';
      const targetPlaylistId = isShort ? '' : editDraft.playlistId;
      const tags = Array.from(
        new Set(
          editDraft.tagsText
            .split(',')
            .map((t) => t.trim().slice(0, 40))
            .filter(Boolean)
        )
      ).slice(0, 10);

      await updateDoc(doc(db, 'videos', editingVideo.id), {
        title: editDraft.title.trim().slice(0, 180),
        description: editDraft.description.trim().slice(0, 4000),
        thumbnailUrl: nextThumb.slice(0, 200000),
        driveFileId: resolved.driveFileId.slice(0, 200),
        driveUrl: nextUrl.slice(0, 1000),
        playbackMode: resolved.playbackMode,
        playlistId: targetPlaylistId,
        episodeNumber: isShort ? 0 : Math.max(0, Number(editDraft.episodeNumber) || 0),
        durationLabel: editDraft.durationLabel.trim().slice(0, 32) || (isShort ? '0:45' : '10:00'),
        tags,
        category: isShort ? 'Shorts' : normalizeVideoCategory(editDraft.category),
        contentType: isShort ? 'short' : 'drama',
        isVip: Boolean(editDraft.isVip),
        updatedAt: serverTimestamp(),
      });

      if (oldPlaylistId !== targetPlaylistId) {
        if (oldPlaylistId) {
          const oldPl = playlists.find((p) => p.id === oldPlaylistId);
          if (oldPl && (oldPl.episodeCount || 0) > 0) {
            await updateDoc(doc(db, 'playlists', oldPlaylistId), {
              episodeCount: increment(-1),
              updatedAt: serverTimestamp(),
            });
          }
        }
        if (targetPlaylistId) {
          await updateDoc(doc(db, 'playlists', targetPlaylistId), {
            episodeCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        }
      }

      const savedTitle = editDraft.title.trim();
      setEditingVideo(null);
      setEditDraft(null);
      setStatusBanner({
        type: 'ok',
        text: `បានកែសម្រួលវីដេអូ "${savedTitle}" រួចរាល់!`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចរក្សាទុកការកែសម្រួលវីដេអូបានទេ។',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'video') {
        if (deleteAlsoDrive && deleteTarget.driveFileId) {
          let token = await ensureDriveToken();
          try {
            await deleteDriveFile(token, deleteTarget.driveFileId);
          } catch (delErr) {
            if (isDriveScopeOrAuthError(delErr)) {
              clearCachedDriveToken();
              token = await ensureDriveToken(true);
              await deleteDriveFile(token, deleteTarget.driveFileId);
            } else {
              throw delErr;
            }
          }
        }
        await deleteDoc(doc(db, 'videos', deleteTarget.id));
      } else if (deleteTarget.kind === 'playlist') {
        await deleteDoc(doc(db, 'playlists', deleteTarget.id));
      } else if (deleteTarget.kind === 'payment') {
        await deleteDoc(doc(db, 'paymentRequests', deleteTarget.id));
      } else if (deleteTarget.kind === 'payments_reviewed') {
        const targets = reviewedPayments;
        for (let i = 0; i < targets.length; i += 400) {
          const batch = writeBatch(db);
          targets.slice(i, i + 400).forEach((p) => {
            batch.delete(doc(db, 'paymentRequests', p.id));
          });
          await batch.commit();
        }
      } else if (deleteTarget.kind === 'support_chat') {
        const msgsSnap = await getDocs(
          query(collection(db, 'supportChats', deleteTarget.id, 'messages'), limit(200))
        );
        const batch = writeBatch(db);
        msgsSnap.docs.forEach((d) => batch.delete(d.ref));
        batch.delete(doc(db, 'supportChats', deleteTarget.id));
        await batch.commit();
        if (selectedChatUid === deleteTarget.id) {
          setSelectedChatUid(null);
        }
      }
      setDeleteTarget(null);
      setDeleteAlsoDrive(false);
      setStatusBanner({ type: 'ok', text: `បានលុប "${deleteTarget.title}" រួចរាល់។` });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Delete failed',
      });
    } finally {
      setDeleting(false);
    }
  };

  const updateAdDraft = (updater: (prev: AppSettings) => AppSettings) => {
    setAdConfig((prev) => {
      const next = updater(prev);
      localStorage.setItem('admin_settings_draft_v1', JSON.stringify(next));
      localStorage.setItem('admin_settings_dirty', '1');
      return next;
    });
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setStatusBanner(null);
    try {
      const sanitized: AppSettings = {
        ...adConfig,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        adminTelegramUrl: (adConfig.adminTelegramUrl || ADMIN_TELEGRAM_DEFAULT_URL)
          .trim()
          .slice(0, 300),
        adminContactQrUrl: (adConfig.adminContactQrUrl || ADMIN_CONTACT_QR_DEFAULT_URL)
          .trim()
          .slice(0, 250000),
        adsGlobalCooldownSec: Math.max(5, Number(adConfig.adsGlobalCooldownSec) || 45),
        adsMaxPerPage: Math.min(10, Math.max(0, Number(adConfig.adsMaxPerPage) || 3)),
        vipPriceUsd: Math.max(0, Number(adConfig.vipPriceUsd) || 2.99),
        vipPriceKhr: Math.max(0, Number(adConfig.vipPriceKhr) || 12000),
        shopEnabled: Boolean(adConfig.shopEnabled),
        shopSellerFeeUsd:
          typeof adConfig.shopSellerFeeUsd === 'number'
            ? Math.max(0, Number(adConfig.shopSellerFeeUsd))
            : 0.5,
        shopSellerFeeKhr:
          typeof adConfig.shopSellerFeeKhr === 'number'
            ? Math.max(0, Number(adConfig.shopSellerFeeKhr))
            : 2000,
        shopTitle: (adConfig.shopTitle || 'ហាងលក់អីវ៉ាន់ Movie Play Drama HD')
          .trim()
          .slice(0, 120),
        shopHeroImageUrl: (adConfig.shopHeroImageUrl || settings.shopHeroImageUrl || '')
          .trim()
          .slice(0, 250000),
        shopCustomCategories: Array.isArray(adConfig.shopCustomCategories)
          ? adConfig.shopCustomCategories
          : settings.shopCustomCategories || [],
        sponsors: Array.isArray(settings.sponsors)
          ? settings.sponsors
          : adConfig.sponsors || [],
      };
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
      localStorage.removeItem('admin_settings_dirty');
      localStorage.removeItem('admin_settings_draft_v1');
      setStatusBanner({ type: 'ok', text: 'បានរក្សាទុកការកំណត់ Ads, QR Payment និងព័ត៌មានទាក់ទង Admin ដោយជោគជ័យ!' });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleApplySafeRecommend = async () => {
    updateAdDraft((prev) => ({
      ...prev,
      adsEnabled: true,
      adsRecommendApplied: true,
      adsGlobalCooldownSec: 45,
      adsMaxPerPage: 3,
      adsPlacements: RECOMMENDED_SAFE_PLACEMENTS,
    }));

    setAiAdLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/recommend-ads', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ networks: adConfig.adsNetworks }),
      });
      const data = await res.json();
      if (res.ok && data.summaryKhmer) {
        setAiAdAdvice(data.summaryKhmer);
      }
    } catch {
      // Safe preset still applied locally
    } finally {
      setAiAdLoading(false);
    }
  };

  const handlePaymentDecision = async (
    pay: PaymentRequest,
    decision: 'approved' | 'rejected'
  ) => {
    const isSellerPay = pay.purpose === 'shop_seller';
    setReviewingId(pay.id);
    try {
      await updateDoc(doc(db, 'paymentRequests', pay.id), {
        status: decision,
        adminNote:
          decision === 'rejected'
            ? rejectNote.trim() || 'វិក្កយប័ត្រមិនត្រឹមត្រូវ'
            : isSellerPay
            ? 'Approved Shop Seller 30 Days ($0.50)'
            : 'Approved VIP 30 Days',
        reviewedBy: currentUser.uid,
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        const expiryIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
        if (isSellerPay) {
          await updateDoc(doc(db, 'users', pay.userUid), {
            shopSellerActive: true,
            shopSellerExpiresAt: expiryIso,
            shopSellerBlocked: false,
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'users', pay.userUid), {
            isVip: true,
            vipExpiresAt: expiryIso,
            updatedAt: serverTimestamp(),
          });
        }
      }

      const notifId = generateId('notif');
      await setDoc(doc(collection(db, 'notifications'), notifId), {
        id: notifId,
        targetScope: 'user',
        targetUid: pay.userUid,
        type: isSellerPay
          ? decision === 'approved'
            ? 'shop_seller_approved'
            : 'shop_seller_rejected'
          : decision === 'approved'
          ? 'vip_approved'
          : 'vip_rejected',
        title: isSellerPay
          ? decision === 'approved'
            ? 'សិទ្ធិដាក់លក់ទំនិញក្នុងហាងត្រូវបានអនុម័ត!'
            : 'សំណើបើកសិទ្ធិអ្នកលក់ $0.50 ត្រូវបានបដិសេធ'
          : decision === 'approved'
          ? 'សមាជិក VIP របស់អ្នកត្រូវបានអនុម័ត!'
          : 'សំណើបង់ប្រាក់ VIP ត្រូវបានបដិសេធ',
        message: isSellerPay
          ? decision === 'approved'
            ? 'អបអរសាទរ! ឥឡូវនេះអ្នកអាចដាក់លក់ទំនិញក្នុងហាងបានដោយសេរីរយៈពេល 30 ថ្ងៃ។'
            : rejectNote.trim() || 'សូមពិនិត្យវិក្កយប័ត្រ $0.50 ហើយផ្ញើម្ដងទៀត។'
          : decision === 'approved'
          ? 'អបអរសាទរ! ឥឡូវនេះអ្នកអាចទស្សនារឿង VIP ទាំងអស់បានរយៈពេល 30 ថ្ងៃ។'
          : rejectNote.trim() || 'សូមពិនិត្យវិក្កយប័ត្រ ហើយផ្ញើម្ដងទៀត។',
        videoId: '',
        playlistId: '',
        thumbnailUrl: '',
        actorName: currentUser.displayName,
        actorUniqueId: currentUser.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      setLightboxReceipt(null);
      setRejectNote('');
      setStatusBanner({
        type: 'ok',
        text:
          decision === 'approved'
            ? isSellerPay
              ? `បាន Approve សិទ្ធិអ្នកលក់ហាង ($0.50) សម្រាប់ ${pay.userName} រួចរាល់!`
              : `បាន Approve VIP សម្រាប់ ${pay.userName} (${pay.userUniqueId}) រួចរាល់!`
            : `បានបដិសេធសំណើរបស់ ${pay.userName}។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `paymentRequests/${pay.id}`);
    } finally {
      setReviewingId(null);
    }
  };

  const openVipExpiryModal = (u: UserProfile) => {
    setVipEditorUser(u);
    setVipExpiryInput(toDateTimeLocalInput(u.vipExpiresAt));
  };

  const handleSetVipDurationDays = async (u: UserProfile, days: number, extendFromCurrent = true) => {
    setSavingVipMember(true);
    try {
      const existingMs = u.vipExpiresAt ? Date.parse(u.vipExpiresAt) : 0;
      const baseMs =
        extendFromCurrent && !Number.isNaN(existingMs) && existingMs > Date.now()
          ? existingMs
          : Date.now();
      const nextIso = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
      await updateDoc(doc(db, 'users', u.uid), {
        isVip: true,
        vipExpiresAt: nextIso,
        updatedAt: serverTimestamp(),
      });
      setVipExpiryInput(toDateTimeLocalInput(nextIso));
      setVipEditorUser((prev) =>
        prev && prev.uid === u.uid ? { ...prev, isVip: true, vipExpiresAt: nextIso } : prev
      );
      setStatusBanner({
        type: 'ok',
        text: `បានកំណត់ VIP ជូន ${u.displayName} រហូតដល់ ${formatDateTime(nextIso)}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    } finally {
      setSavingVipMember(false);
    }
  };

  const handleSaveCustomVipExpiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vipEditorUser) return;
    setSavingVipMember(true);
    try {
      let nextIso = '';
      if (vipExpiryInput.trim()) {
        const parsed = new Date(vipExpiryInput);
        if (Number.isNaN(parsed.getTime())) {
          setStatusBanner({ type: 'err', text: 'កាលបរិច្ឆេទមិនត្រឹមត្រូវទេ។' });
          setSavingVipMember(false);
          return;
        }
        nextIso = parsed.toISOString();
      }
      await updateDoc(doc(db, 'users', vipEditorUser.uid), {
        isVip: true,
        vipExpiresAt: nextIso,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'ok',
        text: nextIso
          ? `បានកំណត់ថ្ងៃផុតកំណត់ VIP របស់ ${vipEditorUser.displayName} នៅ ${formatDateTime(nextIso)}`
          : `បានកំណត់ VIP គ្មានថ្ងៃផុតកំណត់ជូន ${vipEditorUser.displayName}`,
      });
      setVipEditorUser(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${vipEditorUser.uid}`);
    } finally {
      setSavingVipMember(false);
    }
  };

  const handleRevokeUserVip = async (u: UserProfile) => {
    setSavingVipMember(true);
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        isVip: false,
        vipExpiresAt: '',
        updatedAt: serverTimestamp(),
      });
      if (vipEditorUser?.uid === u.uid) {
        setVipEditorUser(null);
      }
      setStatusBanner({
        type: 'ok',
        text: `បានដកសិទ្ធិ VIP ពី ${u.displayName} រួចរាល់។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    } finally {
      setSavingVipMember(false);
    }
  };

  const handleToggleUserBan = async (u: UserProfile) => {
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        isBanned: !u.isBanned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleToggleUserUpload = async (u: UserProfile) => {
    const nextVal = !Boolean(u.canUpload);
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        canUpload: nextVal,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'ok',
        text: nextVal
          ? `បានបើកសិទ្ធិ Upload-Only ជូន ${u.displayName} រួចរាល់ (អាច Upload វីដេអូបានតែប៉ុណ្ណោះ មិនអាចកែសម្រួល ឬចូល Admin Manager បានទេ)។`
          : `បានដកសិទ្ធិ Upload ពី ${u.displayName} រួចរាល់។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  // Shop Manager & AI VIP/Non-VIP Audit Scanner Handlers
  const shopAuditReport = useMemo(
    () => auditShopMembersAndListings(users, shopProducts, payments, memberNowMs),
    [users, shopProducts, payments, memberNowMs]
  );

  const handleToggleShopOpen = async (nextOpen: boolean) => {
    setSavingShopToggle(true);
    try {
      const nextSettings: AppSettings = {
        ...settings,
        ...adConfig,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        shopEnabled: nextOpen,
        shopSellerFeeUsd:
          typeof adConfig.shopSellerFeeUsd === 'number'
            ? Math.max(0, Number(adConfig.shopSellerFeeUsd))
            : 0.5,
        shopSellerFeeKhr:
          typeof adConfig.shopSellerFeeKhr === 'number'
            ? Math.max(0, Number(adConfig.shopSellerFeeKhr))
            : 2000,
        shopTitle: (adConfig.shopTitle || 'ហាងលក់អីវ៉ាន់ Movie Play Drama HD')
          .trim()
          .slice(0, 120),
        shopHeroImageUrl: (settings.shopHeroImageUrl || adConfig.shopHeroImageUrl || '')
          .trim()
          .slice(0, 250000),
        shopCustomCategories:
          settings.shopCustomCategories || adConfig.shopCustomCategories || [],
        sponsors: Array.isArray(settings.sponsors)
          ? settings.sponsors
          : adConfig.sponsors || [],
      };
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...nextSettings,
        updatedAt: serverTimestamp(),
      });
      setAdConfig(nextSettings);
      localStorage.removeItem('admin_settings_dirty');
      localStorage.removeItem('admin_settings_draft_v1');
      setStatusBanner({
        type: 'ok',
        text: nextOpen
          ? 'បានបើកហាងលក់អីវ៉ាន់ជាសាធារណៈ! ឥឡូវនេះ Users អាចចូលទិញ និងដាក់លក់ទំនិញបានហើយ។'
          : 'បានបិទហាងលក់អីវ៉ាន់បណ្តោះអាសន្ន។',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    } finally {
      setSavingShopToggle(false);
    }
  };

  const handleRunAiShopAudit = async () => {
    setShopAuditLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/audit-shop-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          summary: {
            totalUsers: users.length,
            vipAutoAllowedCount: shopAuditReport.vipAllowedUsers.length,
            paidMonthlySellerCount: shopAuditReport.paidSellerUsers.length,
            noVipCount: shopAuditReport.noVipUsers.length,
            totalProducts: shopProducts.length,
            totalOrders: shopOrders.length,
            issuesCount: shopAuditReport.issues.length,
          },
          issues: shopAuditReport.issues.map((i) => ({
            type: i.type,
            user: `${i.user.displayName} (${i.user.uniqueUserId})`,
            detail: i.detailKhmer,
          })),
        }),
      });
      const data = await res.json();
      if (res.ok && data.reportKhmer) {
        setShopAiReport({
          reportKhmer: data.reportKhmer,
          engine: data.engine || 'free-unlimited-ai',
          auditedAt: data.auditedAt || new Date().toISOString(),
        });
      }
    } catch {
      setShopAiReport({
        reportKhmer:
          shopAuditReport.issues.length === 0
            ? 'ប្រព័ន្ធស្កេនរួចរាល់៖ សមាជិក VIP និង Non-VIP មានសិទ្ធិត្រឹមត្រូវ មិនមានកំហុសទេ។'
            : `រកឃើញកំហុស ${shopAuditReport.issues.length} ករណី! សូមចុចកែសម្រួលដើម្បីធានាសុវត្ថិភាពហាង។`,
        engine: 'free-unlimited-audit-rules',
        auditedAt: new Date().toISOString(),
      });
    } finally {
      setShopAuditLoading(false);
    }
  };

  const handleFixAuditIssue = async (issue: ShopAuditIssue) => {
    setFixingIssueId(issue.id);
    try {
      const batch = writeBatch(db);
      if (issue.type === 'stale_vip_flag') {
        batch.update(doc(db, 'users', issue.user.uid), {
          isVip: false,
          vipExpiresAt: '',
          updatedAt: serverTimestamp(),
        });
      } else if (issue.type === 'stale_seller_flag') {
        batch.update(doc(db, 'users', issue.user.uid), {
          shopSellerActive: false,
          shopSellerExpiresAt: '',
          updatedAt: serverTimestamp(),
        });
      } else if (issue.type === 'unauthorized_active_listings') {
        for (const pid of issue.listingIds) {
          batch.update(doc(db, 'shopProducts', pid), {
            status: 'hidden',
            updatedAt: serverTimestamp(),
          });
        }
      } else if (issue.type === 'banned_with_privileges') {
        batch.update(doc(db, 'users', issue.user.uid), {
          isVip: false,
          vipExpiresAt: '',
          shopSellerActive: false,
          shopSellerExpiresAt: '',
          shopSellerBlocked: true,
          updatedAt: serverTimestamp(),
        });
        for (const pid of issue.listingIds) {
          batch.update(doc(db, 'shopProducts', pid), {
            status: 'hidden',
            updatedAt: serverTimestamp(),
          });
        }
      } else if (issue.type === 'vip_paid_duplicate_pending') {
        const dup = payments.find(
          (p) =>
            p.userUid === issue.user.uid &&
            p.purpose === 'shop_seller' &&
            p.status === 'pending'
        );
        if (dup) {
          batch.update(doc(db, 'paymentRequests', dup.id), {
            status: 'rejected',
            adminNote: 'សមាជិក VIP ដាក់លក់បានស្វ័យប្រវត្តិ (មិនចាំបាច់បង់ $0.50 ទេ)',
            reviewedBy: currentUser.uid,
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
      setStatusBanner({
        type: 'ok',
        text: `បានកែសម្រួលកំហុសសម្រាប់ ${issue.user.displayName} រួចរាល់!`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'shopAuditFix');
    } finally {
      setFixingIssueId(null);
    }
  };

  const handleFixAllAuditIssues = async () => {
    if (shopAuditReport.issues.length === 0) return;
    setFixingIssueId('ALL');
    try {
      for (const issue of shopAuditReport.issues) {
        await handleFixAuditIssue(issue);
      }
      setStatusBanner({
        type: 'ok',
        text: `បានកែសម្រួលកំហុសទាំងអស់ (${shopAuditReport.issues.length} ករណី) ដោយជោគជ័យ!`,
      });
    } finally {
      setFixingIssueId(null);
    }
  };

  const handleToggleSellerBlock = async (u: UserProfile) => {
    const nextBlocked = !Boolean(u.shopSellerBlocked);
    try {
      await updateDoc(doc(db, 'users', u.uid), {
        shopSellerBlocked: nextBlocked,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'ok',
        text: nextBlocked
          ? `បានបិទសិទ្ធិដាក់លក់ទំនិញរបស់ ${u.displayName} រួចរាល់។`
          : `បានបើកសិទ្ធិដាក់លក់ឱ្យ ${u.displayName} ឡើងវិញ។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleGrantSellerMonth = async (u: UserProfile, enable: boolean) => {
    try {
      const nextIso = enable
        ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        : '';
      await updateDoc(doc(db, 'users', u.uid), {
        shopSellerActive: enable,
        shopSellerExpiresAt: nextIso,
        shopSellerBlocked: false,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'ok',
        text: enable
          ? `បានអនុញ្ញាតសិទ្ធិអ្នកលក់ ($0.50/ខែ) រយៈពេល 30 ថ្ងៃជូន ${u.displayName}!`
          : `បានបិទគម្រោងអ្នកលក់ $0.50 របស់ ${u.displayName}។`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${u.uid}`);
    }
  };

  const handleAdminToggleProductVisibility = async (p: ShopProduct) => {
    try {
      await updateDoc(doc(db, 'shopProducts', p.id), {
        status: p.status === 'active' ? 'hidden' : 'active',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `shopProducts/${p.id}`);
    }
  };

  const handleAdminDeleteProduct = async (p: ShopProduct) => {
    try {
      await deleteDoc(doc(db, 'shopProducts', p.id));
      setStatusBanner({ type: 'ok', text: `បានលុបទំនិញ "${p.title}" ចេញពីហាង។` });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shopProducts/${p.id}`);
    }
  };

  const handleSendAdminSupportReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChatUid || sendingSupportReply) return;
    const cleaned = supportReply.trim().slice(0, 1000);
    if (!cleaned) return;

    const targetMeta = activeChatThread || activeChatUser;
    if (!targetMeta) return;

    const targetUniqueId =
      activeChatThread?.uniqueUserId || activeChatUser?.uniqueUserId || 'KHM-USER';
    const targetName = activeChatThread?.userName || activeChatUser?.displayName || 'Viewer';
    const targetEmail = activeChatThread?.userEmail || activeChatUser?.email || '';

    setSendingSupportReply(true);
    const msgId = generateId('msg');
    try {
      const batch = writeBatch(db);
      const threadRef = doc(db, 'supportChats', selectedChatUid);
      const msgRef = doc(db, 'supportChats', selectedChatUid, 'messages', msgId);

      if (!activeChatThread) {
        batch.set(threadRef, {
          uid: selectedChatUid,
          uniqueUserId: targetUniqueId,
          userName: targetName,
          userEmail: targetEmail,
          lastMessage: cleaned.slice(0, 600),
          lastSenderRole: 'admin',
          unreadForAdmin: 0,
          unreadForUser: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(threadRef, {
          lastMessage: cleaned.slice(0, 600),
          lastSenderRole: 'admin',
          unreadForAdmin: 0,
          unreadForUser: increment(1),
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(msgRef, {
        id: msgId,
        chatUid: selectedChatUid,
        senderUid: currentUser.uid,
        senderName: currentUser.displayName,
        senderUniqueId: currentUser.uniqueUserId,
        senderRole: 'admin',
        text: cleaned,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setSupportReply('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `supportChats/${selectedChatUid}`);
    } finally {
      setSendingSupportReply(false);
    }
  };

  const handleSendAiChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = chatInput.trim();
    if (!prompt) return;
    setChatInput('');
    setChatHistory((prev) => [...prev, { role: 'user', text: prompt }]);
    setChatLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/manager-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          message: prompt,
          context: {
            totalVideos: videos.length,
            totalPlaylists: playlists.length,
            totalUsers: users.length,
            pendingPayments: pendingPayments.length,
            adsEnabled: adConfig.adsEnabled,
            activeAdSlots: adConfig.adsPlacements.filter((p) => p.enabled).length,
            vipPriceUsd: adConfig.vipPriceUsd,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI error');
      setChatHistory((prev) => [...prev, { role: 'ai', text: data.reply }]);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        {
          role: 'ai',
          text: err instanceof Error ? err.message : 'មានបញ្ហាភ្ជាប់ AI Manager។',
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const activeSlotsCount = adConfig.adsPlacements.filter((p) => p.enabled).length;
  const unsafeCooldown = adConfig.adsGlobalCooldownSec < 30;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Admin Header & Quick KPI Strip */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <p className="text-xs font-medium text-rose-400">Admin Studio Manager</p>
          <h1 className="text-2xl font-bold text-white mt-0.5">
            គ្រប់គ្រងវីដេអូ Google Drive, Ads និងសមាជិក VIP
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 tabular-nums">
          <span>វីដេអូ៖ <strong className="text-white">{videos.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Playlists៖ <strong className="text-white">{playlists.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>សមាជិក៖ <strong className="text-white">{users.length}</strong></span>
          <span aria-hidden="true">·</span>
          <span>
            រង់ចាំ Approve VIP៖{' '}
            <strong className={pendingPayments.length > 0 ? 'text-amber-400' : 'text-white'}>
              {pendingPayments.length}
            </strong>
          </span>
        </div>
      </div>

      {/* Admin Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-[#12141C] border border-white/10 rounded-xl p-1.5 w-full sm:w-fit">
        {[
          { id: 'upload' as AdminTab, label: 'Upload & Drive', icon: Video },
          { id: 'hero_fonts' as AdminTab, label: 'Hero & Font ខ្មែរ', icon: TypeIcon },
          {
            id: 'sponsors' as AdminTab,
            label: `Sponsor វីដេអូ (${settings.sponsors?.length || 0})`,
            icon: Sparkles,
          },
          { id: 'ads' as AdminTab, label: 'Ads Manager', icon: Megaphone },
          {
            id: 'vip_payments' as AdminTab,
            label: `VIP & QR (${pendingPayments.length})`,
            icon: QrCode,
          },
          { id: 'members' as AdminTab, label: `សមាជិក (${users.length})`, icon: Users },
          {
            id: 'shop_manager' as AdminTab,
            label:
              shopAuditReport.issues.length > 0
                ? `ហាង & AI Audit (${shopAuditReport.issues.length})`
                : 'ហាង & AI Audit',
            icon: Store,
          },
          {
            id: 'support_chats' as AdminTab,
            label: unreadSupportCount > 0 ? `Chats (${unreadSupportCount})` : 'Chats',
            icon: MessageCircle,
          },
          { id: 'ai_copilot' as AdminTab, label: 'AI Manager', icon: Bot },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {statusBanner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button type="button" onClick={() => setStatusBanner(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: UPLOAD & PLAYLISTS & GOOGLE DRIVE */}
      {activeTab === 'upload' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePublishVideo}
            className="lg:col-span-7 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-white">បង្ហោះវីដេអូថ្មី (YouTube Standard)</h2>
                <p className="text-xs text-slate-400">
                  រក្សាទុកទិន្នន័យសាកល្បងស្វ័យប្រវត្តិ (Auto-saved) ការពារការបាត់បង់
                </p>
              </div>
              <button
                type="button"
                onClick={handleAiGenerateMetadata}
                disabled={aiMetaLoading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiMetaLoading ? 'AI កំពុងសរសេរ...' : 'AI បង្កើត Title & Tags'}</span>
              </button>
            </div>

            {/* Content Placement Switch: Drama vs Isolated Shorts */}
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
                  វីដេអូ Shorts នេះនឹងបង្ហាញតែនៅក្នុងប៊ូតុង <strong>Shorts</strong> ដាច់ដោយឡែកប៉ុណ្ណោះ — មិនបង្ហាញលាយជាមួយ «រឿងទាំងអស់» ឡើយ។
                </p>
              )}
            </div>

            {/* Video Source Selector */}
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
                          ជ្រើសយក
                        </button>
                      </div>
                    </div>
                  ))}
                  {!driveLoading && driveFiles.length === 0 && (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      ចុច Refresh Drive ដើម្បីទាញវីដេអូពី Google Drive
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Playlist + Episode (Hidden for isolated Shorts) */}
            {(draft.contentType || 'drama') !== 'short' && (
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      ដាក់ចូល Playlist / ស៊េរីរឿង
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPlaylistModal(true)}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300 font-medium"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>+ បង្កើត Playlist</span>
                    </button>
                  </div>
                  <select
                    value={draft.playlistId}
                    onChange={(e) => setDraft((p) => ({ ...p, playlistId: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                  >
                    <option value="">វីដេអូទោល (Standalone Video)</option>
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
                      className="w-full px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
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

            {/* Title */}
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

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ការពិពណ៌នា (Description)
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={draft.description}
                onChange={(e) => setDraft((p) => ({ ...p, description: e.target.value }))}
                placeholder="សរសេររឿងសង្ខេប ឬព័ត៌មានលម្អិត..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* Tags & Duration & Thumbnail */}
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Tags (បំបែកដោយក្បៀស ,)
                </label>
                <input
                  type="text"
                  value={draft.tagsText}
                  onChange={(e) => setDraft((p) => ({ ...p, tagsText: e.target.value }))}
                  placeholder="khmer drama, romance, episode 1"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  រយៈពេលវីដេអូ (Duration)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={draft.durationLabel}
                  onChange={(e) => setDraft((p) => ({ ...p, durationLabel: e.target.value }))}
                  placeholder="14:35"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white font-mono focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {/* Thumbnail */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Thumbnail (Upload រូបភាព ឬ URL — បើទុកទទេនឹងយកពី Drive ស្វ័យប្រវត្តិ)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="px-3.5 py-2 rounded-xl bg-[#1A1D28] border border-white/15 hover:border-white/30 text-xs font-medium text-white cursor-pointer">
                  <span>Upload Thumbnail</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleThumbnailUpload}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={draft.thumbnailUrl}
                  onChange={(e) => setDraft((p) => ({ ...p, thumbnailUrl: e.target.value }))}
                  placeholder="ឬដាក់ Image URL..."
                  className="flex-1 min-w-[180px] px-3.5 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                />
              </div>
              {draft.thumbnailUrl && (
                <div className="flex flex-wrap items-center gap-3">
                  <img
                    src={draft.thumbnailUrl}
                    alt="Thumbnail preview"
                    referrerPolicy="no-referrer"
                    className="h-24 rounded-lg object-cover border border-white/10"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setCropModal({
                        src: draft.thumbnailUrl,
                        target: 'thumbnail',
                        preset: (draft.contentType || 'drama') === 'short' ? '9:16' : '16:9',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-xs font-semibold text-rose-200"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Crop រូបភាព Thumbnail</span>
                  </button>
                </div>
              )}
            </div>

            {/* VIP Lock Toggle */}
            <label className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-white">ចាក់សោរសម្រាប់តែសមាជិក VIP</p>
                <p className="text-xs text-slate-400">
                  អ្នកទស្សនាត្រូវ Subscribe ប្រចាំខែ (ABA/ACLEDA) និងរង់ចាំ Admin Approve ទើបមើលបាន
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.isVip}
                onChange={(e) => setDraft((p) => ({ ...p, isVip: e.target.checked }))}
                className="w-5 h-5 accent-amber-500"
              />
            </label>

            <button
              type="submit"
              disabled={publishing}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {publishing ? 'កំពុងបង្ហោះ និងជូនដំណឹង...' : 'បង្ហោះវីដេអូជាសាធារណៈ (Publish)'}
            </button>
          </form>

          {/* Right Column: Playlists & Published Videos Management */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">បញ្ជី Playlists ({playlists.length})</h3>
                <button
                  type="button"
                  onClick={() => setShowPlaylistModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ថ្មី</span>
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/5 rounded-xl p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-white truncate">{pl.title}</p>
                      <p className="text-slate-400">
                        {pl.category} · {pl.episodeCount} ភាគ {pl.isVip ? '· VIP' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ kind: 'playlist', id: pl.id, title: pl.title })
                      }
                      className="p-2 text-slate-400 hover:text-rose-400"
                      aria-label="Delete playlist"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {playlists.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-4">មិនទាន់មាន Playlist ទេ</p>
                )}
              </div>
            </div>

            <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-white">វីដេអូដែលបានបង្ហោះ ({videos.length})</h3>
                <div className="flex items-center gap-1 bg-[#1A1D28] p-1 rounded-lg border border-white/10">
                  {(['all', 'drama', 'short'] as const).map((tabKey) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setVideoListFilter(tabKey)}
                      className={`px-2 py-1 rounded text-[10px] font-semibold transition-colors ${
                        videoListFilter === tabKey
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tabKey === 'all' ? 'ទាំងអស់' : tabKey === 'drama' ? 'រឿង' : 'Shorts'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5 max-h-96 overflow-y-auto">
                {videos
                  .filter((v) => {
                    if (videoListFilter === 'short') return isShortVideoItem(v);
                    if (videoListFilter === 'drama') return !isShortVideoItem(v);
                    return true;
                  })
                  .map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/5 rounded-xl p-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => onWatchVideo(v)}
                        className="text-left min-w-0 flex-1"
                      >
                        <p className="text-xs font-semibold text-white truncate hover:text-rose-400">
                          {isShortVideoItem(v) && (
                            <span className="mr-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              Shorts
                            </span>
                          )}
                          {v.title}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {isShortVideoItem(v) ? 'Shorts វីដេអូខ្លី' : v.category} · {formatViews(v.views)} ដង · {formatViews(v.likesCount || 0)} Like {v.isVip ? '· VIP' : ''}
                        </p>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditVideoModal(v)}
                          className="p-2 rounded-lg text-slate-300 hover:text-amber-300 hover:bg-amber-500/10 transition-colors"
                          aria-label="Edit video"
                          title="កែសម្រួលវីដេអូ (Edit)"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'video',
                              id: v.id,
                              title: v.title,
                              driveFileId: v.driveFileId,
                            })
                          }
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                          aria-label="Delete video"
                          title="លុបវីដេអូ"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                {videos.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-4">មិនទាន់មានវីដេអូទេ</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ADS MANAGER (AdMob, Adsterra, Google Ads) */}
      {activeTab === 'ads' && (
        <div className="space-y-6">
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white">
                  ប្រព័ន្ធគ្រប់គ្រងពាណិជ្ជកម្ម (AdMob · Adsterra · Google Ads)
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  ដាក់ពាណិជ្ជកម្មនៅត្រង់ណាក៏បានតាមចិត្ត កំណត់ពេលវេលាស្តង់ដាកុំឱ្យខូចគណនី Ads ឬប្រើ Recommend។
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleApplySafeRecommend}
                  disabled={aiAdLoading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{aiAdLoading ? 'កំពុងវិភាគ...' : 'Recommend ស្តង់ដាសុវត្ថិភាព'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={savingSettings}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                >
                  {savingSettings ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ Ads'}
                </button>
              </div>
            </div>

            {aiAdAdvice && (
              <div className="bg-amber-500/10 border border-amber-400/25 rounded-xl p-4 text-xs text-amber-200 leading-relaxed">
                <strong className="block text-amber-300 mb-1">អនុសាសន៍ពី AI Ads Advisor៖</strong>
                {aiAdAdvice}
              </div>
            )}

            {(unsafeCooldown || activeSlotsCount > 4) && (
              <div className="flex items-start gap-2.5 bg-rose-500/10 border border-rose-500/25 rounded-xl p-4 text-xs text-rose-300">
                <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">ការព្រមានសុវត្ថិភាពពាណិជ្ជកម្ម (Anti-Ban Check)</p>
                  <p className="mt-0.5">
                    {unsafeCooldown
                      ? 'ចន្លោះពេល Ads Cooldown តិចជាង 30 វិនាទី អាចបង្កហានិភ័យដល់ AdSense/Adsterra។ '
                      : ''}
                    {activeSlotsCount > 4
                      ? `អ្នកបានបើក ${activeSlotsCount} Slots ក្នុងពេលតែមួយ។ សូមណែនាំ <= 3 Slots/ទំព័រ។`
                      : ''}
                  </p>
                </div>
              </div>
            )}

            {/* Global Controls */}
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="flex items-center justify-between bg-[#1A1D28] border border-white/10 rounded-xl p-4 cursor-pointer">
                <span className="text-xs font-semibold text-white">បើកដំណើរការ Ads</span>
                <input
                  type="checkbox"
                  checked={adConfig.adsEnabled}
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, adsEnabled: e.target.checked }))
                  }
                  className="w-5 h-5 accent-rose-500"
                />
              </label>

              <label className="flex items-center justify-between bg-[#1A1D28] border border-white/10 rounded-xl p-4 cursor-pointer">
                <span className="text-xs font-semibold text-white">បង្ហាញ Ads ដល់ VIP ដែរ?</span>
                <input
                  type="checkbox"
                  checked={adConfig.adsShowToVip}
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, adsShowToVip: e.target.checked }))
                  }
                  className="w-5 h-5 accent-rose-500"
                />
              </label>

              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Global Cooldown (វិនាទី &ge; 30s)
                </label>
                <input
                  type="number"
                  min={5}
                  value={adConfig.adsGlobalCooldownSec}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsGlobalCooldownSec: Number(e.target.value),
                    }))
                  }
                  className="w-full bg-transparent text-sm font-mono font-bold text-white focus:outline-none"
                />
              </div>

              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Max Ads Per Page (Recommended: 3)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={adConfig.adsMaxPerPage}
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, adsMaxPerPage: Number(e.target.value) }))
                  }
                  className="w-full bg-transparent text-sm font-mono font-bold text-white focus:outline-none"
                />
              </div>
            </div>

            {/* Ad Networks Credentials */}
            <div className="grid md:grid-cols-3 gap-4">
              {/* AdMob */}
              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Google AdMob</span>
                  <input
                    type="checkbox"
                    checked={adConfig.adsNetworks.admob.enabled}
                    onChange={(e) =>
                      updateAdDraft((p) => ({
                        ...p,
                        adsNetworks: {
                          ...p.adsNetworks,
                          admob: { ...p.adsNetworks.admob, enabled: e.target.checked },
                        },
                      }))
                    }
                    className="w-4 h-4 accent-rose-500"
                  />
                </div>
                <input
                  type="text"
                  value={adConfig.adsNetworks.admob.appId}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        admob: { ...p.adsNetworks.admob, appId: e.target.value },
                      },
                    }))
                  }
                  placeholder="AdMob App ID"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  value={adConfig.adsNetworks.admob.bannerUnitId}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        admob: { ...p.adsNetworks.admob, bannerUnitId: e.target.value },
                      },
                    }))
                  }
                  placeholder="Banner Unit ID"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
              </div>

              {/* Adsterra */}
              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Adsterra</span>
                  <input
                    type="checkbox"
                    checked={adConfig.adsNetworks.adsterra.enabled}
                    onChange={(e) =>
                      updateAdDraft((p) => ({
                        ...p,
                        adsNetworks: {
                          ...p.adsNetworks,
                          adsterra: { ...p.adsNetworks.adsterra, enabled: e.target.checked },
                        },
                      }))
                    }
                    className="w-4 h-4 accent-rose-500"
                  />
                </div>
                <input
                  type="text"
                  value={adConfig.adsNetworks.adsterra.publisherId}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        adsterra: { ...p.adsNetworks.adsterra, publisherId: e.target.value },
                      },
                    }))
                  }
                  placeholder="Adsterra Publisher ID"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  value={adConfig.adsNetworks.adsterra.smartLinkUrl}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        adsterra: { ...p.adsNetworks.adsterra, smartLinkUrl: e.target.value },
                      },
                    }))
                  }
                  placeholder="Adsterra SmartLink URL"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
              </div>

              {/* Google Ads */}
              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">Google Ads / AdSense</span>
                  <input
                    type="checkbox"
                    checked={adConfig.adsNetworks.google_ads.enabled}
                    onChange={(e) =>
                      updateAdDraft((p) => ({
                        ...p,
                        adsNetworks: {
                          ...p.adsNetworks,
                          google_ads: { ...p.adsNetworks.google_ads, enabled: e.target.checked },
                        },
                      }))
                    }
                    className="w-4 h-4 accent-rose-500"
                  />
                </div>
                <input
                  type="text"
                  value={adConfig.adsNetworks.google_ads.publisherClientId}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        google_ads: {
                          ...p.adsNetworks.google_ads,
                          publisherClientId: e.target.value,
                        },
                      },
                    }))
                  }
                  placeholder="ca-pub-XXXXXXXXXXXXXXXX"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
                <input
                  type="text"
                  value={adConfig.adsNetworks.google_ads.displaySlotId}
                  onChange={(e) =>
                    updateAdDraft((p) => ({
                      ...p,
                      adsNetworks: {
                        ...p.adsNetworks,
                        google_ads: { ...p.adsNetworks.google_ads, displaySlotId: e.target.value },
                      },
                    }))
                  }
                  placeholder="Display Slot ID"
                  className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
                />
              </div>
            </div>

            {/* Flexible Placements & Timings Table */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white">
                ទីតាំងបង្ហាញ Ads និងការកំណត់ពេលវេលា (Placements &amp; Timings)
              </h3>
              <div className="space-y-2.5">
                {adConfig.adsPlacements.map((slotCfg: AdPlacementConfig, idx: number) => (
                  <div
                    key={slotCfg.id}
                    className="grid md:grid-cols-12 gap-3 items-center bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 text-xs"
                  >
                    <label className="md:col-span-4 flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={slotCfg.enabled}
                        onChange={(e) =>
                          updateAdDraft((p) => {
                            const next = [...p.adsPlacements];
                            next[idx] = { ...next[idx], enabled: e.target.checked };
                            return { ...p, adsPlacements: next };
                          })
                        }
                        className="w-4 h-4 accent-rose-500 shrink-0"
                      />
                      <span className="font-medium text-white">{slotCfg.label}</span>
                    </label>

                    <div className="md:col-span-2">
                      <select
                        value={slotCfg.network}
                        onChange={(e) =>
                          updateAdDraft((p) => {
                            const next = [...p.adsPlacements];
                            next[idx] = {
                              ...next[idx],
                              network: e.target.value as AdNetworkType,
                            };
                            return { ...p, adsPlacements: next };
                          })
                        }
                        className="w-full px-2.5 py-2 rounded-lg bg-[#12141C] border border-white/10 text-white"
                      >
                        <option value="google_ads">Google Ads</option>
                        <option value="adsterra">Adsterra</option>
                        <option value="admob">AdMob</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <input
                        type="text"
                        value={slotCfg.adUnitId}
                        onChange={(e) =>
                          updateAdDraft((p) => {
                            const next = [...p.adsPlacements];
                            next[idx] = { ...next[idx], adUnitId: e.target.value };
                            return { ...p, adsPlacements: next };
                          })
                        }
                        placeholder="Unit / Slot ID"
                        className="w-full px-2.5 py-2 rounded-lg bg-[#12141C] border border-white/10 text-white font-mono"
                      />
                    </div>

                    <div className="md:col-span-2 flex items-center gap-1.5">
                      <span className="text-slate-400 shrink-0">Cooldown:</span>
                      <input
                        type="number"
                        min={5}
                        value={slotCfg.cooldownSec}
                        onChange={(e) =>
                          updateAdDraft((p) => {
                            const next = [...p.adsPlacements];
                            next[idx] = {
                              ...next[idx],
                              cooldownSec: Number(e.target.value),
                            };
                            return { ...p, adsPlacements: next };
                          })
                        }
                        className="w-16 px-2 py-1.5 rounded-lg bg-[#12141C] border border-white/10 text-white font-mono tabular-nums"
                      />
                      <span className="text-slate-500">s</span>
                    </div>

                    <div className="md:col-span-2 flex items-center gap-1.5">
                      <span className="text-slate-400 shrink-0">Skip:</span>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={slotCfg.skipDelaySec}
                        onChange={(e) =>
                          updateAdDraft((p) => {
                            const next = [...p.adsPlacements];
                            next[idx] = {
                              ...next[idx],
                              skipDelaySec: Number(e.target.value),
                            };
                            return { ...p, adsPlacements: next };
                          })
                        }
                        className="w-14 px-2 py-1.5 rounded-lg bg-[#12141C] border border-white/10 text-white font-mono tabular-nums"
                      />
                      <span className="text-slate-500">s</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: VIP PAYMENTS & ABA/ACLEDA QR SETUP */}
      {activeTab === 'vip_payments' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left: Payment Approval Notifications Queue */}
          <div className="lg:col-span-7 bg-[#12141C] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">
                  សំណើរង់ចាំការ Approve សមាជិក VIP ({pendingPayments.length})
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  បង្ហាញរូបវិក្កយប័ត្រ, លេខ ID និងឈ្មោះគណនីរបស់ User ដើម្បីត្រួតពិនិត្យ និង Approve ពេលណាក៏បាន
                </p>
              </div>

              {reviewedPayments.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteTarget({
                      kind: 'payments_reviewed',
                      id: 'reviewed',
                      title: `ប្រវត្តិវិក្កយប័ត្រដែលបានពិនិត្យរួច (${reviewedPayments.length})`,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-semibold text-rose-300 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear ប្រវត្តិរួចរាល់ ({reviewedPayments.length})</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {payments.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-8">
                  មិនទាន់មានសំណើបង់ប្រាក់ VIP នៅឡើយទេ។
                </p>
              ) : (
                payments.map((pay) => (
                  <div
                    key={pay.id}
                    className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row gap-4 justify-between"
                  >
                    <div className="flex gap-3.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => setLightboxReceipt(pay)}
                        className="w-20 h-24 rounded-lg overflow-hidden bg-black border border-white/15 shrink-0 hover:opacity-90 transition-opacity"
                      >
                        <img
                          src={pay.receiptImageUrl}
                          alt={`Receipt ${pay.userUniqueId}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">{pay.userName}</span>
                          <span className="font-mono text-amber-400">{pay.userUniqueId}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              pay.purpose === 'shop_seller'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {pay.purpose === 'shop_seller' ? 'អ្នកលក់ហាង $0.50' : 'សមាជិក VIP'}
                          </span>
                        </div>
                        <p className="text-slate-400 truncate">{pay.userEmail}</p>
                        <p className="text-slate-200 font-medium">
                          {pay.bankMethod} · ${pay.amountUsd.toFixed(2)} · {formatDateTime(pay.createdAt)}
                        </p>
                        {pay.transactionNote && (
                          <p className="text-slate-400 italic">"{pay.transactionNote}"</p>
                        )}
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                      <span
                        className={`text-xs font-semibold ${
                          pay.status === 'approved'
                            ? 'text-emerald-400'
                            : pay.status === 'rejected'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {pay.status === 'approved'
                          ? 'Approved'
                          : pay.status === 'rejected'
                          ? 'Rejected'
                          : 'រង់ចាំ Approve'}
                      </span>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setLightboxReceipt(pay)}
                          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
                        >
                          ពិនិត្យរូប
                        </button>
                        {pay.status === 'pending' && (
                          <button
                            type="button"
                            disabled={reviewingId === pay.id}
                            onClick={() => handlePaymentDecision(pay, 'approved')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'payment',
                              id: pay.id,
                              title: `វិក្កយប័ត្ររបស់ ${pay.userName} (${pay.userUniqueId})`,
                            })
                          }
                          title="Clear វិក្កយប័ត្រនេះ"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-medium text-rose-300 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right: ABA & ACLEDA QR Upload Form */}
          <div className="lg:col-span-5 bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
            <h2 className="text-lg font-bold text-white">កំណត់ ABA / ACLEDA QR &amp; តម្លៃ VIP</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">តម្លៃ VIP (USD / ខែ)</label>
                <input
                  type="number"
                  step="0.01"
                  value={adConfig.vipPriceUsd}
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, vipPriceUsd: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">តម្លៃ VIP (KHR / ខែ)</label>
                <input
                  type="number"
                  step="500"
                  value={adConfig.vipPriceKhr}
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, vipPriceKhr: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                />
              </div>
            </div>

            {/* ABA Bank */}
            <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-sky-400">ABA Pay QR</span>
                <label className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer">
                  <span>Upload ABA QR</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const url = await compressImageFile(f, 700, 0.8);
                      updateAdDraft((p) => ({ ...p, abaQrUrl: url }));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              {adConfig.abaQrUrl && (
                <img
                  src={adConfig.abaQrUrl}
                  alt="ABA QR"
                  referrerPolicy="no-referrer"
                  className="h-32 mx-auto rounded-lg bg-white p-1.5 object-contain"
                />
              )}
              <input
                type="text"
                value={adConfig.abaAccountName}
                onChange={(e) =>
                  updateAdDraft((p) => ({ ...p, abaAccountName: e.target.value }))
                }
                placeholder="ឈ្មោះគណនី ABA"
                className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs text-white"
              />
              <input
                type="text"
                value={adConfig.abaAccountNumber}
                onChange={(e) =>
                  updateAdDraft((p) => ({ ...p, abaAccountNumber: e.target.value }))
                }
                placeholder="លេខគណនី ABA"
                className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
              />
            </div>

            {/* ACLEDA Bank */}
            <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-amber-400">ACLEDA QR</span>
                <label className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white cursor-pointer">
                  <span>Upload ACLEDA QR</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const url = await compressImageFile(f, 700, 0.8);
                      updateAdDraft((p) => ({ ...p, acledaQrUrl: url }));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              {adConfig.acledaQrUrl && (
                <img
                  src={adConfig.acledaQrUrl}
                  alt="ACLEDA QR"
                  referrerPolicy="no-referrer"
                  className="h-32 mx-auto rounded-lg bg-white p-1.5 object-contain"
                />
              )}
              <input
                type="text"
                value={adConfig.acledaAccountName}
                onChange={(e) =>
                  updateAdDraft((p) => ({ ...p, acledaAccountName: e.target.value }))
                }
                placeholder="ឈ្មោះគណនី ACLEDA"
                className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs text-white"
              />
              <input
                type="text"
                value={adConfig.acledaAccountNumber}
                onChange={(e) =>
                  updateAdDraft((p) => ({ ...p, acledaAccountNumber: e.target.value }))
                }
                placeholder="លេខគណនី ACLEDA"
                className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
              />
            </div>

            {/* Admin Telegram Link & Contact QR */}
            <div className="bg-[#1A1D28] border border-sky-400/20 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-sky-400">
                  ទាក់ទង Admin (Telegram &amp; QR)
                </span>
                <label className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white cursor-pointer shrink-0">
                  <span>Upload QR ថ្មី</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const url = await compressImageFile(f, 700, 0.8);
                      updateAdDraft((p) => ({ ...p, adminContactQrUrl: url }));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <img
                src={adConfig.adminContactQrUrl || ADMIN_CONTACT_QR_DEFAULT_URL}
                alt="Admin Telegram QR"
                referrerPolicy="no-referrer"
                className="h-32 mx-auto rounded-lg bg-white p-1.5 object-contain"
              />
              <input
                type="url"
                value={adConfig.adminTelegramUrl || ADMIN_TELEGRAM_DEFAULT_URL}
                onChange={(e) =>
                  updateAdDraft((p) => ({ ...p, adminTelegramUrl: e.target.value }))
                }
                placeholder="https://t.me/NathebKH"
                className="w-full px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white"
              />
            </div>

            <button
              type="button"
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors"
            >
              {savingSettings ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក QR, Telegram & តម្លៃ VIP'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: MEMBERS MANAGEMENT + VIP EXPIRATION CONTROLS */}
      {activeTab === 'members' && (
        <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">ប្រព័ន្ធគ្រប់គ្រងសមាជិក ({users.length})</h2>
              <p className="text-xs text-slate-400">
                គ្រប់គ្រងសិទ្ធិ VIP, កំណត់ថ្ងៃម៉ោងផុតកំណត់ VIP, ការបញ្ចេញមតិ និង Chat ជាមួយសមាជិក
              </p>
            </div>

            <div className="flex items-center bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="ស្វែងរកតាម ឈ្មោះ, KHM-ID, Email..."
                className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Mobile Responsive Stacked Member Cards */}
          <div className="md:hidden space-y-3">
            {filteredMembers.map((u) => {
              const vipActive = isUserVipActive(u.isVip, u.vipExpiresAt, memberNowMs);
              const vipLabel = formatVipRemainingLabel(u.isVip, u.vipExpiresAt, memberNowMs);
              return (
                <div
                  key={u.uid}
                  className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">
                          {u.displayName}
                        </span>
                        <span className="font-mono text-xs text-amber-400">
                          {u.uniqueUserId}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 truncate">{u.email}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>
                          តួនាទី៖ <span className="text-slate-200">{u.role}</span>
                        </span>
                        {u.role !== 'admin' && u.canUpload && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                            Upload-Only
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {vipActive ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                          <Crown className="w-3.5 h-3.5" />
                          <span>VIP</span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">Free</span>
                      )}
                    </div>
                  </div>

                  {/* VIP Expiry Status Row */}
                  <div className="bg-[#12141C] border border-white/5 rounded-lg px-3 py-2 text-xs space-y-0.5">
                    <p className={vipActive ? 'text-emerald-300 font-medium' : 'text-slate-400'}>
                      {vipLabel}
                    </p>
                    {u.isVip && u.vipExpiresAt && (
                      <p className="text-[11px] text-slate-400">
                        ផុតកំណត់៖ {formatDateTime(u.vipExpiresAt)}
                      </p>
                    )}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openVipExpiryModal(u)}
                      className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold"
                    >
                      <CalendarClock className="w-3.5 h-3.5" />
                      <span>កំណត់ VIP &amp; ពេលផុតកំណត់</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChatUid(u.uid);
                        setActiveTab('support_chats');
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>

                    {u.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleToggleUserUpload(u)}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold ${
                          u.canUpload
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-white/10 text-slate-200 hover:bg-white/15'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{u.canUpload ? 'បិទសិទ្ធិ Upload' : 'បើក Upload វីដេអូ'}</span>
                      </button>
                    )}

                    {u.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleToggleUserBan(u)}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold ${
                          u.isBanned
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {u.isBanned ? 'Unban Comment' : 'Ban Comment'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredMembers.length === 0 && (
              <p className="text-xs text-slate-500 text-center py-6">
                រកមិនឃើញគណនីសមាជិកដែលត្រូវនឹងការស្វែងរកទេ។
              </p>
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="py-3 pr-4">AI ID</th>
                  <th className="py-3 pr-4">ឈ្មោះគណនី</th>
                  <th className="py-3 pr-4">Email</th>
                  <th className="py-3 pr-4">តួនាទី</th>
                  <th className="py-3 pr-4">ស្ថានភាព &amp; ពេលផុតកំណត់ VIP</th>
                  <th className="py-3 text-right">សកម្មភាព</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredMembers.map((u) => {
                  const vipActive = isUserVipActive(u.isVip, u.vipExpiresAt, memberNowMs);
                  const vipLabel = formatVipRemainingLabel(u.isVip, u.vipExpiresAt, memberNowMs);
                  return (
                    <tr key={u.uid} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 font-mono text-amber-400 whitespace-nowrap">
                        {u.uniqueUserId}
                      </td>
                      <td className="py-3 pr-4 font-semibold text-white whitespace-nowrap">
                        {u.displayName}
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{u.email}</td>
                      <td className="py-3 pr-4 text-slate-300">
                        <div className="flex items-center gap-1.5">
                          <span>{u.role}</span>
                          {u.role !== 'admin' && u.canUpload && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold whitespace-nowrap">
                              Upload-Only
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        {vipActive ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                              <Crown className="w-3.5 h-3.5" />
                              <span>{vipLabel}</span>
                            </span>
                            {u.vipExpiresAt && (
                              <p className="text-[11px] text-slate-400">
                                ផុតកំណត់៖ {formatDateTime(u.vipExpiresAt)}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">{vipLabel}</span>
                        )}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openVipExpiryModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-medium"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>កំណត់ VIP / ថ្ងៃផុតកំណត់</span>
                        </button>
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleToggleUserUpload(u)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-medium ${
                              u.canUpload
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                : 'bg-white/10 hover:bg-white/15 text-slate-200'
                            }`}
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>{u.canUpload ? 'បិទ Upload' : 'បើក Upload'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedChatUid(u.uid);
                            setActiveTab('support_chats');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-medium"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Chat</span>
                        </button>
                        {u.role !== 'admin' && (
                          <button
                            type="button"
                            onClick={() => handleToggleUserBan(u)}
                            className={`px-2.5 py-1.5 rounded-lg font-medium ${
                              u.isBanned
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {u.isBanned ? 'Unban Comment' : 'Ban Comment'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: IN-APP USER <-> ADMIN SUPPORT CHATS */}
      {activeTab === 'support_chats' && (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* Left Thread List */}
          <div className="lg:col-span-4 bg-[#12141C] border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                ប្រអប់សារអ្នកទស្សនា ({supportChats.length})
              </h2>
              {unreadSupportCount > 0 && (
                <span className="text-xs font-semibold text-rose-400 tabular-nums">
                  ថ្មី {unreadSupportCount}
                </span>
              )}
            </div>

            {users.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) setSelectedChatUid(e.target.value);
                }}
                className="w-full px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-slate-200"
              >
                <option value="">+ ចាប់ផ្តើមជជែកជាមួយសមាជិកណាម្នាក់...</option>
                {users
                  .filter((u) => u.uid !== currentUser.uid)
                  .map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {u.displayName} ({u.uniqueUserId})
                    </option>
                  ))}
              </select>
            )}

            <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
              {supportChats.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  មិនទាន់មានសារពីអ្នកទស្សនានៅឡើយទេ។
                </p>
              ) : (
                supportChats.map((chat) => {
                  const active = selectedChatUid === chat.uid;
                  return (
                    <button
                      key={chat.uid}
                      type="button"
                      onClick={() => setSelectedChatUid(chat.uid)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        active
                          ? 'bg-rose-600/15 border-rose-500/50'
                          : 'bg-[#1A1D28] border-white/5 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {chat.userName}
                        </span>
                        {chat.unreadForAdmin > 0 ? (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                            {chat.unreadForAdmin}
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-amber-400 shrink-0">
                            {chat.uniqueUserId}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-1">
                        {chat.lastSenderRole === 'admin' ? 'អ្នក៖ ' : ''}
                        {chat.lastMessage || 'ចាប់ផ្តើមជជែក'}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {formatDateTime(chat.updatedAt)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Live Chat Window */}
          <div className="lg:col-span-8 bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden flex flex-col h-[580px]">
            {selectedChatUid && (activeChatThread || activeChatUser) ? (
              <>
                <div className="px-5 py-3.5 border-b border-white/10 bg-[#161924] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white truncate">
                        {activeChatThread?.userName || activeChatUser?.displayName}
                      </h3>
                      <span className="text-xs font-mono text-amber-400">
                        {activeChatThread?.uniqueUserId || activeChatUser?.uniqueUserId}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate">
                      {activeChatThread?.userEmail || activeChatUser?.email}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {activeChatUser && (
                      <button
                        type="button"
                        onClick={() => openVipExpiryModal(activeChatUser)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        <span>កំណត់ VIP</span>
                      </button>
                    )}
                    {activeChatThread && (
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteTarget({
                            kind: 'support_chat',
                            id: activeChatThread.uid,
                            title: `ប្រអប់សារជាមួយ ${activeChatThread.userName}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-medium"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Clear Chat</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0A0B0F]">
                  {supportMessages.length === 0 ? (
                    <p className="text-xs text-slate-500 text-center py-12">
                      មិនទាន់មានសារនៅឡើយទេ។ សូមសរសេរសារស្វាគមន៍ខាងក្រោម!
                    </p>
                  ) : (
                    supportMessages.map((m) => {
                      const isAdminMsg = m.senderRole === 'admin';
                      return (
                        <div
                          key={m.id}
                          className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                              isAdminMsg
                                ? 'bg-rose-600 text-white rounded-br-sm'
                                : 'bg-[#1A1D28] border border-white/10 text-slate-100 rounded-bl-sm'
                            }`}
                          >
                            <p>{m.text}</p>
                          </div>
                          <span className="text-[10px] text-slate-500 mt-1 px-1">
                            {m.senderName} · {formatDateTime(m.createdAt)}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={supportEndRef} />
                </div>

                <form
                  onSubmit={handleSendAdminSupportReply}
                  className="p-3.5 border-t border-white/10 bg-[#12141C] flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={supportReply}
                    onChange={(e) => setSupportReply(e.target.value)}
                    maxLength={1000}
                    placeholder="សរសេរចម្លើយទៅកាន់អ្នកទស្សនា..."
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="submit"
                    disabled={sendingSupportReply || !supportReply.trim()}
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>ផ្ញើចម្លើយ</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
                <MessageCircle className="w-10 h-10 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">
                  ជ្រើសរើសឈ្មោះអ្នកទស្សនាខាងឆ្វេង ដើម្បីអាន និងឆ្លើយតបសារ
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: UNLIMITED AI APP MANAGER */}
      {activeTab === 'ai_copilot' && (
        <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Bot className="w-5 h-5 text-rose-400" />
              <div>
                <h2 className="text-lg font-bold text-white">AI App Manager (Gemini Unlimited Copilot)</h2>
                <p className="text-xs text-slate-400">
                  ជំនួយការ AI គ្រប់គ្រងខ្លឹមសារ, យុទ្ធសាស្ត្រពាណិជ្ជកម្ម និងសមាជិកលើកម្មវិធីទាំងមូល
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'សូមណែនាំវិធីដាក់ Adsterra និង Google Ads កុំឱ្យខូចគណនី',
              'សរសេរសេចក្តីជូនដំណឹងទាក់ទាញអ្នកទស្សនាឱ្យចូល VIP',
              'រៀបចំផែនការបង្ហោះរឿងភាគប្រចាំសប្តាហ៍',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setChatInput(q)}
                className="px-3 py-1.5 rounded-lg bg-[#1A1D28] border border-white/10 hover:border-rose-400/50 text-xs text-slate-300"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="bg-[#0A0B0F] border border-white/10 rounded-xl p-4 h-80 overflow-y-auto space-y-3">
            {chatHistory.map((m, idx) => (
              <div
                key={idx}
                className={`max-w-[85%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'ml-auto bg-rose-600 text-white'
                    : 'bg-[#1A1D28] text-slate-200 border border-white/5'
                }`}
              >
                {m.text}
              </div>
            ))}
            {chatLoading && (
              <p className="text-xs text-slate-400">AI Manager កំពុងគិត និងរៀបចំចម្លើយ...</p>
            )}
          </div>

          <form onSubmit={handleSendAiChat} className="flex gap-2.5">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="សួរ AI Manager អំពីអ្វីមួយ..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>សួរ AI</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 1B: HERO BANNER & KHMER FONTS */}
      {activeTab === 'hero_fonts' && (
        <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-white">
              កែសម្រួលផ្ទាំង Hero Banner, រូបភាព &amp; ពុម្ពអក្សរខ្មែរ
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              ប្តូរអក្សរ រូបភាព ប្រើ AI បង្កើតខ្លឹមសារស្វ័យប្រវត្តិ និងរើស Font ខ្មែរច្រើនម៉ូត
            </p>
          </div>
          <HeroEditorPanel settings={settings} />
        </div>
      )}

      {/* TAB: SPONSOR OVERLAYS ON VIDEOS & PLAYLISTS */}
      {activeTab === 'sponsors' && (
        <SponsorManagerPanel
          settings={settings}
          playlists={playlists}
          videos={videos}
        />
      )}

      {/* TAB: SHOP MANAGER + AI VIP/NON-VIP AUDIT SCANNER */}
      {activeTab === 'shop_manager' && (
        <div className="space-y-6">
          {/* 1. Master Shop Open/Close Switch + Fee Config */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Store className="w-5 h-5 text-emerald-400" />
                  <span>គ្រប់គ្រងហាងលក់អីវ៉ាន់ (Store Open/Close &amp; $0.50 Seller Fee)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Users ចុចចូលហាងលក់អីវ៉ាន់បាន លុះត្រាតែ Admin ចុចបើកហាងជាមុនសិន។ សមាជិក VIP ដាក់លក់ដោយស្វ័យប្រវត្តិ ឥតគិតថ្លៃ។
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingShopToggle}
                  onClick={() => handleToggleShopOpen(!Boolean(settings.shopEnabled))}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                    settings.shopEnabled
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  {savingShopToggle
                    ? 'កំពុងប្តូរ...'
                    : settings.shopEnabled
                    ? 'ស្ថានភាព៖ ហាងកំពុងបើក (ចុចដើម្បីបិទ)'
                    : 'ស្ថានភាព៖ ហាងកំពុងបិទ (ចុចដើម្បីបើកហាង)'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={savingSettings}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold"
                >
                  {savingSettings ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកំណត់ហាង'}
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">ឈ្មោះហាងលក់អីវ៉ាន់</label>
                <input
                  type="text"
                  value={adConfig.shopTitle || 'ហាងលក់អីវ៉ាន់ Movie Play Drama HD'}
                  onChange={(e) => updateAdDraft((p) => ({ ...p, shopTitle: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  ថ្លៃដាក់លក់ប្រចាំខែ (USD — Default $0.50)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  value={
                    typeof adConfig.shopSellerFeeUsd === 'number' ? adConfig.shopSellerFeeUsd : 0.5
                  }
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, shopSellerFeeUsd: Number(e.target.value) }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  ថ្លៃដាក់លក់ប្រចាំខែ (រៀល ៛)
                </label>
                <input
                  type="number"
                  step="500"
                  min="0"
                  value={
                    typeof adConfig.shopSellerFeeKhr === 'number'
                      ? adConfig.shopSellerFeeKhr
                      : 2000
                  }
                  onChange={(e) =>
                    updateAdDraft((p) => ({ ...p, shopSellerFeeKhr: Number(e.target.value) }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm font-mono text-white"
                />
              </div>
            </div>
          </div>

          {/* 2. System Scan VIP vs No VIP + AI Authorization Error Detector */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-sky-400" />
                  <span>ប្រព័ន្ធស្កេនបែងចែក VIP vs No VIP និងរកកំហុសអនុញ្ញាត (AI Auditor)</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  ស្កេនពិនិត្យសមាជិកទាំងអស់ដោយ Free Unlimited AI ដើម្បីចាប់កំហុសខុសសិទ្ធិ និងកែសម្រួលភ្លាមៗ
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunAiShopAudit}
                  disabled={shopAuditLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                >
                  <Bot className="w-4 h-4" />
                  <span>{shopAuditLoading ? 'AI កំពុងស្កេន...' : 'ស្កេនដោយ Free AI'}</span>
                </button>
                {shopAuditReport.issues.length > 0 && (
                  <button
                    type="button"
                    disabled={fixingIssueId !== null}
                    onClick={handleFixAllAuditIssues}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    <Wrench className="w-4 h-4" />
                    <span>
                      កែសម្រួលកំហុសទាំងអស់ ({shopAuditReport.issues.length})
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#1A1D28] border border-emerald-500/20 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-400">VIP សកម្ម (Auto Allowed)</p>
                <p className="text-2xl font-bold text-emerald-400 tabular-nums">
                  {shopAuditReport.vipAllowedUsers.length}
                </p>
              </div>
              <div className="bg-[#1A1D28] border border-sky-500/20 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-400">អ្នកលក់បង់ $0.50/ខែ</p>
                <p className="text-2xl font-bold text-sky-400 tabular-nums">
                  {shopAuditReport.paidSellerUsers.length}
                </p>
              </div>
              <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 space-y-1">
                <p className="text-xs text-slate-400">No VIP (មិនអនុញ្ញាតលក់)</p>
                <p className="text-2xl font-bold text-slate-200 tabular-nums">
                  {shopAuditReport.noVipUsers.length}
                </p>
              </div>
              <div
                className={`border rounded-xl p-4 space-y-1 ${
                  shopAuditReport.issues.length > 0
                    ? 'bg-rose-500/10 border-rose-500/30'
                    : 'bg-[#1A1D28] border-white/10'
                }`}
              >
                <p className="text-xs text-slate-300">កំហុសដែលរកឃើញ</p>
                <p
                  className={`text-2xl font-bold tabular-nums ${
                    shopAuditReport.issues.length > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {shopAuditReport.issues.length}
                </p>
              </div>
            </div>

            {shopAiReport && (
              <div className="bg-sky-500/10 border border-sky-400/25 rounded-xl p-4 text-xs text-sky-100 space-y-1">
                <p className="font-bold text-sky-300">
                  របាយការណ៍ត្រួតពិនិត្យពី Free Unlimited AI ({shopAiReport.engine})៖
                </p>
                <p className="leading-relaxed whitespace-pre-line">{shopAiReport.reportKhmer}</p>
              </div>
            )}

            {/* Detected Authorization Errors */}
            {shopAuditReport.issues.length > 0 ? (
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>បញ្ជីកំហុសការអនុញ្ញាតខុសដែលរកឃើញ ({shopAuditReport.issues.length})</span>
                </h3>
                {shopAuditReport.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="bg-rose-500/10 border border-rose-500/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-rose-200">{issue.titleKhmer}</p>
                      <p className="text-slate-300">{issue.detailKhmer}</p>
                    </div>
                    <button
                      type="button"
                      disabled={fixingIssueId !== null}
                      onClick={() => handleFixAuditIssue(issue)}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold shrink-0 inline-flex items-center gap-1.5"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>{fixingIssueId === issue.id ? 'កំពុងកែ...' : 'កែសម្រួលភ្លាម'}</span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 flex items-center gap-2.5 text-xs text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  ប្រព័ន្ធបានស្កេនរួចរាល់៖ មិនមានកំហុសការអនុញ្ញាត VIP ឬ Non-VIP ទេ។
                </span>
              </div>
            )}

            {/* Detailed Member Classification Table (VIP vs Paid vs No VIP) */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  បែងចែកសិទ្ធិដាក់លក់តាមគណនី ({users.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all' as const, label: `ទាំងអស់ (${users.length})` },
                    {
                      id: 'vip' as const,
                      label: `VIP Auto (${shopAuditReport.vipAllowedUsers.length})`,
                    },
                    {
                      id: 'paid' as const,
                      label: `បង់ $0.50 (${shopAuditReport.paidSellerUsers.length})`,
                    },
                    {
                      id: 'novip' as const,
                      label: `No VIP (${shopAuditReport.noVipUsers.length})`,
                    },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setShopMemberFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                        shopMemberFilter === f.id
                          ? 'bg-rose-600 text-white'
                          : 'bg-[#1A1D28] text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {(shopMemberFilter === 'vip'
                  ? shopAuditReport.vipAllowedUsers
                  : shopMemberFilter === 'paid'
                  ? shopAuditReport.paidSellerUsers
                  : shopMemberFilter === 'novip'
                  ? shopAuditReport.noVipUsers
                  : [
                      ...shopAuditReport.vipAllowedUsers,
                      ...shopAuditReport.paidSellerUsers,
                      ...shopAuditReport.noVipUsers,
                    ]
                ).map(({ user: u, eligibility, activeListings }) => (
                  <div
                    key={u.uid}
                    className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">{u.displayName}</span>
                        <span className="font-mono text-amber-400">{u.uniqueUserId}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                            eligibility.allowed
                              ? eligibility.tier === 'vip'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-sky-500/20 text-sky-300'
                              : 'bg-slate-700/60 text-slate-300'
                          }`}
                        >
                          {eligibility.allowed
                            ? eligibility.tier === 'vip'
                              ? 'VIP — អនុញ្ញាតស្វ័យប្រវត្តិ'
                              : eligibility.tier === 'admin'
                              ? 'Admin'
                              : 'បង់ $0.50 — អនុញ្ញាត'
                            : 'No VIP — មិនអនុញ្ញាត'}
                        </span>
                      </div>
                      <p className="text-slate-400">
                        ទំនិញកំពុងលក់៖ <strong className="text-white">{activeListings}</strong> ·{' '}
                        {eligibility.summaryKhmer}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openVipExpiryModal(u)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-medium"
                      >
                        កែ VIP
                      </button>
                      {u.role !== 'admin' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleGrantSellerMonth(u, !eligibility.paidSellerActive)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 font-medium"
                          >
                            {eligibility.paidSellerActive ? 'ដកសិទ្ធិ $0.50' : 'បើកលក់ $0.50 (30ថ្ងៃ)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSellerBlock(u)}
                            className={`px-2.5 py-1.5 rounded-lg font-medium ${
                              u.shopSellerBlocked
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-rose-500/15 text-rose-300'
                            }`}
                          >
                            {u.shopSellerBlocked ? 'បើកលក់ឡើងវិញ' : 'ផ្អាកសិទ្ធិលក់'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Shop Products Moderation */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-white">
              ទំនិញក្នុងហាងទាំងអស់ ({shopProducts.length}) · ការបញ្ជាទិញសរុប ({shopOrders.length})
            </h3>
            {shopProducts.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                មិនទាន់មានទំនិញដាក់លក់ក្នុងហាងនៅឡើយទេ។
              </p>
            ) : (
              <div className="grid md:grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                {shopProducts.map((p) => (
                  <div
                    key={p.id}
                    className="bg-[#1A1D28] border border-white/10 rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={p.imageUrl || SHOP_PRODUCT_DEFAULT_IMAGE}
                        alt={p.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{p.title}</p>
                        <p className="text-slate-400 truncate">
                          ${p.priceUsd.toFixed(2)} · អ្នកលក់ {p.sellerName} ({p.sellerUniqueId}) ·{' '}
                          <span
                            className={
                              p.status === 'active' ? 'text-emerald-400' : 'text-amber-400'
                            }
                          >
                            {p.status}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleAdminToggleProductVisibility(p)}
                        className="p-2 rounded-lg bg-white/5 hover:bg-white/15 text-slate-300"
                        title={p.status === 'active' ? 'លាក់ទំនិញ' : 'បង្ហាញឡើងវិញ'}
                      >
                        {p.status === 'active' ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdminDeleteProduct(p)}
                        className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/25 text-rose-300"
                        title="លុបទំនិញ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Playlist Modal */}
      {showPlaylistModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShowPlaylistModal(false)}
        >
          <form
            onSubmit={handleCreatePlaylist}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">បង្កើត Playlist / ស៊េរីរឿងថ្មី</h3>
              <button
                type="button"
                onClick={() => setShowPlaylistModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              type="text"
              required
              maxLength={160}
              value={plTitle}
              onChange={(e) => setPlTitle(e.target.value)}
              placeholder="ឈ្មោះ Playlist / ចំណងជើងរឿងភាគ..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
            />

            <textarea
              rows={3}
              maxLength={2000}
              value={plDesc}
              onChange={(e) => setPlDesc(e.target.value)}
              placeholder="ការពិពណ៌នាស៊េរីរឿង..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
            />

            <div className="grid grid-cols-2 gap-3">
              <select
                value={normalizeVideoCategory(plCategory)}
                onChange={(e) => setPlCategory(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white"
              >
                {VIDEO_CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <label className="px-3 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-slate-200 flex items-center justify-center cursor-pointer">
                <span>{plCover ? 'បានរើស Cover (ចុចប្តូរ/Crop)' : 'Upload Poster 3:4'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) {
                      const raw = await readImageFileAsDataUrl(f);
                      setCropModal({
                        src: raw,
                        target: 'playlist_cover',
                        preset: '3:4',
                      });
                    }
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <label className="flex items-center justify-between text-xs text-slate-300 bg-[#1A1D28] rounded-xl p-3 cursor-pointer">
              <span>បង្កើត Folder ក្នុង Google Drive ស្វ័យប្រវត្តិ</span>
              <input
                type="checkbox"
                checked={plCreateDriveFolder}
                onChange={(e) => setPlCreateDriveFolder(e.target.checked)}
                className="w-4 h-4 accent-rose-500"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-300 bg-[#1A1D28] rounded-xl p-3 cursor-pointer">
              <span>ស៊េរីរឿង VIP</span>
              <input
                type="checkbox"
                checked={plVip}
                onChange={(e) => setPlVip(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
            </label>

            <button
              type="submit"
              disabled={savingPlaylist}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
            >
              {savingPlaylist ? 'កំពុងបង្កើត...' : 'បង្កើត Playlist'}
            </button>
          </form>
        </div>
      )}

      {/* Payment Receipt Lightbox Modal */}
      {lightboxReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxReceipt(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">{lightboxReceipt.userName}</h3>
                <p className="text-xs font-mono text-amber-400">
                  {lightboxReceipt.userUniqueId} · {lightboxReceipt.bankMethod} · $
                  {lightboxReceipt.amountUsd.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxReceipt(null)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <img
              src={lightboxReceipt.receiptImageUrl}
              alt="Payment receipt"
              referrerPolicy="no-referrer"
              className="w-full max-h-[55vh] object-contain rounded-xl bg-black"
            />

            {lightboxReceipt.status === 'pending' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  placeholder="ចំណាំប្រសិនបើបដិសេធ (Optional reject reason)..."
                  className="w-full px-3.5 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={reviewingId === lightboxReceipt.id}
                    onClick={() => handlePaymentDecision(lightboxReceipt, 'rejected')}
                    className="py-2.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>បដិសេធ (Reject)</span>
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === lightboxReceipt.id}
                    onClick={() => handlePaymentDecision(lightboxReceipt, 'approved')}
                    className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>អនុម័ត VIP (Approve)</span>
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const target = lightboxReceipt;
                  setLightboxReceipt(null);
                  setDeleteTarget({
                    kind: 'payment',
                    id: target.id,
                    title: `វិក្កយប័ត្ររបស់ ${target.userName} (${target.userUniqueId})`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear វិក្កយប័ត្រនេះ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIP Expiration Manager Modal */}
      {vipEditorUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setVipEditorUser(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141C] border border-amber-400/25 rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  កំណត់ពេលវេលាផុតកំណត់ VIP
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {vipEditorUser.displayName} ·{' '}
                  <span className="font-mono text-amber-400">{vipEditorUser.uniqueUserId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVipEditorUser(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 text-xs space-y-1">
              <p className="text-slate-400">
                ស្ថានភាពបច្ចុប្បន្ន៖{' '}
                <strong className="text-white tabular-nums">
                  {formatVipRemainingLabel(vipEditorUser.isVip, vipEditorUser.vipExpiresAt, memberNowMs)}
                </strong>
              </p>
              {vipEditorUser.vipExpiresAt && (
                <p className="text-slate-400">
                  ផុតកំណត់នៅ៖ {formatDateTime(vipEditorUser.vipExpiresAt)}
                </p>
              )}
            </div>

            {vipEditorUser.isVip && (
              <VipCountdownClock
                variant="card"
                isVip={vipEditorUser.isVip}
                vipExpiresAt={vipEditorUser.vipExpiresAt}
                nowMs={memberNowMs}
              />
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">
                បន្ថែមរយៈពេលរហ័ស (Extend Quick Presets)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: '+7 ថ្ងៃ', days: 7 },
                  { label: '+30 ថ្ងៃ', days: 30 },
                  { label: '+90 ថ្ងៃ', days: 90 },
                  { label: '+365 ថ្ងៃ', days: 365 },
                ].map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    disabled={savingVipMember}
                    onClick={() => handleSetVipDurationDays(vipEditorUser, preset.days, true)}
                    className="py-2 px-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/25 text-amber-300 text-xs font-bold transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveCustomVipExpiry} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  ឬកំណត់ថ្ងៃ និងម៉ោងផុតកំណត់ជាក់លាក់ (Custom Date &amp; Time)
                </label>
                <input
                  type="datetime-local"
                  value={vipExpiryInput}
                  onChange={(e) => setVipExpiryInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-amber-400"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  ទុកទទេ ដើម្បីផ្តល់ VIP គ្មានថ្ងៃកំណត់ (Lifetime)
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {vipEditorUser.isVip && (
                  <button
                    type="button"
                    disabled={savingVipMember}
                    onClick={() => handleRevokeUserVip(vipEditorUser)}
                    className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold"
                  >
                    ដកសិទ្ធិ VIP (Revoke)
                  </button>
                )}
                <button
                  type="submit"
                  disabled={savingVipMember}
                  className="ml-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                >
                  {savingVipMember ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកពេលផុតកំណត់ VIP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog for Delete (Firestore & Google Drive) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141C] border border-rose-500/30 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">បញ្ជាក់ការលុបទិន្នន័យ</h3>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              តើអ្នកប្រាកដថាចង់លុប <strong>"{deleteTarget.title}"</strong> មែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។
            </p>
            {deleteTarget.kind === 'video' && deleteTarget.driveFileId && (
              <label className="flex items-center gap-2.5 text-xs text-slate-300 bg-[#1A1D28] p-3 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteAlsoDrive}
                  onChange={(e) => setDeleteAlsoDrive(e.target.checked)}
                  className="w-4 h-4 accent-rose-500"
                />
                <span>លុបឯកសារវីដេអូចេញពី Google Drive ផងដែរ</span>
              </label>
            )}
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-medium text-white"
              >
                បោះបង់ (Cancel)
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
              >
                {deleting ? 'កំពុងលុប...' : 'បញ្ជាក់ការលុប (Confirm Delete)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation dialog before changing Google Drive file sharing permission */}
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

      {/* Edit Uploaded Video Modal */}
      {editingVideo && editDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!savingEdit) {
              setEditingVideo(null);
              setEditDraft(null);
            }
          }}
        >
          <form
            onSubmit={handleSaveEditedVideo}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl bg-[#12141C] border border-white/15 rounded-2xl p-5 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                  <Pencil className="w-4 h-4 text-amber-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-white truncate">
                    កែសម្រួលវីដេអូ (Edit Video)
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">{editingVideo.title}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingVideo(null);
                  setEditDraft(null);
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                aria-label="Close edit modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Type Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-400">ប្រភេទមាតិកា:</span>
              <button
                type="button"
                onClick={() =>
                  setEditDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          contentType: 'drama',
                          category:
                            prev.category === 'Shorts'
                              ? 'រឿងភាគ'
                              : normalizeVideoCategory(prev.category),
                        }
                      : null
                  )
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  editDraft.contentType === 'drama'
                    ? 'bg-rose-600 text-white'
                    : 'bg-[#1A1D28] text-slate-300 border border-white/10 hover:text-white'
                }`}
              >
                រឿង / វីដេអូធម្មតា
              </button>
              <button
                type="button"
                onClick={() =>
                  setEditDraft((prev) =>
                    prev ? { ...prev, contentType: 'short', category: 'Shorts' } : null
                  )
                }
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  editDraft.contentType === 'short'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#1A1D28] text-slate-300 border border-white/10 hover:text-white'
                }`}
              >
                Shorts (វីដេអូខ្លីដាច់ដោយឡែក)
              </button>
            </div>

            {/* Title */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ចំណងជើងវីដេអូ (Title) *
              </label>
              <input
                type="text"
                value={editDraft.title}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, title: e.target.value } : null))
                }
                maxLength={180}
                required
                placeholder="បញ្ចូលចំណងជើងវីដេអូ..."
                className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-sm text-white focus:outline-none focus:border-amber-500/60"
              />
            </div>

            {/* Video URL */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Link វីដេអូ (YouTube, TikTok, Google Drive, TeraBox, X, Telegram, Dailymotion, MP4)
              </label>
              <input
                type="text"
                value={editDraft.driveUrl}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, driveUrl: e.target.value } : null))
                }
                maxLength={1000}
                required
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-amber-500/60"
              />
            </div>

            {/* Playlist / Episode / Category / Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {editDraft.contentType !== 'short' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      ស៊េរីរឿង (Playlist)
                    </label>
                    <select
                      value={editDraft.playlistId}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, playlistId: e.target.value } : null
                        )
                      }
                      className="w-full px-3 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
                    >
                      <option value="">-- គ្មាន Playlist --</option>
                      {playlists.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          {pl.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      ប្រភេទរឿង (Category)
                    </label>
                    <select
                      value={editDraft.category}
                      onChange={(e) =>
                        setEditDraft((prev) => (prev ? { ...prev, category: e.target.value } : null))
                      }
                      className="w-full px-3 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
                    >
                      {VIDEO_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      ភាគទី (Episode #)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editDraft.episodeNumber}
                      onChange={(e) =>
                        setEditDraft((prev) =>
                          prev ? { ...prev, episodeNumber: Number(e.target.value) || 0 } : null
                        )
                      }
                      className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  រយៈពេល (Duration)
                </label>
                <input
                  type="text"
                  value={editDraft.durationLabel}
                  onChange={(e) =>
                    setEditDraft((prev) =>
                      prev ? { ...prev, durationLabel: e.target.value } : null
                    )
                  }
                  maxLength={32}
                  placeholder="12:30"
                  className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
                />
              </div>
            </div>

            {/* Thumbnail Preview + Upload + Crop */}
            <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  រូបភាព Thumbnail (ផ្ទុកឡើងថ្មី ឬកាត់ Crop)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/30 text-rose-200 text-xs font-semibold cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    ផ្ទុករូបថ្មី &amp; Crop
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleEditThumbnailUpload}
                      className="hidden"
                    />
                  </label>
                  {editDraft.thumbnailUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setCropModal({
                            src: editDraft.thumbnailUrl,
                            target: 'edit_thumbnail',
                            preset: editDraft.contentType === 'short' ? '9:16' : '16:9',
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-200 text-xs font-semibold"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        Crop រូបបច្ចុប្បន្ន
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft((prev) => (prev ? { ...prev, thumbnailUrl: '' } : null))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300"
                      >
                        សម្អាត
                      </button>
                    </>
                  )}
                </div>
              </div>

              {editDraft.thumbnailUrl && (
                <div className="w-full max-w-xs aspect-video rounded-lg overflow-hidden border border-white/10 bg-black">
                  <img
                    src={editDraft.thumbnailUrl}
                    alt={editDraft.title || 'Thumbnail preview'}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <input
                type="text"
                value={editDraft.thumbnailUrl}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, thumbnailUrl: e.target.value } : null))
                }
                placeholder="ឬបញ្ចូល URL រូបភាព Thumbnail..."
                className="w-full px-3 py-2 bg-[#12141C] border border-white/10 rounded-lg text-xs text-white focus:outline-none"
              />
            </div>

            {/* Tags */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Tags (បំបែកដោយក្បៀស , )
              </label>
              <input
                type="text"
                value={editDraft.tagsText}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, tagsText: e.target.value } : null))
                }
                placeholder="khmer drama, action, ep 1"
                className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ពណ៌នាសាច់រឿង (Description)
              </label>
              <textarea
                rows={3}
                value={editDraft.description}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, description: e.target.value } : null))
                }
                maxLength={4000}
                placeholder="ព័ត៌មានសាច់រឿងសង្ខេប..."
                className="w-full px-3.5 py-2.5 bg-[#1A1D28] border border-white/10 rounded-xl text-xs text-white focus:outline-none"
              />
            </div>

            {/* VIP Toggle */}
            <label className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/10 rounded-xl p-3 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-white">សម្រាប់សមាជិក VIP តែប៉ុណ្ណោះ</p>
                <p className="text-[11px] text-slate-400">
                  បើកមុខងារនេះ ប្រសិនបើវីដេអូតម្រូវឱ្យអ្នកមើលមាន VIP ទើបមើលបាន
                </p>
              </div>
              <input
                type="checkbox"
                checked={editDraft.isVip}
                onChange={(e) =>
                  setEditDraft((prev) => (prev ? { ...prev, isVip: e.target.checked } : null))
                }
                className="w-4 h-4 accent-amber-500"
              />
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => {
                  setEditingVideo(null);
                  setEditDraft(null);
                }}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white"
              >
                បោះបង់ (Cancel)
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-bold text-slate-950"
              >
                {savingEdit ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកការកែសម្រួល (Save)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Thumbnail / Cover Crop Modal */}
      {cropModal && (
        <ThumbnailCropModal
          imageSrc={cropModal.src}
          initialPresetId={cropModal.preset}
          title={
            cropModal.target === 'playlist_cover'
              ? 'កាត់ទំហំ Cover ស៊េរីរឿង (Crop)'
              : 'កាត់ទំហំ Thumbnail (Crop)'
          }
          onCancel={() => setCropModal(null)}
          onApply={(croppedDataUrl) => {
            if (cropModal.target === 'playlist_cover') {
              setPlCover(croppedDataUrl);
            } else if (cropModal.target === 'edit_thumbnail') {
              setEditDraft((prev) => (prev ? { ...prev, thumbnailUrl: croppedDataUrl } : null));
            } else {
              setDraft((prev) => ({ ...prev, thumbnailUrl: croppedDataUrl }));
            }
            setCropModal(null);
          }}
        />
      )}
    </div>
  );
}
