import { useEffect, useState } from 'react';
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
  ArrowLeft,
  Clock,
  Crown,
  ExternalLink,
  Heart,
  Lock,
  MessageSquare,
  Play,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
  Unlock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { isDirectVideoUrl, resolveVideoSource } from '../lib/drive';
import { toggleVideoReactionField } from '../lib/reactions';
import {
  formatDateTime,
  formatUsd,
  formatViews,
  generateId,
  normalizeVideoCategory,
} from '../lib/utils';
import type {
  AppSettings,
  PaymentRequest,
  Playlist,
  UserProfile,
  VideoComment,
  VideoItem,
  VideoReaction,
} from '../types/app';
import { AdSlotRenderer } from './AdSlotRenderer';
import { AutoPlayVideoPlayer } from './AutoPlayVideoPlayer';
import { PaidEpisodeUnlockPanel } from './PaidEpisodeUnlockPanel';
import { VideoSponsorOverlay } from './VideoSponsorOverlay';

interface WatchViewProps {
  video: VideoItem;
  playlist: Playlist | null;
  playlistEpisodes: VideoItem[];
  relatedVideos: VideoItem[];
  userProfile: UserProfile;
  isUserVip: boolean;
  isAdmin: boolean;
  settings: AppSettings;
  unlockedVideoIds: Set<string>;
  exchangeRate: number;
  userPayments: PaymentRequest[];
  onBack: () => void;
  onSelectVideo: (video: VideoItem) => void;
  onOpenVipModal: () => void;
  onOpenTopUp: () => void;
  onShareVideo: (video: VideoItem) => void;
}

