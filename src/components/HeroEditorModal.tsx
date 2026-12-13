import { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Check,
  Image as ImageIcon,
  RotateCcw,
  Sparkles,
  Type,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import {
  buildAiCinemaBackdropUrl,
  compressDataUrl,
  compressImageFile,
  DEFAULT_APP_SETTINGS,
  DEFAULT_HERO_BANNER,
  getHeroOverlayClass,
  getHeroTextColorClass,
  getHeroTitleSizeClass,
  getKhmerFontClass,
  HERO_BACKDROP_PRESETS,
  HERO_TEXT_COLORS,
  KHMER_FONT_OPTIONS,
} from '../lib/utils';
import type { AppSettings, HeroBannerConfig } from '../types/app';

interface HeroEditorPanelProps {
  settings: AppSettings;
  onSaved?: () => void;
}

export function HeroEditorPanel({ settings, onSaved }: HeroEditorPanelProps) {
  const initialHero: HeroBannerConfig = {
    ...DEFAULT_HERO_BANNER,
    ...(settings.heroBanner || {}),
  };

  const [hero, setHero] = useState<HeroBannerConfig>(initialHero);
  const [aiTopic, setAiTopic] = useState('');
  const [aiImageModel, setAiImageModel] = useState<'flux' | 'turbo'>('flux');
  const [aiLoadingMode, setAiLoadingMode] = useState<'full' | 'text' | 'image' | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setHero({
      ...DEFAULT_HERO_BANNER,
      ...(settings.heroBanner || {}),
    });
  }, [settings.heroBanner]);

  const handleUploadHeroImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatus(null);
    try {
      const compressed = await compressImageFile(file, 1400, 0.82);
      setHero((prev) => ({ ...prev, imageUrl: compressed, useCustomHero: true }));
      setStatus({
        type: 'ok',
        text: 'បានបញ្ចូលរូបភាពថ្មីរួចរាល់! សូមចុច "រក្សាទុក" ដើម្បីផ្សាយលើទំព័រដើម។',
      });
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'មិនអាចបញ្ចូលរូបភាពបានទេ។',
      });
    }
  };

  const handleAiGenerateHero = async (includeImage: boolean) => {
    setAiLoadingMode(includeImage ? 'full' : 'text');
    setStatus(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/generate-hero', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          themeHint: aiTopic.trim(),
          generateImage: includeImage,
          imageModel: aiImageModel,
          preferFreeModel: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI Hero generation failed');

      let nextImage = hero.imageUrl;
      if (includeImage && typeof data.generatedImageUrl === 'string' && data.generatedImageUrl) {
        nextImage = await compressDataUrl(data.generatedImageUrl, 1280, 0.78);
      }

      const validFont = KHMER_FONT_OPTIONS.some((f) => f.id === data.khmerFont)
        ? data.khmerFont
        : 'Kantumruy Pro';

      setHero((prev) => ({
        ...prev,
        useCustomHero: true,
        eyebrow: data.eyebrow || prev.eyebrow,
        title: data.title || prev.title,
        description: data.description || prev.description,
        khmerFont: validFont,
        eyebrowColor: data.eyebrowColor || prev.eyebrowColor,
        titleColor: data.titleColor || prev.titleColor,
        imageUrl: nextImage,
      }));
      setStatus({
        type: 'ok',
        text: includeImage
          ? 'Free AI បានបង្កើតទាំងអក្សរ រូបភាពថ្មី និង Font ខ្មែររួចរាល់! ចុច "រក្សាទុក" ដើម្បីបង្ហាញលើ App។'
          : 'Free AI បានសរសេរអក្សរ និងជ្រើស Font ខ្មែររួចរាល់! ចុច "រក្សាទុក" ដើម្បីផ្សាយ។',
      });
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI generation failed',
      });
    } finally {
      setAiLoadingMode(null);
    }
  };

  const handleAiGenerateImageOnly = async () => {
    setAiLoadingMode('image');
    setStatus(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const promptSeed =
        aiTopic.trim() || hero.title.trim() || 'Cambodian cinema night lanterns warm glow';
      const res = await fetch('/api/ai/generate-hero-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          prompt: promptSeed,
          imageModel: aiImageModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI image generation failed');

      if (data.generatedImageUrl) {
        const compressed = await compressDataUrl(data.generatedImageUrl, 1280, 0.78);
        setHero((prev) => ({ ...prev, imageUrl: compressed, useCustomHero: true }));
        setStatus({
          type: 'ok',
          text: 'Free Unlimited AI បានបង្កើតរូបភាពថ្មីរួចរាល់! ចុច "រក្សាទុក" ដើម្បីបង្ហាញលើ App។',
        });
      }
    } catch (err) {
      setStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'AI image generation failed',
      });
    } finally {
      setAiLoadingMode(null);
    }
  };

  const handleGenerateAiArtBackdropOnly = () => {
    const palettes = [
      { bgStart: '#0A0B0F', bgEnd: '#2A0F1E', glowPrimary: '#E11D48', glowSecondary: '#F59E0B' },
      { bgStart: '#070B19', bgEnd: '#172554', glowPrimary: '#38BDF8', glowSecondary: '#A855F7' },
      { bgStart: '#120C06', bgEnd: '#2E1A08', glowPrimary: '#F59E0B', glowSecondary: '#EF4444' },
      { bgStart: '#090D16', bgEnd: '#1E1B4B', glowPrimary: '#8B5CF6', glowSecondary: '#EC4899' },
    ];
    const pick = palettes[Math.floor(Math.random() * palettes.length)];
    setHero((prev) => ({
      ...prev,
      imageUrl: buildAiCinemaBackdropUrl(pick),
      useCustomHero: true,
    }));
  };

  const handleSaveHero = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const sanitizedHero: HeroBannerConfig = {
        useCustomHero: Boolean(hero.useCustomHero),
        eyebrow: hero.eyebrow.trim().slice(0, 80) || DEFAULT_HERO_BANNER.eyebrow,
        title: hero.title.trim().slice(0, 200) || DEFAULT_HERO_BANNER.title,
        description: hero.description.trim().slice(0, 600),
        imageUrl: hero.imageUrl.trim().slice(0, 250000) || DEFAULT_HERO_BANNER.imageUrl,
        khmerFont: hero.khmerFont || 'Noto Sans Khmer',
        applyFontGlobally: Boolean(hero.applyFontGlobally),
        overlayOpacity: Math.min(95, Math.max(0, Number(hero.overlayOpacity) || 65)),
        eyebrowColor: hero.eyebrowColor || '#fb7185',
        titleColor: hero.titleColor || '#ffffff',
        titleSize: hero.titleSize || 'lg',
      };

      await setDoc(doc(db, 'appSettings', 'config'), {
        ...DEFAULT_APP_SETTINGS,
        ...settings,
        heroBanner: sanitizedHero,
        updatedAt: serverTimestamp(),
      });
      setStatus({ type: 'ok', text: 'បានរក្សាទុកផ្ទាំង Hero និងពុម្ពអក្សរខ្មែររួចរាល់!' });
      onSaved?.();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appSettings/config');
    } finally {
      setSaving(false);
    }
  };

  const previewFontClass = getKhmerFontClass(hero.khmerFont);
  const eyebrowClass = getHeroTextColorClass(hero.eyebrowColor, 'text-rose-400');
  const titleClass = getHeroTextColorClass(hero.titleColor, 'text-white');
  const titleSizeClass = getHeroTitleSizeClass(hero.titleSize);
  const overlayClass = getHeroOverlayClass(hero.overlayOpacity);

  return (
    <div className="space-y-6">
      {/* Live Hero Preview */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-300">
            មើលគំរូផ្ទាល់ (Live Preview · Font: {hero.khmerFont})
          </span>
          <button
            type="button"
            onClick={() => setHero(DEFAULT_HERO_BANNER)}
            className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
          >
            <RotateCcw className="w-3 h-3" />
            <span>ត្រឡប់ទៅលំនាំដើម</span>
          </button>
        </div>

        <div
          className={`relative rounded-2xl overflow-hidden border border-white/15 min-h-[220px] flex items-end ${previewFontClass}`}
        >
          <img
            src={hero.imageUrl || DEFAULT_HERO_BANNER.imageUrl}
            alt="Hero preview"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className={`absolute inset-0 bg-gradient-to-t ${overlayClass}`} />
          <div className="relative z-10 p-6 sm:p-8 max-w-2xl space-y-2">
            <p className={`text-xs font-medium ${eyebrowClass}`}>
              {hero.eyebrow || DEFAULT_HERO_BANNER.eyebrow}
            </p>
            <h2 className={`${titleSizeClass} font-bold leading-snug ${titleClass}`}>
              {hero.title || DEFAULT_HERO_BANNER.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 line-clamp-2 leading-relaxed">
              {hero.description}
            </p>
          </div>
        </div>
      </div>

      {/* Free Unlimited AI Generator Box */}
      <div className="bg-[#1A1D28] border border-amber-400/25 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-300">
            <Sparkles className="w-4 h-4" />
            <h4 className="text-xs font-bold">
              Free Unlimited AI Generator (បង្កើតអក្សរ &amp; រូបភាពផ្ទាល់ដោយឥតគិតថ្លៃ)
            </h4>
          </div>
          <select
            value={aiImageModel}
            onChange={(e) => setAiImageModel(e.target.value as 'flux' | 'turbo')}
            className="px-2.5 py-1 rounded-lg bg-[#12141C] border border-white/10 text-[11px] text-slate-200"
          >
            <option value="flux">Model: Flux Cinema (Free Unlimited)</option>
            <option value="turbo">Model: Turbo Fast (Free Unlimited)</option>
          </select>
        </div>

        <input
          type="text"
          value={aiTopic}
          onChange={(e) => setAiTopic(e.target.value)}
          placeholder="វាយប្រធានបទ ឬរូបភាពដែលចង់បាន (ឧ. រឿងភាគរាជវង្សខ្មែរ, ភ្នំពេញពេលរាត្រី, ថ្ងៃលិចមាត់សមុទ្រ)..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-[#12141C] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
        />

        <div className="grid sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => handleAiGenerateHero(true)}
            disabled={aiLoadingMode !== null}
            className="py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {aiLoadingMode === 'full'
                ? 'កំពុងបង្កើតទាំងអស់...'
                : 'AI បង្កើតអក្សរ + រូបភាព'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleAiGenerateImageOnly}
            disabled={aiLoadingMode !== null}
            className="py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Wand2 className="w-4 h-4" />
            <span>
              {aiLoadingMode === 'image' ? 'កំពុងគូររូបភាព...' : 'AI បង្កើតតែរូបភាពថ្មី'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleAiGenerateHero(false)}
            disabled={aiLoadingMode !== null}
            className="py-2.5 px-3 rounded-xl bg-[#12141C] hover:bg-white/10 border border-white/15 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <Type className="w-4 h-4 text-amber-300" />
            <span>
              {aiLoadingMode === 'text' ? 'កំពុងសរសេរ...' : 'AI សរសេរអក្សរ & Font'}
            </span>
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs ${
            status.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {status.text}
        </div>
      )}

      <form onSubmit={handleSaveHero} className="space-y-6">
        {/* Text Editor */}
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              អក្សរតូចខាងលើ (Eyebrow Label)
            </label>
            <input
              type="text"
              maxLength={80}
              value={hero.eyebrow}
              onChange={(e) => setHero((p) => ({ ...p, eyebrow: e.target.value }))}
              placeholder="Movie Play Drama HD"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
            />
          </div>

          <div className="flex items-end">
            <label className="w-full flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2.5 cursor-pointer">
              <span className="text-xs text-slate-200">
                បង្ហាញផ្ទាំង Hero កែសម្រួលនេះជានិច្ច
              </span>
              <input
                type="checkbox"
                checked={hero.useCustomHero}
                onChange={(e) => setHero((p) => ({ ...p, useCustomHero: e.target.checked }))}
                className="w-4 h-4 accent-rose-500"
              />
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            ចំណងជើងធំ (Hero Title)
          </label>
          <input
            type="text"
            maxLength={200}
            value={hero.title}
            onChange={(e) => setHero((p) => ({ ...p, title: e.target.value }))}
            placeholder="រីករាយទស្សនារឿងភាគ និងវីដេអូគុណភាពខ្ពស់"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            អក្សរពិពណ៌នាខាងក្រោម (Description)
          </label>
          <textarea
            rows={2}
            maxLength={600}
            value={hero.description}
            onChange={(e) => setHero((p) => ({ ...p, description: e.target.value }))}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white focus:outline-none focus:border-rose-500"
          />
        </div>

        {/* Khmer Font Selector Grid (23 Khmer Google Fonts) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-rose-400" />
              <span className="text-sm font-bold text-white">
                ជ្រើសរើសពុម្ពអក្សរខ្មែរ (Khmer Fonts · {KHMER_FONT_OPTIONS.length} ម៉ូត)
              </span>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hero.applyFontGlobally}
                onChange={(e) =>
                  setHero((p) => ({ ...p, applyFontGlobally: e.target.checked }))
                }
                className="w-4 h-4 accent-rose-500"
              />
              <span>ប្រើ Font នេះទូទាំងកម្មវិធី (Global App Font)</span>
            </label>
          </div>

          <div className="max-h-72 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {KHMER_FONT_OPTIONS.map((font) => {
              const selected = hero.khmerFont === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => setHero((p) => ({ ...p, khmerFont: font.id }))}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    selected
                      ? 'bg-rose-600/20 border-rose-500 text-white'
                      : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold truncate">{font.label}</span>
                    {selected && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                  </div>
                  <p className={`text-sm text-white mt-1.5 truncate ${font.cssClass}`}>
                    រីករាយទស្សនារឿងភាគខ្មែរ
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">{font.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Title Size + Colors + Darkness Overlay */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-[#1A1D28] border border-white/10 rounded-xl p-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">ទំហំអក្សរចំណងជើង</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'sm', label: 'តូច' },
                  { id: 'md', label: 'ល្មម' },
                  { id: 'lg', label: 'ធំ' },
                  { id: 'xl', label: 'ធំបំផុត' },
                ] as const
              ).map((sz) => (
                <button
                  key={sz.id}
                  type="button"
                  onClick={() => setHero((p) => ({ ...p, titleSize: sz.id }))}
                  className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    (hero.titleSize || 'lg') === sz.id
                      ? 'bg-rose-600 text-white'
                      : 'bg-[#12141C] text-slate-300 hover:text-white'
                  }`}
                >
                  {sz.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">ពណ៌អក្សរលើ (Eyebrow)</span>
            <div className="flex flex-wrap gap-2">
              {HERO_TEXT_COLORS.map((c) => (
                <button
                  key={`eyebrow-${c.hex}`}
                  type="button"
                  onClick={() => setHero((p) => ({ ...p, eyebrowColor: c.hex }))}
                  title={c.label}
                  className={`w-6 h-6 rounded-full border-2 ${c.swatchClass} ${
                    hero.eyebrowColor.toLowerCase() === c.hex.toLowerCase()
                      ? 'border-white scale-110'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">ពណ៌ចំណងជើង (Title)</span>
            <div className="flex flex-wrap gap-2">
              {HERO_TEXT_COLORS.filter(
                (c) =>
                  c.hex === '#ffffff' ||
                  c.hex === '#fef3c7' ||
                  c.hex === '#fbbf24' ||
                  c.hex === '#38bdf8' ||
                  c.hex === '#fb7185'
              ).map((c) => (
                <button
                  key={`title-${c.hex}`}
                  type="button"
                  onClick={() => setHero((p) => ({ ...p, titleColor: c.hex }))}
                  title={c.label}
                  className={`w-6 h-6 rounded-full border-2 ${c.swatchClass} ${
                    hero.titleColor.toLowerCase() === c.hex.toLowerCase()
                      ? 'border-rose-500 scale-110'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300">កម្រិតស្រមោលងងឹត</span>
              <span className="font-mono text-white">{hero.overlayOpacity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={90}
              step={5}
              value={hero.overlayOpacity}
              onChange={(e) =>
                setHero((p) => ({ ...p, overlayOpacity: Number(e.target.value) }))
              }
              className="w-full accent-rose-500"
            />
          </div>
        </div>

        {/* Hero Background Image Manager */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-rose-400" />
              <span className="text-sm font-bold text-white">រូបភាពផ្ទៃក្រោយ Hero Banner</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1D28] border border-white/15 hover:border-white/30 text-xs font-medium text-white cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-rose-400" />
                <span>Upload រូបភាពពីម៉ាស៊ីន</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadHeroImage}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleGenerateAiArtBackdropOnly}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-300 text-xs font-medium"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>ផ្ទាំងពន្លឺរហ័ស</span>
              </button>
            </div>
          </div>

          <input
            type="text"
            value={hero.imageUrl}
            onChange={(e) => setHero((p) => ({ ...p, imageUrl: e.target.value }))}
            placeholder="ឬបញ្ចូល Image URL សម្រាប់ Hero..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white focus:outline-none focus:border-rose-500"
          />

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
            {HERO_BACKDROP_PRESETS.map((preset) => {
              const active = hero.imageUrl === preset.url;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() =>
                    setHero((p) => ({ ...p, imageUrl: preset.url, useCustomHero: true }))
                  }
                  className={`relative aspect-video rounded-xl overflow-hidden border-2 transition-all ${
                    active ? 'border-rose-500' : 'border-white/10 opacity-75 hover:opacity-100'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-0.5 text-[10px] text-white truncate">
                    {preset.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
        >
          {saving ? 'កំពុងរក្សាទុក...' : 'រក្សាទុកផ្ទាំង Hero និង Font ខ្មែរ (Save Changes)'}
        </button>
      </form>
    </div>
  );
}

interface HeroEditorModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
}

export function HeroEditorModal({ open, onClose, settings }: HeroEditorModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-white">
              កែសម្រួលផ្ទាំង Hero Banner, រូបភាព AI &amp; ពុម្ពអក្សរខ្មែរ
            </h3>
            <p className="text-xs text-slate-400">
              ប្រើ Free Unlimited AI បង្កើតអក្សរ &amp; រូបភាពថ្មី ឬជ្រើស Font ខ្មែរ ២៣ ម៉ូត
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          <HeroEditorPanel settings={settings} onSaved={onClose} />
        </div>
      </div>
    </div>
  );
}
