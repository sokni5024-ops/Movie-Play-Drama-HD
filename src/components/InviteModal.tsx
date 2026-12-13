import { useEffect, useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Check, Copy, Globe, Info, Link2, Share2, Users, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEFAULT_APP_SETTINGS, resolvePublicAppOrigin } from '../lib/utils';
import type { AppSettings, Playlist, UserProfile, VideoItem } from '../types/app';

interface InviteModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  videos: VideoItem[];
  playlists: Playlist[];
  settings: AppSettings;
  isAdmin: boolean;
  initialVideo?: VideoItem | null;
}

export function InviteModal({
  open,
  onClose,
  userProfile,
  videos,
  playlists,
  settings,
  isAdmin,
  initialVideo = null,
}: InviteModalProps) {
  const [targetType, setTargetType] = useState<'app' | 'video' | 'playlist'>(
    initialVideo ? 'video' : 'app'
  );
  const [selectedVideoId, setSelectedVideoId] = useState<string>(
    initialVideo?.id || videos[0]?.id || ''
  );
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>(
    playlists[0]?.id || ''
  );
  const [copiedKey, setCopiedKey] = useState<'link' | 'msg' | null>(null);
  const [customDomainInput, setCustomDomainInput] = useState(settings.publicAppUrl || '');
  const [savingDomain, setSavingDomain] = useState(false);
  const [domainStatus, setDomainStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCopiedKey(null);
    setDomainStatus(null);
    setCustomDomainInput(settings.publicAppUrl || '');
    if (initialVideo) {
      setTargetType('video');
      setSelectedVideoId(initialVideo.id);
    } else {
      setTargetType('app');
      setSelectedVideoId(videos[0]?.id || '');
      setSelectedPlaylistId(playlists[0]?.id || '');
    }
  }, [open, initialVideo, videos, playlists, settings.publicAppUrl]);

  const effectiveOrigin = useMemo(
    () => resolvePublicAppOrigin(customDomainInput || settings.publicAppUrl),
    [customDomainInput, settings.publicAppUrl]
  );

  const inviteUrl = useMemo(() => {
    const params = new URLSearchParams();
    params.set('invite', userProfile.uniqueUserId);
    if (targetType === 'video' && selectedVideoId) {
      params.set('v', selectedVideoId);
    } else if (targetType === 'playlist' && selectedPlaylistId) {
      params.set('p', selectedPlaylistId);
    }
    return `${effectiveOrigin}/?${params.toString()}`;
  }, [effectiveOrigin, userProfile.uniqueUserId, targetType, selectedVideoId, selectedPlaylistId]);

  const selectedTitle = useMemo(() => {
    if (targetType === 'video') {
      return videos.find((v) => v.id === selectedVideoId)?.title || 'វីដេអូពិសេស';
    }
    if (targetType === 'playlist') {
      return playlists.find((p) => p.id === selectedPlaylistId)?.title || 'ស៊េរីរឿងភាគ';
    }
    return 'Movie Play Drama HD';
  }, [targetType, selectedVideoId, selectedPlaylistId, videos, playlists]);

  const inviteMessage = useMemo(() => {
    if (targetType === 'app') {
      return `សូមអញ្ជើញចូលទស្សនារឿងភាគ និងវីដេអូថ្មីៗលើ Movie Play Drama HD ដោយផ្ទាល់លើវេបសាយ! ចុចតំណភ្ជាប់នេះ៖ ${inviteUrl}`;
    }
    return `តោះទស្សនា "${selectedTitle}" នៅលើ Movie Play Drama HD! ចុចតំណភ្ជាប់នេះ៖ ${inviteUrl}`;
  }, [targetType, selectedTitle, inviteUrl]);

  if (!open) return null;

  const copyText = async (text: string, key: 'link' | 'msg') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    }
  };

  const handleNativeShare = async () => {
    if (!navigator.share) {
      await copyText(inviteMessage, 'msg');
      return;
    }
    try {
      await navigator.share({
        title: selectedTitle,
        text: inviteMessage,
        url: inviteUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const handleSavePublicUrl = async () => {
    setSavingDomain(true);
    setDomainStatus(null);
    try {
      const sanitizedUrl = customDomainInput
        .trim()
        .replace(/\/+$/, '')
        .replace('://ais-dev-', '://ais-pre-')
        .slice(0, 300);

      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        publicAppUrl: sanitizedUrl,
        updatedAt: serverTimestamp(),
      });
      setCustomDomainInput(sanitizedUrl);
      setDomainStatus('បានរក្សាទុក Link សាធារណៈរួចរាល់!');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    } finally {
      setSavingDomain(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[92vh] flex flex-col bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-rose-400" />
            <h3 className="text-base font-bold text-white">
              តំណភ្ជាប់អញ្ជើញអ្នកទស្សនា (Invite Link)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Fix Explanation Notice for Shared App URL vs ais-dev 404 */}
          <div className="flex items-start gap-2.5 bg-sky-500/10 border border-sky-400/25 rounded-xl p-3.5 text-xs text-sky-200 leading-relaxed">
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-white">
                បានប្តូរទៅ Shared URL (ais-pre) ដោយស្វ័យប្រវត្តិ (ការពារកំហុស 404)
              </p>
              <p className="text-[11px] text-sky-200/90">
                Link ចាស់ <span className="font-mono">ais-dev-...</span> ប្រើបានតែសម្រាប់ម្ចាស់ App ប៉ុណ្ណោះ។ សម្រាប់មិត្តភក្តិបើកបាន សូមចុចប៊ូតុង <strong>Share</strong> (ជ្រុងខាងលើស្តាំនៃ AI Studio) ដើម្បីបើកសិទ្ធិចែករំលែក ឬ Deploy App ទៅ Cloud Run។
              </p>
            </div>
          </div>

          {/* Target Type Selector */}
          <div className="grid grid-cols-3 gap-2 p-1 bg-[#1A1D28] border border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => setTargetType('app')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                targetType === 'app' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              តំណភ្ជាប់ App ទាំងមូល
            </button>
            <button
              type="button"
              disabled={videos.length === 0}
              onClick={() => {
                setTargetType('video');
                if (!selectedVideoId && videos[0]) setSelectedVideoId(videos[0].id);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${
                targetType === 'video' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              ភ្ជាប់ទៅវីដេអូជាក់លាក់
            </button>
            <button
              type="button"
              disabled={playlists.length === 0}
              onClick={() => {
                setTargetType('playlist');
                if (!selectedPlaylistId && playlists[0]) setSelectedPlaylistId(playlists[0].id);
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${
                targetType === 'playlist' ? 'bg-rose-600 text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              ភ្ជាប់ទៅស៊េរីរឿង
            </button>
          </div>

          {targetType === 'video' && videos.length > 0 && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">ជ្រើសរើសវីដេអូ</label>
              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white"
              >
                {videos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {targetType === 'playlist' && playlists.length > 0 && (
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">ជ្រើសរើស Playlist / ស៊េរីរឿង</label>
              <select
                value={selectedPlaylistId}
                onChange={(e) => setSelectedPlaylistId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white"
              >
                {playlists.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Direct Invite Link Box */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              តំណភ្ជាប់អញ្ជើញសាធារណៈ (Invite URL)
            </label>
            <div className="flex items-center gap-2 bg-[#0A0B0F] border border-white/10 rounded-xl p-2 pl-3.5">
              <Link2 className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                readOnly
                value={inviteUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 bg-transparent text-xs font-mono text-slate-200 focus:outline-none truncate"
              />
              <button
                type="button"
                onClick={() => copyText(inviteUrl, 'link')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white shrink-0 transition-colors"
              >
                {copiedKey === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>បានចម្លង</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Admin Custom Public / Deployed Cloud Run Domain */}
          {isAdmin && (
            <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                <Globe className="w-3.5 h-3.5 text-amber-400" />
                <span>Link វេបសាយ Deploy / Shared ផ្ទាល់ខ្លួន (Admin)</span>
              </div>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={customDomainInput}
                  onChange={(e) => setCustomDomainInput(e.target.value)}
                  placeholder="ឧ. https://ais-pre-... ឬ Cloud Run URL របស់អ្នក"
                  className="flex-1 px-3 py-2 rounded-lg bg-[#12141C] border border-white/10 text-xs font-mono text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={handleSavePublicUrl}
                  disabled={savingDomain}
                  className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
                >
                  {savingDomain ? '...' : 'រក្សាទុក'}
                </button>
              </div>
              {domainStatus && <p className="text-[11px] text-emerald-400">{domainStatus}</p>}
            </div>
          )}

          {/* Ready-to-share Message */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-300">
              សារអញ្ជើញសម្រាប់ Telegram / Facebook
            </label>
            <textarea
              readOnly
              rows={3}
              value={inviteMessage}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-slate-200 leading-relaxed focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => copyText(inviteMessage, 'msg')}
              className="py-2.5 px-4 rounded-xl bg-[#1A1D28] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
            >
              {copiedKey === 'msg' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>បានចម្លងសារ!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Copy សារអញ្ជើញ</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleNativeShare}
              className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>ចែករំលែកផ្ទាល់ (Share)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