export function WatchView({
  video,
  playlist,
  playlistEpisodes,
  relatedVideos,
  userProfile,
  isUserVip,
  isAdmin,
  settings,
  unlockedVideoIds,
  exchangeRate,
  userPayments,
  onBack,
  onSelectVideo,
  onOpenVipModal,
  onOpenTopUp,
  onShareVideo,
}: WatchViewProps) {
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentText, setCommentText] = useState<string>(
    () => localStorage.getItem(`draft_comment_${video.id}`) || ''
  );
  const [posting, setPosting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPreRoll, setShowPreRoll] = useState<boolean>(false);
  const [reaction, setReaction] = useState<VideoReaction | null>(null);
  const [reactingField, setReactingField] = useState<'liked' | 'voted' | null>(null);
  const [isTheaterMode, setIsTheaterMode] = useState(false);

  const isPaidUnlocked = unlockedVideoIds.has(video.id);
  const paidLocked = Boolean(
    video.isPaidEpisode && (video.paidPriceUsd || 0) > 0 && !isPaidUnlocked && !isAdmin
  );
  const vipLocked = Boolean(video.isVip && !isUserVip && !isAdmin && !isPaidUnlocked);

  const [adWatchUnlocked, setAdWatchUnlocked] = useState<boolean>(
    () => sessionStorage.getItem(`ad_unlocked_${video.id}`) === 'true'
  );
  const [adCountdown, setAdCountdown] = useState<number>(Number(video.adSkipDelaySec) || 10);

  useEffect(() => {
    const unlocked = sessionStorage.getItem(`ad_unlocked_${video.id}`) === 'true';
    setAdWatchUnlocked(unlocked);
    setAdCountdown(Number(video.adSkipDelaySec) || 10);
  }, [video.id, video.adSkipDelaySec]);

  useEffect(() => {
    const adRequiredLockedCheck = Boolean(
      video.isAdRequired && video.adPromoUrl && !adWatchUnlocked && !isUserVip && !isAdmin && !paidLocked && !vipLocked
    );
    if (!adRequiredLockedCheck || adCountdown <= 0) return;
    const t = window.setInterval(() => {
      setAdCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [video.isAdRequired, video.adPromoUrl, adWatchUnlocked, isUserVip, isAdmin, paidLocked, vipLocked, adCountdown]);

  const adRequiredLocked = Boolean(
    video.isAdRequired && video.adPromoUrl && !adWatchUnlocked && !isUserVip && !isAdmin && !paidLocked && !vipLocked
  );
  const isLocked = paidLocked || vipLocked || adRequiredLocked;

  // Auto-save comment draft
  useEffect(() => {
    localStorage.setItem(`draft_comment_${video.id}`, commentText);
  }, [video.id, commentText]);

  // Load saved draft when switching videos & handle pre-roll ad cooldown
  useEffect(() => {
    setCommentText(localStorage.getItem(`draft_comment_${video.id}`) || '');
    const preRoll = settings.adsPlacements.find((p) => p.slot === 'player_pre_roll');
    const preRollActive =
      settings.adsEnabled &&
      Boolean(preRoll?.enabled) &&
      Boolean(settings.adsNetworks[preRoll!.network]?.enabled) &&
      (!isUserVip || settings.adsShowToVip) &&
      !isLocked;

    if (preRollActive && preRoll) {
      const lastShown = Number(sessionStorage.getItem('ad_last_preroll_ms') || 0);
      if (Date.now() - lastShown >= preRoll.cooldownSec * 1000) {
        setShowPreRoll(true);
        sessionStorage.setItem('ad_last_preroll_ms', String(Date.now()));
      } else {
        setShowPreRoll(false);
      }
    } else {
      setShowPreRoll(false);
    }
  }, [video.id, isLocked, isUserVip, settings]);

  // Increment view count once per video session view
  useEffect(() => {
    if (isLocked) return;
    const viewedKey = `viewed_${video.id}`;
    if (sessionStorage.getItem(viewedKey)) return;
    sessionStorage.setItem(viewedKey, '1');

    updateDoc(doc(db, 'videos', video.id), {
      views: increment(1),
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.warn('View count update skipped:', err);
    });
  }, [video.id, isLocked]);

  // Live comments subscription
  useEffect(() => {
    const path = `videos/${video.id}/comments`;
    const q = query(
      collection(db, 'videos', video.id, 'comments'),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as VideoComment));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [video.id]);

  // Live user Like & Vote state subscription
  useEffect(() => {
    const path = `videos/${video.id}/reactions/${userProfile.uid}`;
    const unsub = onSnapshot(
      doc(db, 'videos', video.id, 'reactions', userProfile.uid),
      (snap) => {
        setReaction(snap.exists() ? (snap.data() as VideoReaction) : null);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, path);
      }
    );
    return unsub;
  }, [video.id, userProfile.uid]);

  const handleToggleReaction = async (field: 'liked' | 'voted') => {
    if (reactingField || userProfile.isBanned) return;
    setReactingField(field);
    try {
      await toggleVideoReactionField(video, userProfile, reaction, field);
    } catch {
      // handled in helper
    } finally {
      setReactingField(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text || userProfile.isBanned) return;

    setPosting(true);
    const commentId = generateId('cmt');
    try {
      await setDoc(doc(db, 'videos', video.id, 'comments', commentId), {
        id: commentId,
        videoId: video.id,
        authorUid: userProfile.uid,
        authorUniqueId: userProfile.uniqueUserId,
        authorName: userProfile.displayName,
        authorIsVip: isUserVip,
        text: text.slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      localStorage.removeItem(`draft_comment_${video.id}`);
      setCommentText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `videos/${video.id}/comments/${commentId}`);
    } finally {
      setPosting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteDoc(doc(db, 'videos', video.id, 'comments', commentId));
      setConfirmDeleteId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `videos/${video.id}/comments/${commentId}`);
    }
  };

  const resolvedSource = resolveVideoSource(video.driveUrl, video.driveFileId);
  const useDirectPlayer =
    video.playbackMode === 'direct_mp4' ||
    resolvedSource.provider === 'direct_mp4' ||
    (!video.driveFileId && isDirectVideoUrl(video.driveUrl));

  const currentEpisodeIdx = playlistEpisodes.findIndex((ep) => ep.id === video.id);
  const nextEpisode =
    currentEpisodeIdx >= 0 && currentEpisodeIdx + 1 < playlistEpisodes.length
      ? playlistEpisodes[currentEpisodeIdx + 1]
      : null;

  const handleVideoEnded = () => {
    if (!nextEpisode) return;
    const nextUnlocked = unlockedVideoIds.has(nextEpisode.id);
    const nextPaidBlocked = Boolean(
      nextEpisode.isPaidEpisode && (nextEpisode.paidPriceUsd || 0) > 0 && !nextUnlocked && !isAdmin
    );
    const nextVipBlocked = Boolean(nextEpisode.isVip && !isUserVip && !isAdmin && !nextUnlocked);
    if (!nextPaidBlocked && !nextVipBlocked) {
      onSelectVideo(nextEpisode);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>ត្រឡប់ទៅបញ្ជីវីដេអូ</span>
      </button>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left / Full Theater: Video Player + Metadata + Comments */}
        <div className={`${isTheaterMode ? 'lg:col-span-12' : 'lg:col-span-8'} space-y-4 sm:space-y-5`}>
          {/* Full-bleed on Mobile, Crisp on Desktop */}
          <div className="-mx-4 sm:mx-0">
            {paidLocked ? (
              <PaidEpisodeUnlockPanel
                video={video}
                userProfile={userProfile}
                settings={settings}
                exchangeRate={exchangeRate}
                userPayments={userPayments}
                onOpenTopUp={onOpenTopUp}
                variant="watch"
              />
            ) : vipLocked ? (
              <div className="relative aspect-video w-full sm:rounded-2xl overflow-hidden bg-black border-y sm:border border-white/10 flex items-center justify-center p-6">
                {video.thumbnailUrl && (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover blur-md opacity-35"
                  />
                )}
                <div className="relative z-10 max-w-md text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
                    <Lock className="w-7 h-7 text-amber-400" />
                  </div>
                  <h3 className="text-xl font-bold text-white">
                    វីដេអូនេះជាប់សោរសម្រាប់សមាជិក VIP
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    សូមចូលរួមសមាជិកប្រចាំខែតាម ABA ឬ ACLEDA QR ដើម្បីដោះសោទស្សនារឿង VIP ទាំងអស់។
                  </p>
                  <button
                    type="button"
                    onClick={onOpenVipModal}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    <Crown className="w-4 h-4" />
                    <span>Subscribe VIP ប្រចាំខែ (${settings.vipPriceUsd.toFixed(2)})</span>
                  </button>
                </div>
              </div>
            ) : adRequiredLocked ? (
              <div className="relative aspect-video w-full sm:rounded-2xl overflow-hidden bg-black border-y sm:border border-white/10 flex flex-col items-center justify-center p-6 text-center space-y-4">
                <div className="w-full max-w-xl aspect-video rounded-xl overflow-hidden bg-[#12141C] border border-white/10 relative">
                  <iframe
                    src={resolveVideoSource(video.adPromoUrl || '').embedUrl || video.adPromoUrl}
                    title="Promotional Ad"
                    className="w-full h-full object-cover"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                  <div className="absolute top-3 left-3 px-3 py-1 rounded-lg bg-black/70 backdrop-blur-md text-[11px] font-semibold text-rose-400 border border-white/10">
                    ពាណិជ្ជកម្ម / Promotion Ad
                  </div>
                </div>

                <div className="max-w-md space-y-3">
                  <h3 className="text-lg font-bold text-white">
                    តម្រូវឱ្យមើលពាណិជ្ជកម្មរយៈពេល {video.adSkipDelaySec || 10} វិនាទី ទើបអាចមើលភាគនេះបាន
                  </h3>
                  <p className="text-xs text-slate-300">
                    សូមទស្សនាវីដេអូ Promotion ខាងលើរហូតដល់ចប់ ឬរង់ចាំរាប់ថយក្រោយដើម្បី Skip Ad។
                  </p>

                  {adCountdown > 0 ? (
                    <div className="px-4 py-2.5 rounded-xl bg-white/10 text-amber-300 text-xs font-semibold tabular-nums inline-flex items-center gap-2">
                      <Clock className="w-4 h-4 animate-spin" />
                      <span>សូមរង់ចាំ {adCountdown} វិនាទីដើម្បី Skip Ad...</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        sessionStorage.setItem(`ad_unlocked_${video.id}`, 'true');
                        setAdWatchUnlocked(true);
                      }}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm transition-colors shadow-lg shadow-rose-600/30"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>រំលងពាណិជ្ជកម្ម និងទស្សនារឿង (Skip Ad &amp; Watch)</span>
                    </button>
                  )}
                </div>
              </div>
            ) : showPreRoll ? (
              <div className="relative aspect-video w-full sm:rounded-2xl overflow-hidden bg-[#0A0B0F] border-y sm:border border-white/10 flex items-center justify-center p-4">
                <div className="w-full max-w-lg">
                  <AdSlotRenderer
                    slot="player_pre_roll"
                    settings={settings}
                    isUserVip={isUserVip}
                    onDismissInterstitial={() => setShowPreRoll(false)}
                  />
                </div>
              </div>
            ) : (
              <AutoPlayVideoPlayer
                video={video}
                resolvedSource={resolvedSource}
                useDirectPlayer={useDirectPlayer}
                onEnded={handleVideoEnded}
                isTheaterMode={isTheaterMode}
                onToggleTheaterMode={() => setIsTheaterMode((m) => !m)}
              >
                <VideoSponsorOverlay
                  videoId={video.id}
                  playlistId={video.playlistId || ''}
                  sponsors={settings.sponsors || []}
                  isUserVip={isUserVip}
                  isAdmin={isAdmin}
                  isActivePlayback={!isLocked && !showPreRoll}
                />
              </AutoPlayVideoPlayer>
            )}
          </div>

          {!isLocked && !showPreRoll && Boolean(video.driveUrl) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#12141C] border border-white/10 text-xs">
              <span className="text-slate-300">
                ប្រសិន video មិនដើរសូមចុចត្រង់កន្លែងនេះ
              </span>
              <a
                href={video.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 font-semibold shrink-0 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Watch</span>
              </a>
            </div>
          )}

          {/* Video Info & Description */}
          <div className="space-y-3">
            <h1 className="text-xl sm:text-2xl font-bold text-white [text-wrap:balance]">
              {video.title}
            </h1>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="tabular-nums">{formatViews(video.views)} ដងទស្សនា</span>
                <span aria-hidden="true">·</span>
                <span>{normalizeVideoCategory(video.category)}</span>
                {playlist && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-400 font-medium">
                      {playlist.title} {video.episodeNumber > 0 ? `(ភាគ ${video.episodeNumber})` : ''}
                    </span>
                  </>
                )}
                {video.isVip && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400 font-semibold">VIP Exclusive</span>
                  </>
                )}
                {video.isPaidEpisode && (video.paidPriceUsd || 0) > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={isPaidUnlocked ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'}>
                      {isPaidUnlocked
                        ? `បានដោះសោ (${formatUsd(video.paidPriceUsd || 0)})`
                        : `ភាគបង់ប្រាក់ (${formatUsd(video.paidPriceUsd || 0)})`}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatDateTime(video.createdAt)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={Boolean(reactingField) || userProfile.isBanned}
                  onClick={() => handleToggleReaction('liked')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                    reaction?.liked
                      ? 'bg-rose-600/20 border-rose-500 text-rose-300'
                      : 'bg-[#12141C] border-white/10 hover:border-white/25 text-white'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${reaction?.liked ? 'fill-current text-rose-400' : 'text-rose-400'}`} />
                  <span className="tabular-nums">Like ({formatViews(video.likesCount || 0)})</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(reactingField) || userProfile.isBanned}
                  onClick={() => handleToggleReaction('voted')}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                    reaction?.voted
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-[#12141C] border-white/10 hover:border-white/25 text-white'
                  }`}
                >
                  <ThumbsUp className={`w-3.5 h-3.5 ${reaction?.voted ? 'fill-current text-amber-400' : 'text-amber-400'}`} />
                  <span className="tabular-nums">Vote ({formatViews(video.votesCount || 0)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => onShareVideo(video)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#12141C] border border-white/10 hover:border-white/25 text-xs font-medium text-white transition-colors shrink-0"
                >
                  <Share2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>ចែករំលែក / អញ្ជើញ</span>
                </button>
              </div>
            </div>

            {video.description && (
              <div className="bg-[#12141C] border border-white/10 rounded-xl p-4 space-y-2">
                <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">
                  {video.description}
                </p>
                {video.tags.length > 0 && (
                  <p className="text-xs text-slate-400 pt-1">
                    {video.tags.map((t) => `#${t.replace(/^#/, '')}`).join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Ad Slot Below Player */}
          <AdSlotRenderer slot="player_below" settings={settings} isUserVip={isUserVip} />

          {/* Comments Section */}
          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-rose-400" />
                <h2 className="text-base font-semibold text-white">
                  មតិយោបល់ ({comments.length})
                </h2>
              </div>
              <span className="text-xs text-slate-500">
                បញ្ចេញមតិក្នុងនាម {userProfile.displayName}
              </span>
            </div>

            {userProfile.isBanned ? (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3">
                គណនីរបស់អ្នកត្រូវបានផ្អាកសិទ្ធិបញ្ចេញមតិដោយ Admin។
              </p>
            ) : (
              <form onSubmit={handlePostComment} className="flex gap-2.5">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  maxLength={1000}
                  placeholder="សរសេរមតិរបស់អ្នកនៅទីនេះ... (Auto-saved)"
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={posting || !commentText.trim()}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 shrink-0 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">ផ្ញើ</span>
                </button>
              </form>
            )}

            <div className="divide-y divide-white/5">
              {comments.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  មិនទាន់មានមតិយោបល់នៅឡើយទេ។ ក្លាយជាអ្នកបញ្ចេញមតិដំបូង!
                </p>
              ) : (
                comments.map((c) => {
                  const canDelete = isAdmin || c.authorUid === userProfile.uid;
                  return (
                    <div key={c.id} className="py-3.5 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-white">{c.authorName}</span>
                          <span className="font-mono text-slate-400">{c.authorUniqueId}</span>
                          {c.authorIsVip && (
                            <span className="text-amber-400 font-semibold">VIP</span>
                          )}
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-500">{formatDateTime(c.createdAt)}</span>
                        </div>
                        <p className="text-sm text-slate-200 leading-relaxed break-words">
                          {c.text}
                        </p>
                      </div>

                      {canDelete && (
                        <div className="shrink-0">
                          {confirmDeleteId === c.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(c.id)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium"
                              >
                                លុប
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-300 text-xs"
                              >
                                បោះបង់
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(c.id)}
                              className="p-2 text-slate-500 hover:text-rose-400 transition-colors"
                              aria-label="Delete comment"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right: DramaBox Episodes Drawer + Sidebar Ad + Up Next */}
        <div className="lg:col-span-4 space-y-5">
          {playlist && playlistEpisodes.length > 0 && (
            <div className="bg-[#12141C] border border-white/10 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-rose-400 font-medium">DramaBox Playlist</p>
                  <h3 className="text-base font-bold text-white truncate">{playlist.title}</h3>
                </div>
                <span className="text-xs text-slate-400 font-mono shrink-0">
                  {playlistEpisodes.length} ភាគ
                </span>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-5 lg:grid-cols-4 gap-2 max-h-64 overflow-y-auto pr-1">
                {playlistEpisodes.map((ep, idx) => {
                  const active = ep.id === video.id;
                  const epNum = ep.episodeNumber > 0 ? ep.episodeNumber : idx + 1;
                  const epPaid = Boolean(ep.isPaidEpisode && (ep.paidPriceUsd || 0) > 0);
                  const epUnlocked = unlockedVideoIds.has(ep.id);
                  return (
                    <button
                      key={ep.id}
                      type="button"
                      onClick={() => onSelectVideo(ep)}
                      className={`relative h-11 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 border transition-colors ${
                        active
                          ? 'bg-rose-600 border-rose-500 text-white'
                          : 'bg-[#1A1D28] border-white/10 text-slate-200 hover:border-white/30'
                      }`}
                    >
                      <span className="tabular-nums">{epNum}</span>
                      {epPaid ? (
                        epUnlocked ? (
                          <Unlock className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <span className="text-[9px] font-bold text-emerald-300 tabular-nums">
                            ${Number(ep.paidPriceUsd || 0).toFixed(1).replace(/\.0$/, '')}
                          </span>
                        )
                      ) : ep.isVip ? (
                        <Lock className="w-3 h-3 text-amber-400" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <AdSlotRenderer slot="sidebar_up_next" settings={settings} isUserVip={isUserVip} />

          <div className="bg-[#12141C] border border-white/10 rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">វីដេអូបន្ទាប់ (Up Next)</h3>
            <div className="space-y-3">
              {relatedVideos.slice(0, 8).map((rv) => (
                <button
                  key={rv.id}
                  type="button"
                  onClick={() => onSelectVideo(rv)}
                  className="w-full text-left flex gap-3 group hover:bg-white/5 p-1.5 rounded-xl transition-colors"
                >
                  <div className="relative w-32 aspect-video rounded-lg overflow-hidden bg-slate-800 shrink-0">
                    {rv.thumbnailUrl ? (
                      <img
                        src={rv.thumbnailUrl}
                        alt={rv.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900">
                        <Play className="w-5 h-5 text-slate-500" />
                      </div>
                    )}
                    {rv.isPaidEpisode && (rv.paidPriceUsd || 0) > 0 ? (
                      <span
                        className={`absolute top-1 left-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          unlockedVideoIds.has(rv.id)
                            ? 'bg-emerald-600 text-white'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        {unlockedVideoIds.has(rv.id) ? 'Unlocked' : formatUsd(rv.paidPriceUsd || 0)}
                      </span>
                    ) : rv.isVip ? (
                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-amber-500 text-[10px] font-bold text-slate-950">
                        VIP
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold text-white line-clamp-2 group-hover:text-rose-400 transition-colors">
                      {rv.title}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate">
                      {rv.category} · {formatViews(rv.views)} ដង
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
