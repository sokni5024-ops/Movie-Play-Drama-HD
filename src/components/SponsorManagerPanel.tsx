import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Clock,
  Crown,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Layers,
  Move,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { resolveVideoSource } from '../lib/drive';
import {
  createEmptySponsor,
  estimatePlaylistAverageMinutes,
  getSponsorBoxLayoutClasses,
  normalizeSponsorGeometry,
  SPONSOR_POSITION_PRESETS,
  SPONSOR_TIMING_PRESETS,
} from '../lib/sponsorLayout';
import {
  compressImageFile,
  DEFAULT_APP_SETTINGS,
  DEFAULT_HERO_BANNER,
  generateId,
} from '../lib/utils';
import type {
  AppSettings,
  Playlist,
  SponsorOverlayConfig,
  VideoItem,
} from '../types/app';

interface SponsorManagerPanelProps {
  settings: AppSettings;
  playlists: Playlist[];
  videos: VideoItem[];
}

type DragHandleMode =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

interface DragSession {
  mode: DragHandleMode;
  startClientX: number;
  startClientY: number;
  stageWidth: number;
  stageHeight: number;
  origX: number;
  origY: number;
  origW: number;
  origH: number;
}

export function SponsorManagerPanel({
  settings,
  playlists,
  videos,
}: SponsorManagerPanelProps) {
  const savedSponsors = useMemo(
    () => (Array.isArray(settings.sponsors) ? settings.sponsors : []),
    [settings.sponsors]
  );

  const [draft, setDraft] = useState<SponsorOverlayConfig>(() =>
    createEmptySponsor(generateId('spn'))
  );
  const [editingExistingId, setEditingExistingId] = useState<string | null>(null);
  const [customDurationMin, setCustomDurationMin] = useState<number>(30);
  const [aiLoading, setAiLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragSession | null>(null);

  const estimatedMinutes = useMemo(
    () => estimatePlaylistAverageMinutes(draft.targetPlaylistIds, videos),
    [draft.targetPlaylistIds, videos]
  );

  useEffect(() => {
    setCustomDurationMin(estimatedMinutes);
  }, [estimatedMinutes]);

  // Global pointer drag & resize handler (supports all 8 corners/edges + move)
  useEffect(() => {
    const handlePointerMove = (ev: PointerEvent) => {
      const s = dragRef.current;
      if (!s || s.stageWidth <= 0 || s.stageHeight <= 0) return;

      const dxPct = ((ev.clientX - s.startClientX) / s.stageWidth) * 100;
      const dyPct = ((ev.clientY - s.startClientY) / s.stageHeight) * 100;

      let nextX = s.origX;
      let nextY = s.origY;
      let nextW = s.origW;
      let nextH = s.origH;

      if (s.mode === 'move') {
        nextX = s.origX + dxPct;
        nextY = s.origY + dyPct;
      } else {
        // Horizontal edges
        if (s.mode.includes('e')) {
          nextW = s.origW + dxPct;
        }
        if (s.mode.includes('w')) {
          const rightEdge = s.origX + s.origW;
          nextX = Math.min(rightEdge - 8, s.origX + dxPct);
          nextW = rightEdge - nextX;
        }
        // Vertical edges
        if (s.mode.includes('s')) {
          nextH = s.origH + dyPct;
        }
        if (s.mode.includes('n')) {
          const bottomEdge = s.origY + s.origH;
          nextY = Math.min(bottomEdge - 8, s.origY + dyPct);
          nextH = bottomEdge - nextY;
        }
      }

      const norm = normalizeSponsorGeometry(nextX, nextY, nextW, nextH);
      setDraft((prev) => ({
        ...prev,
        posX: norm.posX,
        posY: norm.posY,
        widthPercent: norm.widthPercent,
        heightPercent: norm.heightPercent,
      }));
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startDrag = (mode: DragHandleMode, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      stageWidth: rect.width,
      stageHeight: rect.height,
      origX: draft.posX,
      origY: draft.posY,
      origW: draft.widthPercent,
      origH: draft.heightPercent,
    };
  };

  const persistSponsorsList = async (
    nextSponsors: SponsorOverlayConfig[],
    successMsg: string
  ) => {
    // Check Firestore 1 MiB safety budget
    const estimatedBytes = JSON.stringify(nextSponsors).length;
    if (estimatedBytes > 550_000) {
      setStatus({
        type: 'err',
        text: 'ទំហំទិន្នន័យរូបភាព Sponsor សរុបធំពេក! សូមលុប Sponsor ចាស់ៗខ្លះ ឬប្រើ Link URL រូបភាពជំនួសវិញ។',
      });
      return false;
    }

    setSaving(true);
    setStatus(null);
    try {
      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        heroBanner: settings.heroBanner || DEFAULT_HERO_BANNER,
        publicAppUrl: settings.publicAppUrl || '',
        shopHeroImageUrl: settings.shopHeroImageUrl || '',
        shopCustomCategories: settings.shopCustomCategories || [],
        sponsors: nextSponsors.slice(0, 20),
        updatedAt: serverTimestamp(),
      });
      setStatus({ type: 'ok', text: successMsg });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleUploadSponsorImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);
    try {
      let compressed = await compressImageFile(file, 720, 0.72);
      if (compressed.length > 130_000) {
        compressed = await compressImageFile(file, 480, 0.6);
      }
      if (compressed.length > 160_000) {
        throw new Error('រូបភាពធំពេក! សូមជ្រើសរូបភាពតូចជាងនេះ ឬបិទភ្ជាប់ Link URL រូបភាព។');
      }
      setDraft((prev) => ({
        ...prev,
        mediaType: 'image',
        mediaUrl: compressed,
      }));
      setStatus({
        type: 'ok',
        text: 'បានបញ្ចូលរូបភាព Sponsor រួចរាល់! សូមសារេទីតាំង/ទំហំ ហើយចុច "រក្សាទុក Sponsor"។',
      });
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចបញ្ចូលរូបភាពបានទេ។',
      });
    }
  };

  const handleAiGenerateSchedule = async () => {
    setAiLoading(true);
    setStatus(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('សូមចូលគណនី Admin ជាមុនសិន។');

      const targetNames =
        draft.targetPlaylistIds.length === 0
          ? 'រឿងទាំងអស់'
          : playlists
              .filter((p) => draft.targetPlaylistIds.includes(p.id))
              .map((p) => p.title)
              .join(', ');

      const res = await fetch('/api/ai/generate-sponsor-schedule', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          videoDurationMinutes: customDurationMin,
          mediaType: draft.mediaType,
          sponsorName: draft.name.trim() || 'Sponsor',
          playlistTitle: targetNames || 'រឿងទាំងអស់',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'មិនអាចគណនាដោយ AI បានទេ។');
      }

      const norm = normalizeSponsorGeometry(
        Number(data.posX) || 68,
        Number(data.posY) || 62,
        Number(data.widthPercent) || 28,
        Number(data.heightPercent) || 28
      );

      setDraft((prev) => ({
        ...prev,
        intervalMinutes: Number(data.intervalMinutes) || 7,
        startDelaySec: Number(data.startDelaySec) || 12,
        displayDurationSec: Number(data.displayDurationSec) || 15,
        skipAfterSec: Number(data.skipAfterSec) || 4,
        posX: norm.posX,
        posY: norm.posY,
        widthPercent: norm.widthPercent,
        heightPercent: norm.heightPercent,
        aiReasonKhmer: data.aiReasonKhmer || '',
      }));

      setStatus({
        type: 'ok',
        text: 'AI បានគណនាពេលវេលា ទីតាំង និងទំហំស្តង់ដាដោយស្វ័យប្រវត្តិ (កុំអោយអ្នកទស្សនាធុញ)!',
      });
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'មានបញ្ហាក្នុងការហៅ AI Model។',
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = draft.name.trim().slice(0, 80);
    const cleanedUrl = draft.mediaUrl.trim();
    if (!cleanedName) {
      setStatus({ type: 'err', text: 'សូមបញ្ចូលឈ្មោះ Sponsor ជាមុនសិន។' });
      return;
    }
    if (!cleanedUrl) {
      setStatus({
        type: 'err',
        text:
          draft.mediaType === 'image'
            ? 'សូម Upload រូបភាព ឬបញ្ចូល Link រូបភាព Sponsor។'
            : 'សូមបញ្ចូល Link វីដេអូ Sponsor (MP4 / YouTube / Google Drive / Dailymotion)។',
      });
      return;
    }

    if (draft.mediaType === 'video') {
      const resolved = resolveVideoSource(cleanedUrl);
      if (!resolved.valid && !cleanedUrl.startsWith('http')) {
        setStatus({
          type: 'err',
          text: 'Link វីដេអូ Sponsor មិនត្រឹមត្រូវទេ! សូមប្រើ Direct .mp4 / YouTube / Google Drive / Dailymotion។',
        });
        return;
      }
    }

    const norm = normalizeSponsorGeometry(
      draft.posX,
      draft.posY,
      draft.widthPercent,
      draft.heightPercent
    );

    const cleanItem: SponsorOverlayConfig = {
      ...draft,
      id: editingExistingId || draft.id || generateId('spn'),
      name: cleanedName,
      mediaUrl: cleanedUrl.slice(0, 180_000),
      clickUrl: draft.clickUrl.trim().slice(0, 300),
      posX: norm.posX,
      posY: norm.posY,
      widthPercent: norm.widthPercent,
      heightPercent: norm.heightPercent,
      intervalMinutes: Math.max(0, Math.min(120, Math.round(Number(draft.intervalMinutes) || 0))),
      startDelaySec: Math.max(0, Math.min(300, Math.round(Number(draft.startDelaySec) || 0))),
      displayDurationSec: Math.max(0, Math.min(180, Math.round(Number(draft.displayDurationSec) || 0))),
      skipAfterSec: Math.max(0, Math.min(30, Math.round(Number(draft.skipAfterSec) || 0))),
      targetPlaylistIds: Array.from(new Set(draft.targetPlaylistIds)).slice(0, 40),
      aiReasonKhmer: (draft.aiReasonKhmer || '').trim().slice(0, 320),
    };

    let nextList: SponsorOverlayConfig[];
    if (editingExistingId) {
      nextList = savedSponsors.map((s) => (s.id === editingExistingId ? cleanItem : s));
    } else {
      if (savedSponsors.length >= 20) {
        setStatus({
          type: 'err',
          text: 'អាចដាក់ Sponsor បានច្រើនបំផុត ២០ ប៉ុណ្ណោះ។ សូមលុប Sponsor ចាស់ខ្លះសិន។',
        });
        return;
      }
      nextList = [cleanItem, ...savedSponsors];
    }

    const ok = await persistSponsorsList(
      nextList,
      editingExistingId
        ? `បានកែសម្រួល Sponsor "${cleanItem.name}" ដោយជោគជ័យ!`
        : `បានបន្ថែម Sponsor "${cleanItem.name}" ដោយជោគជ័យ! វានឹងលោតដោយស្វ័យប្រវត្តិលើ Playlists ដែលបានរើស។`
    );

    if (ok) {
      setEditingExistingId(null);
      setDraft(createEmptySponsor(generateId('spn')));
    }
  };

  const handleToggleSponsorEnabled = async (sponsorId: string) => {
    const nextList = savedSponsors.map((s) =>
      s.id === sponsorId ? { ...s, enabled: !s.enabled } : s
    );
    await persistSponsorsList(nextList, 'បានកែប្រែស្ថានភាព Sponsor រួចរាល់!');
  };

  const handleDeleteSponsor = async (sponsorId: string) => {
    const nextList = savedSponsors.filter((s) => s.id !== sponsorId);
    const ok = await persistSponsorsList(nextList, 'បានលុប Sponsor ចេញពីប្រព័ន្ធ!');
    if (ok && editingExistingId === sponsorId) {
      setEditingExistingId(null);
      setDraft(createEmptySponsor(generateId('spn')));
    }
  };

  const handleEditSponsor = (sp: SponsorOverlayConfig) => {
    const norm = normalizeSponsorGeometry(sp.posX, sp.posY, sp.widthPercent, sp.heightPercent);
    setEditingExistingId(sp.id);
    setDraft({
      ...sp,
      ...norm,
      targetPlaylistIds: Array.isArray(sp.targetPlaylistIds) ? sp.targetPlaylistIds : [],
    });
    setStatus({
      type: 'ok',
      text: `កំពុងកែសម្រួល "${sp.name}" — សារេទីតាំង ឬពេលវេលា រួចចុច "រក្សាទុកការកែប្រែ"`,
    });
  };

  const toggleTargetPlaylist = (plId: string) => {
    setDraft((prev) => {
      const exists = prev.targetPlaylistIds.includes(plId);
      const nextIds = exists
        ? prev.targetPlaylistIds.filter((id) => id !== plId)
        : [...prev.targetPlaylistIds, plId];
      return { ...prev, targetPlaylistIds: nextIds };
    });
  };

  const previewResolvedVideo =
    draft.mediaType === 'video' && draft.mediaUrl.trim()
      ? resolveVideoSource(draft.mediaUrl.trim())
      : null;

  const boxLayoutClasses = getSponsorBoxLayoutClasses(draft);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400" />
              <span>ដាក់ Sponsor រូបភាព ឬ វីដេអូ លើរឿង និង Playlists ស្វ័យប្រវត្តិ</span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              អូសដាក់ទីតាំងណាក៏បាន · ទាញពង្រីកបង្រួមគ្រប់ជ្រុង · កំណត់នាទីលោត ឬប្រើ AI Free Unlimited គណនាដោយស្វ័យប្រវត្តិតាមប្រវែងវីដេអូ
            </p>
          </div>
          {editingExistingId && (
            <button
              type="button"
              onClick={() => {
                setEditingExistingId(null);
                setDraft(createEmptySponsor(generateId('spn')));
                setStatus(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
            >
              <Plus className="w-4 h-4" />
              <span>បង្កើត Sponsor ថ្មីវិញ</span>
            </button>
          )}
        </div>

        {status && (
          <div
            className={`mt-3 flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
              status.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
            }`}
          >
            <span>{status.text}</span>
            <button type="button" onClick={() => setStatus(null)} className="p-1">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main Editor Form + Interactive 16:9 Stage */}
      <form onSubmit={handleSaveSponsor} className="grid lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Interactive Drag & All-Sides Resize Preview + Presets */}
        <div className="lg:col-span-7 bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Move className="w-4 h-4 text-rose-400" />
                <span>ផ្ទាំងសាកល្បងលើអេក្រង់វីដេអូ 16:9 (អូសប្តូរទីតាំង &amp; ទាញគ្រប់ជ្រុង)</span>
              </h3>
              <p className="text-[11px] text-slate-400">
                X: {draft.posX}% · Y: {draft.posY}% · ទទឹង: {draft.widthPercent}% · កម្ពស់: {draft.heightPercent}%
              </p>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 font-semibold">
              {draft.intervalMinutes === 0
                ? 'បង្ហាញជាប់រហូត'
                : `លោតរៀងរាល់ ${draft.intervalMinutes} នាទី (${draft.displayDurationSec}s)`}
            </span>
          </div>

          {/* 16:9 Interactive Stage */}
          <div
            ref={stageRef}
            className="relative aspect-video w-full rounded-2xl overflow-hidden bg-gradient-to-br from-[#161A26] via-[#0B0D14] to-[#1A1020] border border-white/15 select-none touch-none"
          >
            {/* Simulated Drama Scene Background */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none opacity-45">
              <div className="w-14 h-14 rounded-full bg-white/10 border border-white/20 flex items-center justify-center">
                <Film className="w-7 h-7 text-slate-300" />
              </div>
              <p className="text-xs text-slate-400 mt-2 font-medium">
                អេក្រង់វីដេអូរឿង (សាកល្បងទីតាំង Sponsor)
              </p>
            </div>

            {/* Subtitle Safe-Zone Guide */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-black/55 border border-white/10 pointer-events-none">
              <span className="text-[10px] text-slate-300">តំបន់អក្សរ Subtitle រឿង</span>
            </div>

            {/* Draggable & 8-Handle Resizable Sponsor Overlay Box */}
            <div
              onPointerDown={(e) => startDrag('move', e)}
              className={`absolute ${boxLayoutClasses} group cursor-move rounded-xl border-2 border-amber-400 bg-black/80 shadow-2xl shadow-black/70 overflow-visible`}
            >
              {/* Inner Media Content */}
              <div className="relative w-full h-full rounded-[10px] overflow-hidden flex items-center justify-center">
                {draft.mediaType === 'image' ? (
                  draft.mediaUrl.trim() ? (
                    <img
                      src={draft.mediaUrl}
                      alt={draft.name || 'Sponsor Preview'}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-cover pointer-events-none"
                    />
                  ) : (
                    <div className="text-center p-2 pointer-events-none">
                      <ImageIcon className="w-6 h-6 text-amber-300 mx-auto" />
                      <p className="text-[10px] text-slate-300 mt-1">រូបភាព Sponsor</p>
                    </div>
                  )
                ) : previewResolvedVideo?.provider === 'direct_mp4' && draft.mediaUrl.trim() ? (
                  <video
                    src={draft.mediaUrl.trim()}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="w-full h-full object-cover pointer-events-none"
                  />
                ) : (
                  <div className="text-center p-2 pointer-events-none">
                    <Film className="w-6 h-6 text-sky-400 mx-auto" />
                    <p className="text-[10px] text-white font-semibold mt-1 line-clamp-1">
                      {previewResolvedVideo?.valid
                        ? `${previewResolvedVideo.providerLabel} Video`
                        : 'វីដេអូ Sponsor'}
                    </p>
                  </div>
                )}

                {/* Sponsor badge + Close badge preview */}
                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[9px] font-bold text-amber-300 pointer-events-none">
                  Sponsor
                </span>
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center text-[9px] pointer-events-none">
                  ✕
                </span>
              </div>

              {/* 8 Resize Handles (4 Corners + 4 Edges = គ្រប់ជ្រុង) */}
              <div
                onPointerDown={(e) => startDrag('nw', e)}
                title="ពង្រីក/បង្រួម ជ្រុងលើឆ្វេង"
                className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 cursor-nwse-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('ne', e)}
                title="ពង្រីក/បង្រួម ជ្រុងលើស្តាំ"
                className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 cursor-nesw-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('sw', e)}
                title="ពង្រីក/បង្រួម ជ្រុងក្រោមឆ្វេង"
                className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 cursor-nesw-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('se', e)}
                title="ពង្រីក/បង្រួម ជ្រុងក្រោមស្តាំ"
                className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 cursor-nwse-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('n', e)}
                title="ទាញគែមខាងលើ"
                className="absolute -top-1 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white border border-slate-950 cursor-ns-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('s', e)}
                title="ទាញគែមខាងក្រោម"
                className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-6 h-2 rounded-full bg-white border border-slate-950 cursor-ns-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('w', e)}
                title="ទាញគែមខាងឆ្វេង"
                className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-6 rounded-full bg-white border border-slate-950 cursor-ew-resize z-20"
              />
              <div
                onPointerDown={(e) => startDrag('e', e)}
                title="ទាញគែមខាងស្តាំ"
                className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-6 rounded-full bg-white border border-slate-950 cursor-ew-resize z-20"
              />
            </div>
          </div>

          {/* Ready-made Position & Size Presets */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-slate-300 block">
              ជ្រើសរើសទីតាំង &amp; ទំហំមានស្រាប់ (Ready-Made Presets)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SPONSOR_POSITION_PRESETS.map((preset) => {
                const isSelected =
                  draft.posX === preset.posX &&
                  draft.posY === preset.posY &&
                  draft.widthPercent === preset.widthPercent &&
                  draft.heightPercent === preset.heightPercent;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        posX: preset.posX,
                        posY: preset.posY,
                        widthPercent: preset.widthPercent,
                        heightPercent: preset.heightPercent,
                      }))
                    }
                    className={`px-3 py-2 rounded-xl border text-[11px] font-semibold text-left transition-colors ${
                      isSelected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fine-Grain Sliders for Mobile & Exact Sizing */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#1A1D28] border border-white/10 rounded-xl p-3.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>ឆ្វេង-ស្តាំ (X)</span>
                <span className="font-bold text-amber-300">{draft.posX}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={92}
                step={2}
                value={draft.posX}
                onChange={(e) => {
                  const norm = normalizeSponsorGeometry(
                    Number(e.target.value),
                    draft.posY,
                    draft.widthPercent,
                    draft.heightPercent
                  );
                  setDraft((prev) => ({ ...prev, ...norm }));
                }}
                className="w-full accent-amber-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>លើ-ក្រោម (Y)</span>
                <span className="font-bold text-amber-300">{draft.posY}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={92}
                step={2}
                value={draft.posY}
                onChange={(e) => {
                  const norm = normalizeSponsorGeometry(
                    draft.posX,
                    Number(e.target.value),
                    draft.widthPercent,
                    draft.heightPercent
                  );
                  setDraft((prev) => ({ ...prev, ...norm }));
                }}
                className="w-full accent-amber-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>ទទឹង (Width)</span>
                <span className="font-bold text-sky-300">{draft.widthPercent}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={100}
                step={2}
                value={draft.widthPercent}
                onChange={(e) => {
                  const norm = normalizeSponsorGeometry(
                    draft.posX,
                    draft.posY,
                    Number(e.target.value),
                    draft.heightPercent
                  );
                  setDraft((prev) => ({ ...prev, ...norm }));
                }}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-300">
                <span>កម្ពស់ (Height)</span>
                <span className="font-bold text-sky-300">{draft.heightPercent}%</span>
              </div>
              <input
                type="range"
                min={8}
                max={100}
                step={2}
                value={draft.heightPercent}
                onChange={(e) => {
                  const norm = normalizeSponsorGeometry(
                    draft.posX,
                    draft.posY,
                    draft.widthPercent,
                    Number(e.target.value)
                  );
                  setDraft((prev) => ({ ...prev, ...norm }));
                }}
                className="w-full accent-sky-400"
              />
            </div>
          </div>

          {/* Free Unlimited AI Standard Schedule & Size Auto-Generator */}
          <div className="bg-gradient-to-br from-indigo-950/60 via-[#151828] to-rose-950/40 border border-indigo-400/30 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-indigo-300" />
                <h4 className="text-xs sm:text-sm font-bold text-white">
                  AI Free Unlimited គណនាពេលវេលា និងទំហំស្តង់ដាតាមប្រវែងវីដេអូ
                </h4>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                Free Unlimited On-App AI
              </span>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[160px]">
                <label className="text-[11px] text-slate-300 block mb-1">
                  ប្រវែងវីដេអូជាមធ្យម (នាទី) · Playlists បានរើស: {estimatedMinutes} នាទី
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={360}
                    value={customDurationMin}
                    onChange={(e) => setCustomDurationMin(Math.max(1, Number(e.target.value) || 30))}
                    className="w-24 bg-[#11131C] border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-indigo-400"
                  />
                  {[10, 30, 45, 90].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setCustomDurationMin(m)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                        customDurationMin === m
                          ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                          : 'bg-[#11131C] border-white/10 text-slate-300'
                      }`}
                    >
                      {m}m
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAiGenerateSchedule}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-xs font-bold text-white transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {aiLoading
                    ? 'AI កំពុងគណនាស្តង់ដា...'
                    : 'AI Generate ស្តង់ដាកុំអោយធុញ'}
                </span>
              </button>
            </div>

            {draft.aiReasonKhmer && (
              <div className="bg-black/35 border border-indigo-400/20 rounded-xl px-3.5 py-2.5 text-xs text-indigo-100 leading-relaxed">
                <strong className="text-indigo-300">មតិណែនាំពី AI៖ </strong>
                {draft.aiReasonKhmer}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): Media Upload/Link, Timing, Playlist Multi-Select & Save */}
        <div className="lg:col-span-5 bg-[#12141C] border border-white/10 rounded-2xl p-5 space-y-5">
          {/* Sponsor Name + Type Switch */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white">
              {editingExistingId ? 'កែសម្រួលព័ត៌មាន Sponsor' : 'បន្ថែម Sponsor ថ្មី'}
            </h3>

            <div>
              <label className="text-xs text-slate-300 font-medium block mb-1">
                ឈ្មោះ Sponsor / ម៉ាកផលិតផល *
              </label>
              <input
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="ឧ. Wing Bank / ABA / ហាងកាហ្វេ..."
                className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="text-xs text-slate-300 font-medium block mb-1.5">
                ប្រភេទមាតិកា Sponsor (រូបភាព ឬ វីដេអូ)
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, mediaType: 'image' }))}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    draft.mediaType === 'image'
                      ? 'bg-rose-600/20 border-rose-500 text-rose-200'
                      : 'bg-[#1A1D28] border-white/10 text-slate-300'
                  }`}
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>រូបភាព (Image / Logo)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, mediaType: 'video' }))}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                    draft.mediaType === 'video'
                      ? 'bg-sky-600/20 border-sky-500 text-sky-200'
                      : 'bg-[#1A1D28] border-white/10 text-slate-300'
                  }`}
                >
                  <Film className="w-4 h-4" />
                  <span>វីដេអូ (Video Sponsor)</span>
                </button>
              </div>
            </div>

            {draft.mediaType === 'image' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs text-slate-300 font-medium">
                    បញ្ចូលរូបភាព ឬ Link URL *
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload រូបភាព</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadSponsorImage}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={draft.mediaUrl}
                  onChange={(e) => setDraft((prev) => ({ ...prev, mediaUrl: e.target.value }))}
                  placeholder="https://... ឬចុច Upload រូបភាពពីទូរស័ព្ទ/កុំព្យូទ័រ"
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-rose-500"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs text-slate-300 font-medium block">
                  Link វីដេអូ Sponsor (MP4 / YouTube / TikTok / Google Drive / Dailymotion) *
                </label>
                <input
                  type="url"
                  value={draft.mediaUrl}
                  onChange={(e) => setDraft((prev) => ({ ...prev, mediaUrl: e.target.value }))}
                  placeholder="https://...mp4 ឬ Link YouTube / TikTok / Google Drive / Dailymotion"
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-sky-500"
                />
                {draft.mediaUrl.trim() && (
                  <p className="text-[11px] text-sky-300">
                    ប្រភពវីដេអូ៖{' '}
                    <strong>{previewResolvedVideo?.providerLabel || 'Link URL'}</strong>
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="text-xs text-slate-300 font-medium block mb-1">
                Link គោលដៅពេលអ្នកទស្សនាចុច (Website / Telegram / Facebook)
              </label>
              <input
                type="url"
                value={draft.clickUrl}
                onChange={(e) => setDraft((prev) => ({ ...prev, clickUrl: e.target.value }))}
                placeholder="https://t.me/... ឬ https://... (ដាក់ឬមិនដាក់ក៏បាន)"
                className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white outline-none focus:border-rose-500"
              />
            </div>
          </div>

          {/* Timing Configuration + Ready-made Presets */}
          <div className="border-t border-white/10 pt-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>កំណត់ម៉ោងលោតបង្ហាញ (ឬជ្រើសរើសមានស្រាប់)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {SPONSOR_TIMING_PRESETS.map((tp) => {
                const selected =
                  draft.intervalMinutes === tp.intervalMinutes &&
                  draft.displayDurationSec === tp.displayDurationSec;
                return (
                  <button
                    key={tp.id}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        intervalMinutes: tp.intervalMinutes,
                        startDelaySec: tp.startDelaySec,
                        displayDurationSec: tp.displayDurationSec,
                        skipAfterSec: tp.skipAfterSec,
                      }))
                    }
                    className={`px-2.5 py-2 rounded-xl border text-[11px] font-medium text-left transition-colors ${
                      selected
                        ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200'
                        : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {tp.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-300 block mb-1">
                  លោតរៀងរាល់ (នាទី) · 0=ជាប់រហូត
                </label>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={draft.intervalMinutes}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      intervalMinutes: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-300 block mb-1">
                  រយៈពេលបង្ហាញ (វិនាទី) · 0=រហូត
                </label>
                <input
                  type="number"
                  min={0}
                  max={180}
                  value={draft.displayDurationSec}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      displayDurationSec: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-300 block mb-1">
                  លោតដំបូងក្រោយ (វិនាទី)
                </label>
                <input
                  type="number"
                  min={0}
                  max={300}
                  value={draft.startDelaySec}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      startDelaySec: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-300 block mb-1">
                  បើកប៊ូតុងបិទ X ក្រោយ (វិនាទី)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={draft.skipAfterSec}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      skipAfterSec: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-full bg-[#1A1D28] border border-white/10 rounded-xl px-3 py-2 text-xs font-bold text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-200 bg-[#1A1D28] border border-white/10 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-emerald-500"
                />
                <span>បើកដំណើរការ</span>
              </label>

              <label className="flex items-center gap-2 text-xs text-amber-200 bg-[#1A1D28] border border-white/10 px-3 py-2 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.showToVip}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, showToVip: e.target.checked }))
                  }
                  className="w-4 h-4 accent-amber-500"
                />
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span>បង្ហាញលើ VIP ផងដែរ</span>
              </label>
            </div>
          </div>

          {/* Playlist Targeting */}
          <div className="border-t border-white/10 pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Layers className="w-4 h-4 text-rose-400" />
                <span>ដាក់លើ Playlists រឿងណាខ្លះ (លោតស្វ័យប្រវត្តិ)</span>
              </div>
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, targetPlaylistIds: [] }))}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                  draft.targetPlaylistIds.length === 0
                    ? 'bg-rose-600/25 border-rose-500 text-rose-200'
                    : 'bg-[#1A1D28] border-white/10 text-slate-300'
                }`}
              >
                គ្រប់រឿងទាំងអស់
              </button>
            </div>

            {playlists.length === 0 ? (
              <p className="text-xs text-slate-400">
                មិនទាន់មាន Playlist ទេ — Sponsor នឹងអនុវត្តលើរឿងទាំងអស់។
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {playlists.map((pl) => {
                  const checked = draft.targetPlaylistIds.includes(pl.id);
                  const epCount = videos.filter((v) => v.playlistId === pl.id).length;
                  return (
                    <label
                      key={pl.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-rose-600/15 border-rose-500/40 text-white'
                          : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetPlaylist(pl.id)}
                          className="w-4 h-4 accent-rose-500 shrink-0"
                        />
                        <span className="truncate font-medium">{pl.title}</span>
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {epCount} ភាគ
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              {draft.targetPlaylistIds.length === 0
                ? 'ស្ថានភាពបច្ចុប្បន្ន៖ លោតលើរឿងទាំងអស់នៅក្នុង App ដោយស្វ័យប្រវត្តិ។'
                : `បានជ្រើសរើស ${draft.targetPlaylistIds.length} Playlists — គ្រប់ភាគក្នុង Playlists ទាំងនេះនឹងលោត Sponsor ស្វ័យប្រវត្តិ!`}
            </p>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-sm font-bold text-white transition-colors"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'កំពុងរក្សាទុក...'
                : editingExistingId
                ? 'រក្សាទុកការកែប្រែ Sponsor'
                : 'រក្សាទុក និងដាក់ដំណើរការ Sponsor'}
            </span>
          </button>
        </div>
      </form>

      {/* Saved Sponsors List */}
      <div className="bg-[#12141C] border border-white/10 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white">
            បញ្ជី Sponsor កំពុងប្រើប្រាស់ ({savedSponsors.length})
          </h3>
          <span className="text-xs text-slate-400">
            លោតស្វ័យប្រវត្តិនៅពេលទស្សនាវីដេអូតាម Playlist នីមួយៗ
          </span>
        </div>

        {savedSponsors.length === 0 ? (
          <div className="text-center py-8 text-xs text-slate-400 bg-[#1A1D28]/60 rounded-xl border border-white/5">
            មិនទាន់មាន Sponsor ទេ។ សូមបង្កើត Sponsor រូបភាព ឬ វីដេអូនៅខាងលើ!
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {savedSponsors.map((sp) => {
              const assignedNames =
                !sp.targetPlaylistIds || sp.targetPlaylistIds.length === 0
                  ? 'គ្រប់រឿងទាំងអស់'
                  : playlists
                      .filter((p) => sp.targetPlaylistIds.includes(p.id))
                      .map((p) => p.title)
                      .join(', ') || `${sp.targetPlaylistIds.length} Playlists`;

              return (
                <div
                  key={sp.id}
                  className={`flex gap-3.5 p-3.5 rounded-2xl border ${
                    sp.enabled
                      ? 'bg-[#171A25] border-emerald-500/30'
                      : 'bg-[#14161F] border-white/10 opacity-70'
                  }`}
                >
                  {/* Thumbnail Preview */}
                  <div className="w-24 h-16 rounded-xl overflow-hidden bg-black border border-white/10 shrink-0 flex items-center justify-center">
                    {sp.mediaType === 'image' ? (
                      <img
                        src={sp.mediaUrl}
                        alt={sp.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center px-1">
                        <Film className="w-5 h-5 text-sky-400 mx-auto" />
                        <span className="text-[9px] text-sky-200 font-semibold block mt-0.5">
                          Video
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Metadata + Actions */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-white truncate">{sp.name}</p>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          sp.enabled
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-slate-700 text-slate-300'
                        }`}
                      >
                        {sp.enabled ? 'កំពុងដំណើរការ' : 'បានផ្អាក'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-300">
                      {sp.intervalMinutes === 0
                        ? 'បង្ហាញជាប់រហូត'
                        : `លោតរៀងរាល់ ${sp.intervalMinutes} នាទី · បង្ហាញ ${sp.displayDurationSec}s`}{' '}
                      · ទំហំ {sp.widthPercent}%×{sp.heightPercent}%
                    </p>
                    <p className="text-[11px] text-amber-300/90 truncate">
                      Playlists៖ {assignedNames}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSponsorEnabled(sp.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white"
                      >
                        {sp.enabled ? (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>ផ្អាក</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>បើក</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditSponsor(sp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-[11px] text-indigo-200"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>កែសម្រួល</span>
                      </button>
                      {sp.clickUrl && (
                        <a
                          href={sp.clickUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500/20 text-[11px] text-sky-200"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Link</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteSponsor(sp.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-[11px] text-rose-200"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>លុប</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
