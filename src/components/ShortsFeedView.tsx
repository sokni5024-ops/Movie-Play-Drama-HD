import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Crown,
  ExternalLink,
  Eye,
  Heart,
  Lock,
  MessageSquare,
  Play,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isDirectVideoUrl, resolveVideoSource } from '../lib/drive';
import { toggleVideoReactionField } from '../lib/reactions';
import { formatDateTime, formatUsd, formatViews, generateId } from '../lib/utils';
import type {
  AppSettings,
  PaymentRequest,
  UserProfile,
  VideoComment,
  VideoItem,
  VideoReaction,
} from '../types/app';
import { AutoPlayVideoPlayer } from './AutoPlayVideoPlayer';
import { PaidEpisodeUnlockPanel } from './PaidEpisodeUnlockPanel';
import { VideoSponsorOverlay } from './VideoSponsorOverlay';

interface ShortsFeedViewProps {
  shorts: VideoItem[];
  initialShortId?: string | null;
  userProfile: UserProfile;
  isUserVip: boolean;
  isAdmin: boolean;
  canUploadOnly: boolean;
  settings: AppSettings;
  unlockedVideoIds: Set<string>;
  exchangeRate: number;
  userPayments: PaymentRequest[];
  onOpenVipModal: () => void;
  onOpenTopUp: () => void;
  onShareVideo: (video: VideoItem) => void;
  onGoUpload: () => void;
}

export function ShortsFeedView({
  shorts,
  initialShortId,
  userProfile,
  isUserVip,
  isAdmin,
  canUploadOnly,
  settings,
  unlockedVideoIds,
  exchangeRate,
  userPayments,
  onOpenVipModal,
  onOpenTopUp,
  onShareVideo,
  onGoUpload,
}: ShortsFeedViewProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showCommentsDrawer, setShowCommentsDrawer] = useState(false);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [reaction, setReaction] = useState<VideoReaction | null>(null);
  const [reactingField, setReactingField] = useState<'liked' | 'voted' | null>(null);

  useEffect(() => {
    if (!initialShortId || shorts.length === 0) return;
    const idx = shorts.findIndex((s) => s.id === initialShortId);
    if (idx >= 0) {
      setActiveIndex(idx);
    }
  }, [initialShortId, shorts]);

  useEffect(() => {
    if (shorts.length > 0 && activeIndex >= shorts.length) {
      setActiveIndex(0);
    }
  }, [shorts.length, activeIndex]);

  const activeShort = shorts[activeIndex] || null;
  const activeShortUnlocked = activeShort ? unlockedVideoIds.has(activeShort.id) : false;
  const paidLocked = Boolean(
    activeShort?.isPaidEpisode &&
      (activeShort.paidPriceUsd || 0) > 0 &&
      !activeShortUnlocked &&
      !isAdmin
  );
  const vipLocked = Boolean(activeShort?.isVip && !isUserVip && !isAdmin && !activeShortUnlocked);
  const isLocked = paidLocked || vipLocked;

  // Increment view count once per session for active short
  useEffect(() => {
    if (!activeShort || isLocked) return;
    const viewedKey = `viewed_${activeShort.id}`;
    if (sessionStorage.getItem(viewedKey)) return;
    sessionStorage.setItem(viewedKey, '1');

    updateDoc(doc(db, 'videos', activeShort.id), {
      views: increment(1),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.warn('Short view count update skipped:', err);
    });
  }, [activeShort?.id, isLocked]);

  // Subscribe to current user's Like & Vote state on active short
  useEffect(() => {
    if (!activeShort) {
      setReaction(null);
      return;
    }
    const path = `videos/${activeShort.id}/reactions/${userProfile.uid}`;
    const unsub = onSnapshot(
      doc(db, 'videos', activeShort.id, 'reactions', userProfile.uid),
      (snap) => {
        setReaction(snap.exists() ? (snap.data() as VideoReaction) : null);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [activeShort?.id, userProfile.uid]);

  // Subscribe to comments on active short
  useEffect(() => {
    if (!activeShort) {
      setComments([]);
      return;
    }
    const path = `videos/${activeShort.id}/comments`;
    const q = query(
      collection(db, 'videos', activeShort.id, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as VideoComment));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [activeShort?.id]);

  const resolvedSource = useMemo(() => {
    if (!activeShort) return null;
    return resolveVideoSource(activeShort.driveUrl, activeShort.driveFileId);
  }, [activeShort]);

  const useDirectPlayer = Boolean(
    activeShort &&
      resolvedSource &&
      (activeShort.playbackMode === 'direct_mp4' ||
        resolvedSource.provider === 'direct_mp4' ||
        (!activeShort.driveFileId && isDirectVideoUrl(activeShort.driveUrl)))
  );

  const handleToggleReaction = async (field: 'liked' | 'voted') => {
    if (!activeShort || reactingField || userProfile.isBanned) return;
    setReactingField(field);
    try {
      await toggleVideoReactionField(activeShort, userProfile, reaction, field);
    } catch {
      // handled in helper
    } finally {
      setReactingField(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShort || userProfile.isBanned) return;
    const text = commentText.trim();
    if (!text) return;

    setPostingComment(true);
    const commentId = generateId('cmt');
    try {
      await setDoc(doc(db, 'videos', activeShort.id, 'comments', commentId), {
        id: commentId,
        videoId: activeShort.id,
        authorUid: userProfile.uid,
        authorUniqueId: userProfile.uniqueUserId,
        authorName: userProfile.displayName,
        authorIsVip: isUserVip,
        text: text.slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setCommentText('');
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `videos/${activeShort.id}/comments/${commentId}`
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeShort) return;
    try {
      await deleteDoc(doc(db, 'videos', activeShort.id, 'comments', commentId));
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `videos/${activeShort.id}/comments/${commentId}`
      );
    }
  };

  if (shorts.length === 0 || !activeShort || !resolvedSource) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-12">
        <div className="bg-[#12141C] border border-white/10 rounded-3xl p-10 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
            <Clapperboard className="w-8 h-8 text-rose-400" />
          </div>
          <h1 className="text-xl font-bold text-white">មិនទាន់មានវីដេអូ Shorts នៅឡើយទេ</h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
            កន្លែង Shorts នេះត្រូវបានរៀបចំដាច់ដោយឡែកពី «រឿងទាំងអស់» ដើម្បីកុំឱ្យច្របូកច្របល់ជាមួយរឿងភាគ និងភាពយន្ត។
          </p>
          {(isAdmin || canUploadOnly) && (
            <button
              type="button"
              onClick={onGoUpload}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>ទៅបង្ហោះ Shorts ដំបូង (រួមទាំង Link TikTok)</span>
            </button>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-3 sm:px-6 py-4 space-y-4">
      {/* Header strip showing Shorts separation clearly */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#12141C] border border-white/10 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Clapperboard className="w-4 h-4 text-rose-400" />
          <span className="text-sm font-bold text-white">Shorts វីដេអូខ្លីចម្រុះ</span>
          <span className="text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-semibold">
            {activeIndex + 1} / {shorts.length}
          </span>
        </div>

        {(isAdmin || canUploadOnly) && (
          <button
            type="button"
            onClick={onGoUpload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>+ បង្ហោះ Shorts</span>
          </button>
        )}
      </div>

      {/* Main Vertical Shorts Theater + Optional Playlist Queue */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col items-center">
          {/* 9:16 Vertical Stage Container */}
          <div className="relative w-full max-w-[420px] aspect-[9/16] max-h-[78vh] rounded-3xl overflow-hidden bg-black border border-white/15 shadow-2xl">
            {paidLocked ? (
              <PaidEpisodeUnlockPanel
                video={activeShort}
                userProfile={userProfile}
                settings={settings}
                exchangeRate={exchangeRate}
                userPayments={userPayments}
                onOpenTopUp={onOpenTopUp}
                variant="shorts"
              />
            ) : vipLocked ? (
              <div className="relative w-full h-full flex items-center justify-center p-6">
                {activeShort.thumbnailUrl && (
                  <img
                    src={activeShort.thumbnailUrl}
                    alt={activeShort.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover blur-md opacity-35"
                  />
                )}
                <div className="relative z-10 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
                    <Lock className="w-7 h-7 text-amber-400" />
                  </div>
                  <h2 className="text-lg font-bold text-white">Short VIP Exclusive</h2>
                  <p className="text-xs text-slate-300">
                    សូមចូលរួមសមាជិក VIP ដើម្បីទស្សនាវីដេអូ Short VIP ទាំងអស់។
                  </p>
                  <button
                    type="button"
                    onClick={onOpenVipModal}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    <Crown className="w-4 h-4" />
                    <span>Subscribe VIP (${settings.vipPriceUsd.toFixed(2)})</span>
                  </button>
                </div>
              </div>
            ) : (
              <AutoPlayVideoPlayer
                video={activeShort}
                resolvedSource={resolvedSource}
                useDirectPlayer={useDirectPlayer}
                loop
                showResizeToolbar={false}
                defaultAspect="9:16"
                unmuteButtonPositionClass="top-12 left-3"
              />
            )}

            {/* Optional Sponsor Overlays on Shorts */}
            <VideoSponsorOverlay
              videoId={activeShort.id}
              playlistId={activeShort.playlistId || ''}
              sponsors={settings.sponsors || []}
              isUserVip={isUserVip}
              isAdmin={isAdmin}
              isActivePlayback={!isLocked}
            />

            {/* Top Left Shorts Badge + Watch fallback + Top Right Prev/Next Quick Switch */}
            <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between pointer-events-none">
              <div className="flex items-center gap-1.5 pointer-events-auto">
                <span className="px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur border border-white/10 text-[10px] font-semibold text-white">
                  Shorts
                </span>
                {activeShort.driveUrl && (
                  <a
                    href={activeShort.driveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="ប្រសិន video មិនដើរសូមចុចត្រង់កន្លែងនេះ Watch"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/70 hover:bg-black/90 backdrop-blur border border-white/15 text-[10px] font-semibold text-rose-300"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Watch</span>
                  </a>
                )}
              </div>

              <div className="flex items-center gap-1.5 pointer-events-auto">
                <button
                  type="button"
                  disabled={activeIndex === 0}
                  onClick={() => {
                    setShowCommentsDrawer(false);
                    setActiveIndex((i) => Math.max(0, i - 1));
                  }}
                  aria-label="Previous Short"
                  className="w-9 h-9 rounded-full bg-black/75 hover:bg-black/95 disabled:opacity-35 border border-white/15 flex items-center justify-center text-white"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={activeIndex >= shorts.length - 1}
                  onClick={() => {
                    setShowCommentsDrawer(false);
                    setActiveIndex((i) => Math.min(shorts.length - 1, i + 1));
                  }}
                  aria-label="Next Short"
                  className="w-9 h-9 rounded-full bg-black/75 hover:bg-black/95 disabled:opacity-35 border border-white/15 flex items-center justify-center text-white"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right-Side TikTok-Style Action Rail: Like, Vote, Comment, Share, Views */}
            <div className="absolute right-2.5 bottom-20 z-20 flex flex-col items-center gap-3">
              {/* Like */}
              <button
                type="button"
                disabled={Boolean(reactingField) || userProfile.isBanned}
                onClick={() => handleToggleReaction('liked')}
                className="flex flex-col items-center gap-0.5 group"
              >
                <span
                  className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
                    reaction?.liked
                      ? 'bg-rose-600 border-rose-400 text-white'
                      : 'bg-black/65 border-white/15 text-white hover:bg-black/85'
                  }`}
                >
                  <Heart className={`w-5 h-5 ${reaction?.liked ? 'fill-current' : ''}`} />
                </span>
                <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                  {formatViews(activeShort.likesCount || 0)}
                </span>
                <span className="text-[9px] text-slate-200 drop-shadow">Like</span>
              </button>

              {/* Vote */}
              <button
                type="button"
                disabled={Boolean(reactingField) || userProfile.isBanned}
                onClick={() => handleToggleReaction('voted')}
                className="flex flex-col items-center gap-0.5 group"
              >
                <span
                  className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border transition-colors ${
                    reaction?.voted
                      ? 'bg-amber-500 border-amber-300 text-slate-950'
                      : 'bg-black/65 border-white/15 text-white hover:bg-black/85'
                  }`}
                >
                  <ThumbsUp className={`w-5 h-5 ${reaction?.voted ? 'fill-current' : ''}`} />
                </span>
                <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                  {formatViews(activeShort.votesCount || 0)}
                </span>
                <span className="text-[9px] text-slate-200 drop-shadow">Vote</span>
              </button>

              {/* Comments */}
              <button
                type="button"
                onClick={() => setShowCommentsDrawer((v) => !v)}
                className="flex flex-col items-center gap-0.5"
              >
                <span className="w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/15 flex items-center justify-center text-white">
                  <MessageSquare className="w-5 h-5" />
                </span>
                <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                  {comments.length}
                </span>
                <span className="text-[9px] text-slate-200 drop-shadow">ខមិន</span>
              </button>

              {/* Share */}
              <button
                type="button"
                onClick={() => onShareVideo(activeShort)}
                className="flex flex-col items-center gap-0.5"
              >
                <span className="w-11 h-11 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/15 flex items-center justify-center text-white">
                  <Share2 className="w-5 h-5" />
                </span>
                <span className="text-[9px] text-slate-200 drop-shadow">ចែករំលែក</span>
              </button>

              {/* Views */}
              <div className="flex flex-col items-center gap-0.5">
                <span className="w-10 h-10 rounded-full bg-black/55 backdrop-blur-md border border-white/10 flex items-center justify-center text-slate-200">
                  <Eye className="w-4 h-4" />
                </span>
                <span className="text-[11px] font-bold text-white drop-shadow tabular-nums">
                  {formatViews(activeShort.views)}
                </span>
              </div>
            </div>

            {/* Bottom Caption Overlay */}
            <div className="absolute bottom-0 left-0 right-16 z-10 p-4 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none">
              <h2 className="text-sm font-bold text-white line-clamp-2 drop-shadow">
                {activeShort.title}
              </h2>
              {activeShort.description && (
                <p className="text-[11px] text-slate-200 line-clamp-2 mt-1">
                  {activeShort.description}
                </p>
              )}
              <div className="flex items-center gap-2 mt-1.5 text-[10px] text-slate-300 pointer-events-auto">
                <span>{formatViews(activeShort.views)} ដងទស្សនា</span>
                <span>·</span>
                <span>{formatDateTime(activeShort.createdAt)}</span>
                <a
                  href={activeShort.driveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-sky-300 hover:underline"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>បើកផ្ទាល់</span>
                </a>
              </div>
            </div>

            {/* Slide-Up Mobile/Overlay Comments Drawer */}
            {showCommentsDrawer && (
              <div className="absolute inset-0 z-30 bg-[#0E1017]/95 backdrop-blur-md flex flex-col">
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-rose-400" />
                    <span className="text-sm font-bold text-white">
                      មតិយោបល់ ({comments.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCommentsDrawer(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {comments.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      មិនទាន់មានមតិយោបល់ទេ។ ក្លាយជាអ្នកខមិនដំបូង!
                    </p>
                  ) : (
                    comments.map((cmt) => {
                      const canDel = isAdmin || cmt.authorUid === userProfile.uid;
                      return (
                        <div
                          key={cmt.id}
                          className="bg-[#171A24] border border-white/10 rounded-xl p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">
                              {cmt.authorName}
                              {cmt.authorIsVip && (
                                <span className="ml-1.5 text-[10px] text-amber-400 font-semibold">
                                  VIP
                                </span>
                              )}
                            </span>
                            {canDel && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(cmt.id)}
                                className="text-slate-400 hover:text-rose-400 p-1"
                                aria-label="Delete comment"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <p className="text-xs text-slate-200 whitespace-pre-line">
                            {cmt.text}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>

                {!userProfile.isBanned && (
                  <form
                    onSubmit={handlePostComment}
                    className="p-3 border-t border-white/10 flex gap-2 bg-[#12141C]"
                  >
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      maxLength={1000}
                      placeholder="សរសេរមតិរបស់អ្នក..."
                      className="flex-1 px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
                    />
                    <button
                      type="submit"
                      disabled={postingComment || !commentText.trim()}
                      className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ផ្ញើ</span>
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Desktop & Tablet Queue + Direct Action Bar */}
        <div className="lg:col-span-5 space-y-4">
          {/* Quick Interactive Stats Bar */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white line-clamp-2">{activeShort.title}</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(reactingField) || userProfile.isBanned}
                onClick={() => handleToggleReaction('liked')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  reaction?.liked
                    ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                    : 'bg-[#1A1D28] border-white/10 text-slate-200 hover:border-white/25'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${reaction?.liked ? 'fill-current' : ''}`} />
                <span>Like ({formatViews(activeShort.likesCount || 0)})</span>
              </button>

              <button
                type="button"
                disabled={Boolean(reactingField) || userProfile.isBanned}
                onClick={() => handleToggleReaction('voted')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                  reaction?.voted
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-[#1A1D28] border-white/10 text-slate-200 hover:border-white/25'
                }`}
              >
                <ThumbsUp className={`w-3.5 h-3.5 ${reaction?.voted ? 'fill-current' : ''}`} />
                <span>Vote ({formatViews(activeShort.votesCount || 0)})</span>
              </button>

              <button
                type="button"
                onClick={() => setShowCommentsDrawer(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 hover:border-white/25 text-xs font-semibold text-slate-200"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                <span>ខមិន ({comments.length})</span>
              </button>

              <button
                type="button"
                onClick={() => onShareVideo(activeShort)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 hover:border-white/25 text-xs font-semibold text-slate-200"
              >
                <Share2 className="w-3.5 h-3.5 text-rose-400" />
                <span>ចែករំលែក</span>
              </button>
            </div>
          </div>

          {/* All Shorts Playlist Grid */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                បញ្ជីវីដេអូ Shorts ទាំងអស់ ({shorts.length})
              </h3>
              <span className="text-[11px] text-slate-400">ដាច់ដោយឡែកពីរឿង</span>
            </div>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {shorts.map((item, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowCommentsDrawer(false);
                      setActiveIndex(idx);
                    }}
                    className={`w-full flex items-center gap-3 p-2 rounded-xl border text-left transition-colors ${
                      isSelected
                        ? 'bg-rose-600/15 border-rose-500/45'
                        : 'bg-[#1A1D28] border-white/5 hover:border-white/20'
                    }`}
                  >
                    <div className="relative w-14 h-20 rounded-lg overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                      {item.thumbnailUrl ? (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Clapperboard className="w-5 h-5 text-slate-500" />
                      )}
                      {item.isPaidEpisode && (item.paidPriceUsd || 0) > 0 ? (
                        <span
                          className={`absolute top-1 left-1 px-1 rounded text-[8px] font-bold ${
                            unlockedVideoIds.has(item.id)
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {unlockedVideoIds.has(item.id)
                            ? 'Unlocked'
                            : formatUsd(item.paidPriceUsd || 0)}
                        </span>
                      ) : item.isVip ? (
                        <span className="absolute top-1 left-1 px-1 rounded bg-amber-500 text-slate-950 text-[8px] font-bold">
                          VIP
                        </span>
                      ) : null}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs font-semibold text-white line-clamp-2">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatViews(item.views)} មើល · {formatViews(item.likesCount || 0)} Like ·{' '}
                        {formatViews(item.votesCount || 0)} Vote
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
