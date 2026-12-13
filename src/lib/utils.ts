import type {
  AppSettings,
  HeroBannerConfig,
  PaymentRequest,
  ShopProduct,
  UserProfile,
} from '../types/app';

export const CATEGORY_FILTER_OPTIONS = [
  'រឿងទាំងអស់',
  'រឿងមួយចប់',
  'រឿងភាគ',
  'រឿង Manwa',
  'Manga',
  'រឿងនឹងចេញក្នុងពេលឆាប់',
] as const;

export const VIDEO_CATEGORY_OPTIONS = [
  'រឿងមួយចប់',
  'រឿងភាគ',
  'រឿង Manwa',
  'Manga',
  'រឿងនឹងចេញក្នុងពេលឆាប់',
] as const;

export function normalizeVideoCategory(category?: string): string {
  const raw = (category || '').trim();
  if (!raw) return 'រឿងភាគ';
  if (raw === 'រឿងមួយចប់' || raw === 'Movie' || raw === 'Music' || raw === 'Documentary' || raw === 'Entertainment') {
    return 'រឿងមួយចប់';
  }
  if (raw === 'រឿងភាគ' || raw === 'Drama' || raw === 'Series') {
    return 'រឿងភាគ';
  }
  if (raw === 'រឿង Manwa' || raw === 'Manwa' || raw === 'Manhwa' || raw === 'រឿង Manhwa') {
    return 'រឿង Manwa';
  }
  if (raw === 'Manga' || raw === 'រឿង Manga') {
    return 'Manga';
  }
  if (raw === 'រឿងនឹងចេញក្នុងពេលឆាប់' || raw === 'រឿងនិងចេញក្នុងពេលឆាប់' || raw === 'Coming Soon' || raw === 'Upcoming') {
    return 'រឿងនឹងចេញក្នុងពេលឆាប់';
  }
  return raw;
}

export function matchesVideoCategory(videoCategory: string | undefined, selectedFilter: string): boolean {
  if (!selectedFilter || selectedFilter === 'រឿងទាំងអស់' || selectedFilter === 'ទាំងអស់') {
    return true;
  }
  return normalizeVideoCategory(videoCategory) === selectedFilter || videoCategory === selectedFilter;
}

export interface KhmerFontOption {
  id: string;
  label: string;
  description: string;
  cssClass: string;
}

export const KHMER_FONT_OPTIONS: KhmerFontOption[] = [
  { id: 'Noto Sans Khmer', label: 'Noto Sans Khmer', description: 'ស្តង់ដារ ស្អាតច្បាស់គ្រប់ទំហំ', cssClass: 'kh-font-noto' },
  { id: 'Kantumruy Pro', label: 'Kantumruy Pro', description: 'កន្ទុមរុយ ទំនើប ស្រស់ស្អាត', cssClass: 'kh-font-kantumruy' },
  { id: 'Battambang', label: 'Battambang', description: 'បាត់ដំបង ពេញនិយម អានងាយ', cssClass: 'kh-font-battambang' },
  { id: 'Moul', label: 'Moul (អក្សរមូល)', description: 'អក្សរមូល ប្រពៃណី រាជវង្ស', cssClass: 'kh-font-moul' },
  { id: 'Moulpali', label: 'Moulpali (មូលបាលី)', description: 'អក្សរមូលស្លូតទន់ ថ្លៃថ្នូរ', cssClass: 'kh-font-moulpali' },
  { id: 'Koulen', label: 'Koulen (គូលែន)', description: 'អក្សរដិតខ្ពស់ សម្រាប់ Poster រឿង', cssClass: 'kh-font-koulen' },
  { id: 'Bayon', label: 'Bayon (បាយ័ន)', description: 'មុតស្រួច ស័ក្តិសមនឹងចំណងជើងភាពយន្ត', cssClass: 'kh-font-bayon' },
  { id: 'Koh Santepheap', label: 'Koh Santepheap', description: 'ក្រាស់រឹងមាំ ដូចផ្ទាំងផ្សាយធំ', cssClass: 'kh-font-koh' },
  { id: 'Hanuman', label: 'Hanuman (ហនុមាន)', description: 'បុរាណ ទន់ភ្លន់ ថ្លៃថ្នូរ', cssClass: 'kh-font-hanuman' },
  { id: 'Siemreap', label: 'Siemreap (សៀមរាប)', description: 'រៀបរយ ស្អាតបាត ស្រួលអាន', cssClass: 'kh-font-siemreap' },
  { id: 'Chenla', label: 'Chenla (ចេនឡា)', description: 'ស្លូតបូត រ៉ូមែនទិក ទន់ភ្លន់', cssClass: 'kh-font-chenla' },
  { id: 'Nokora', label: 'Nokora (នគរា)', description: 'ទាន់សម័យ ច្នៃប្រឌិត', cssClass: 'kh-font-nokora' },
  { id: 'Dangrek', label: 'Dangrek (ដងរែក)', description: 'កាច់ជ្រុង លេចធ្លោ', cssClass: 'kh-font-dangrek' },
  { id: 'Bokor', label: 'Bokor (បូកគោ)', description: 'អក្សរបុរាណ កាច់ក្បាច់សិល្បៈ', cssClass: 'kh-font-bokor' },
  { id: 'Content', label: 'Content (ខុនថិន)', description: 'ច្បាស់ រលោង ស្រួលអាន', cssClass: 'kh-font-content' },
  { id: 'Fasthand', label: 'Fasthand (អក្សរដៃ)', description: 'អក្សរដៃរ៉ូមែនទិក ស្រទន់', cssClass: 'kh-font-fasthand' },
  { id: 'Freehand', label: 'Freehand (អក្សរដៃសេរី)', description: 'ស្ទីលអក្សរដៃ សម្រាប់រឿងស្នេហា', cssClass: 'kh-font-freehand' },
  { id: 'Khmer', label: 'Khmer (ខ្មែរដើម)', description: 'ទម្រង់ផ្លូវការ ស្អាតរៀបរយ', cssClass: 'kh-font-khmer' },
  { id: 'Metal', label: 'Metal (មេថល)', description: 'មុតជ្រុង ទាន់សម័យ បែបសកម្មភាព', cssClass: 'kh-font-metal' },
  { id: 'Odor Mean Chey', label: 'Odor Mean Chey', description: 'អក្សរប្រពៃណី លេចធ្លោ', cssClass: 'kh-font-odor' },
  { id: 'Preahvihear', label: 'Preahvihear (ព្រះវិហារ)', description: 'ក្បាច់ប្រវត្តិសាស្ត្រ រឿងបុរាណ', cssClass: 'kh-font-preahvihear' },
  { id: 'Suwannaphum', label: 'Suwannaphum', description: 'រឹងមាំ ថ្លៃថ្នូរ ដូចសិលាចារឹក', cssClass: 'kh-font-suwannaphum' },
  { id: 'Taprom', label: 'Taprom (តាព្រហ្ម)', description: 'ស្ទីលអាថ៌កំបាំង ភាពយន្តភ័យរន្ធត់', cssClass: 'kh-font-taprom' },
];

export const HERO_TEXT_COLORS = [
  { hex: '#fb7185', label: 'ផ្កាឈូក (Rose)', textClass: 'text-rose-400', swatchClass: 'bg-rose-400' },
  { hex: '#fbbf24', label: 'មាស (Gold)', textClass: 'text-amber-300', swatchClass: 'bg-amber-300' },
  { hex: '#38bdf8', label: 'ខៀវស្រាល (Sky)', textClass: 'text-sky-400', swatchClass: 'bg-sky-400' },
  { hex: '#34d399', label: 'បៃតង (Emerald)', textClass: 'text-emerald-400', swatchClass: 'bg-emerald-400' },
  { hex: '#c084fc', label: 'ស្វាយ (Purple)', textClass: 'text-purple-400', swatchClass: 'bg-purple-400' },
  { hex: '#ffffff', label: 'ស (White)', textClass: 'text-white', swatchClass: 'bg-white' },
  { hex: '#fef3c7', label: 'ក្រែមមាស (Warm Cream)', textClass: 'text-amber-100', swatchClass: 'bg-amber-100' },
];

export function getKhmerFontClass(fontId?: string): string {
  return KHMER_FONT_OPTIONS.find((f) => f.id === fontId)?.cssClass || 'kh-font-noto';
}

export function getHeroTextColorClass(hex?: string, fallbackClass = 'text-white'): string {
  const match = HERO_TEXT_COLORS.find((c) => c.hex.toLowerCase() === (hex || '').toLowerCase());
  return match ? match.textClass : fallbackClass;
}

export function getHeroOverlayClass(opacity?: number): string {
  const val = typeof opacity === 'number' ? opacity : 65;
  if (val <= 30) return 'from-[#0A0B0F]/85 via-[#0A0B0F]/35 to-black/10';
  if (val <= 55) return 'from-[#0A0B0F]/95 via-[#0A0B0F]/55 to-black/15';
  if (val <= 75) return 'from-[#0A0B0F] via-[#0A0B0F]/70 to-black/25';
  return 'from-[#0A0B0F] via-[#0A0B0F]/85 to-black/45';
}

export function getHeroTitleSizeClass(size?: string): string {
  if (size === 'sm') return 'text-xl sm:text-2xl';
  if (size === 'md') return 'text-2xl sm:text-3xl';
  if (size === 'xl') return 'text-3xl sm:text-5xl';
  return 'text-2xl sm:text-4xl';
}

export function resolvePublicAppOrigin(savedPublicUrl?: string): string {
  const cleaned = (savedPublicUrl || '').trim().replace(/\/+$/, '');
  if (cleaned && /^https?:\/\/[^/\s]+/i.test(cleaned)) {
    // Even if someone accidentally pasted ais-dev-, convert it to ais-pre-
    return cleaned.replace('://ais-dev-', '://ais-pre-');
  }
  const current = window.location.origin.replace(/\/+$/, '');
  if (current.includes('://ais-dev-')) {
    return current.replace('://ais-dev-', '://ais-pre-');
  }
  return current;
}

export async function compressDataUrl(
  dataUrl: string,
  maxWidth = 1200,
  quality = 0.78
): Promise<string> {
  if (dataUrl.startsWith('data:image/svg+xml')) return dataUrl;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image data.'));
    el.src = dataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0, targetW, targetH);
  let compressed = canvas.toDataURL('image/jpeg', quality);
  if (compressed.length > 200_000) {
    compressed = canvas.toDataURL('image/jpeg', 0.58);
  }
  return compressed;
}

export const HERO_BACKDROP_PRESETS = [
  {
    key: 'hero_khmer_cinema',
    label: 'Khmer Lantern Night',
    url: '/src/assets/images/hero_khmer_cinema_1797048301768.jpg',
  },
  {
    key: 'royal_destiny',
    label: 'Royal Palace Drama',
    url: '/src/assets/images/poster_royal_destiny_1797048302684.jpg',
  },
  {
    key: 'city_secrets',
    label: 'Phnom Penh Neon City',
    url: '/src/assets/images/poster_city_secrets_1797048302023.jpg',
  },
  {
    key: 'kampot_sunset',
    label: 'Kampot Golden Sunset',
    url: '/src/assets/images/thumb_kampot_sunset_1797048301670.jpg',
  },
  {
    key: 'tech_studio',
    label: 'Cinema Studio Neon',
    url: '/src/assets/images/thumb_tech_studio_1797048302749.jpg',
  },
];

export const DEFAULT_HERO_BANNER: HeroBannerConfig = {
  useCustomHero: true,
  eyebrow: 'Movie Play Drama HD',
  title: 'រីករាយទស្សនារឿងភាគ និងវីដេអូគុណភាពខ្ពស់',
  description: 'ប្រព័ន្ធផ្សាយវីដេអូសាធារណៈដូច YouTube & DramaBox ជាមួយសមាជិក VIP ប្រចាំខែ។',
  imageUrl: '/src/assets/images/hero_khmer_cinema_1797048301768.jpg',
  khmerFont: 'Noto Sans Khmer',
  applyFontGlobally: false,
  overlayOpacity: 65,
  eyebrowColor: '#fb7185',
  titleColor: '#ffffff',
  titleSize: 'lg',
};

export function buildAiCinemaBackdropUrl(palette: {
  bgStart: string;
  bgEnd: string;
  glowPrimary: string;
  glowSecondary: string;
}): string {
  const safe = (c: string, fb: string) => (/^#[0-9a-fA-F]{3,8}$/.test(c.trim()) ? c.trim() : fb);
  const bgStart = safe(palette.bgStart, '#090B14');
  const bgEnd = safe(palette.bgEnd, '#1B1128');
  const glowA = safe(palette.glowPrimary, '#E11D48');
  const glowB = safe(palette.glowSecondary, '#F59E0B');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 720"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${bgStart}"/><stop offset="100%" stop-color="${bgEnd}"/></linearGradient><radialGradient id="g1" cx="72%" cy="32%" r="55%"><stop offset="0%" stop-color="${glowA}" stop-opacity="0.58"/><stop offset="100%" stop-color="${glowA}" stop-opacity="0"/></radialGradient><radialGradient id="g2" cx="28%" cy="78%" r="48%"><stop offset="0%" stop-color="${glowB}" stop-opacity="0.42"/><stop offset="100%" stop-color="${glowB}" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="720" fill="url(#bg)"/><rect width="1600" height="720" fill="url(#g1)"/><rect width="1600" height="720" fill="url(#g2)"/><g opacity="0.14" stroke="#ffffff" stroke-width="1" fill="none"><circle cx="1160" cy="240" r="190"/><circle cx="1160" cy="240" r="310"/><circle cx="1160" cy="240" r="440"/><path d="M0 540 Q 420 420 820 530 T 1600 470"/></g><g opacity="0.32" fill="${glowB}"><circle cx="960" cy="180" r="4"/><circle cx="1280" cy="140" r="6"/><circle cx="1390" cy="360" r="5"/><circle cx="1050" cy="490" r="3"/><circle cx="620" cy="190" r="3"/></g></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function formatViews(views: number): string {
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K`;
  return String(views);
}

export function formatDateTime(value: unknown): string {
  if (!value) return 'ថ្មីៗនេះ';
  let date: Date | null = null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return 'ថ្មីៗនេះ';
  return date.toLocaleString('km-KH', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null && 'toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

export function isUserVipActive(isVip: boolean, vipExpiresAt: string, nowMs = Date.now()): boolean {
  if (!isVip) return false;
  if (!vipExpiresAt) return true;
  const expiryMs = Date.parse(vipExpiresAt);
  if (Number.isNaN(expiryMs)) return isVip;
  return expiryMs > nowMs;
}

export interface VipCountdownParts {
  status: 'inactive' | 'lifetime' | 'expired' | 'active';
  totalRemainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compactText: string;
  isExpiringSoon: boolean;
}

export function getVipCountdownParts(
  isVip: boolean,
  vipExpiresAt: string,
  nowMs = Date.now()
): VipCountdownParts {
  if (!isVip) {
    return {
      status: 'inactive',
      totalRemainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'Free',
      isExpiringSoon: false,
    };
  }
  if (!vipExpiresAt) {
    return {
      status: 'lifetime',
      totalRemainingMs: Number.MAX_SAFE_INTEGER,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'VIP គ្មានថ្ងៃកំណត់',
      isExpiringSoon: false,
    };
  }

  const expiryMs = Date.parse(vipExpiresAt);
  if (Number.isNaN(expiryMs)) {
    return {
      status: 'lifetime',
      totalRemainingMs: Number.MAX_SAFE_INTEGER,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: 'VIP Active',
      isExpiringSoon: false,
    };
  }

  const diffMs = expiryMs - nowMs;
  if (diffMs <= 0) {
    return {
      status: 'expired',
      totalRemainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compactText: '00:00:00',
      isExpiringSoon: true,
    };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const compactText = days > 0 ? `${days}ថ្ងៃ ${hms}` : hms;

  return {
    status: 'active',
    totalRemainingMs: diffMs,
    days,
    hours,
    minutes,
    seconds,
    compactText,
    isExpiringSoon: diffMs <= 3 * 24 * 60 * 60 * 1000,
  };
}

export function formatVipRemainingLabel(
  isVip: boolean,
  vipExpiresAt: string,
  nowMs = Date.now()
): string {
  const parts = getVipCountdownParts(isVip, vipExpiresAt, nowMs);
  if (parts.status === 'inactive') return 'Free';
  if (parts.status === 'lifetime') return parts.compactText;
  if (parts.status === 'expired') return 'VIP ផុតកំណត់';
  return `នៅសល់ ${parts.compactText}`;
}

export function toDateTimeLocalInput(isoString: string): string {
  const date = isoString ? new Date(isoString) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Compresses an uploaded image file (QR code, Thumbnail, Payment Receipt)
 * to a compact JPEG data URL (< 160 KB) safe for Firestore storage.
 */
export async function compressImageFile(
  file: File,
  maxWidth = 860,
  quality = 0.8
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = dataUrl;
  });

  const scale = img.width > maxWidth ? maxWidth / img.width : 1;
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let compressed = canvas.toDataURL('image/jpeg', quality);
  if (compressed.length > 180_000) {
    compressed = canvas.toDataURL('image/jpeg', 0.6);
  }
  return compressed;
}

export const ADMIN_TELEGRAM_DEFAULT_URL = 'https://t.me/NathebKH';
export const ADMIN_CONTACT_QR_DEFAULT_URL = '/assets/aistudio/IMG_20261212_123657_025_a282a8b1.png';
export const DEFAULT_EXCHANGE_RATE_KHR = 4050;
export const TOPUP_AMOUNT_OPTIONS_USD = [1, 2, 5, 10, 20] as const;

export function getEffectiveExchangeRate(rate?: number): number {
  if (typeof rate === 'number' && Number.isFinite(rate) && rate >= 3500 && rate <= 4500) {
    return Math.round(rate);
  }
  return DEFAULT_EXCHANGE_RATE_KHR;
}

export function convertUsdToKhr(usd: number, rate?: number): number {
  const safeRate = getEffectiveExchangeRate(rate);
  const raw = Math.max(0, Number(usd) || 0) * safeRate;
  return Math.round(raw / 100) * 100;
}

export function convertKhrToUsd(khr: number, rate?: number): number {
  const safeRate = getEffectiveExchangeRate(rate);
  const raw = Math.max(0, Number(khr) || 0) / safeRate;
  return Math.round(raw * 100) / 100;
}

export function formatUsd(usd: number): string {
  return `$${(Number(usd) || 0).toFixed(2)}`;
}

export function formatKhr(khr: number): string {
  return `${Math.round(Number(khr) || 0).toLocaleString()} ៛`;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  vipPriceUsd: 2.99,
  vipPriceKhr: 12000,
  usdToKhrRate: DEFAULT_EXCHANGE_RATE_KHR,
  abaQrUrl: '',
  abaAccountName: 'Movie Play Drama HD',
  abaAccountNumber: '000 123 456',
  acledaQrUrl: '',
  acledaAccountName: 'Movie Play Drama HD',
  acledaAccountNumber: '099 123 456',
  adsEnabled: true,
  adsShowToVip: false,
  adsRecommendApplied: true,
  adsGlobalCooldownSec: 45,
  adsMaxPerPage: 3,
  publicAppUrl: '',
  adminTelegramUrl: ADMIN_TELEGRAM_DEFAULT_URL,
  adminContactQrUrl: ADMIN_CONTACT_QR_DEFAULT_URL,
  shopEnabled: false,
  shopSellerFeeUsd: 0.5,
  shopSellerFeeKhr: 2000,
  shopTitle: 'ហាងលក់អីវ៉ាន់ Movie Play Drama HD',
  shopHeroImageUrl: '',
  shopCustomCategories: [],
  sponsors: [],
  adsNetworks: {
    admob: {
      enabled: true,
      appId: 'ca-app-pub-3940256099942544~3347511713',
      bannerUnitId: 'ca-app-pub-3940256099942544/6300978111',
      interstitialUnitId: 'ca-app-pub-3940256099942544/1033173712',
    },
    adsterra: {
      enabled: true,
      publisherId: 'adsterra-pub-demo',
      bannerScriptKey: '728x90_safe_banner',
      smartLinkUrl: '',
    },
    google_ads: {
      enabled: true,
      publisherClientId: 'ca-pub-0000000000000000',
      displaySlotId: '1234567890',
      inFeedSlotId: '0987654321',
    },
  },
  heroBanner: DEFAULT_HERO_BANNER,
  adsPlacements: [
    {
      id: 'slot_home_top',
      slot: 'home_top_banner',
      label: 'ផ្នែកខាងលើទំព័រដើម (Top Home Banner)',
      enabled: true,
      network: 'google_ads',
      adUnitId: '1234567890',
      customTagOrLink: '',
      cooldownSec: 45,
      skipDelaySec: 0,
      maxWidthPx: 970,
    },
    {
      id: 'slot_feed_mid',
      slot: 'feed_between_rows',
      label: 'ចន្លោះជួរវីដេអូ (Between Feed Rows)',
      enabled: true,
      network: 'adsterra',
      adUnitId: '728x90_safe_banner',
      customTagOrLink: '',
      cooldownSec: 60,
      skipDelaySec: 0,
      maxWidthPx: 728,
    },
    {
      id: 'slot_player_preroll',
      slot: 'player_pre_roll',
      label: 'មុនពេលលេងវីដេអូ (Player Pre-Roll)',
      enabled: false,
      network: 'admob',
      adUnitId: 'ca-app-pub-3940256099942544/1033173712',
      customTagOrLink: '',
      cooldownSec: 90,
      skipDelaySec: 5,
      maxWidthPx: 640,
    },
    {
      id: 'slot_player_below',
      slot: 'player_below',
      label: 'ខាងក្រោមកម្មវិធីចាក់វីដេអូ (Below Video Player)',
      enabled: true,
      network: 'google_ads',
      adUnitId: '0987654321',
      customTagOrLink: '',
      cooldownSec: 45,
      skipDelaySec: 0,
      maxWidthPx: 728,
    },
    {
      id: 'slot_sidebar_next',
      slot: 'sidebar_up_next',
      label: 'របារចំហៀង Up Next (Sidebar Slot)',
      enabled: false,
      network: 'adsterra',
      adUnitId: '300x250_sidebar',
      customTagOrLink: '',
      cooldownSec: 60,
      skipDelaySec: 0,
      maxWidthPx: 320,
    },
    {
      id: 'slot_episode_switch',
      slot: 'episode_switch_interstitial',
      label: 'ពេលប្តូរភាគរឿង (Episode Switch Overlay)',
      enabled: false,
      network: 'admob',
      adUnitId: 'ca-app-pub-3940256099942544/1033173712',
      customTagOrLink: '',
      cooldownSec: 120,
      skipDelaySec: 5,
      maxWidthPx: 540,
    },
    {
      id: 'slot_footer',
      slot: 'footer_banner',
      label: 'បាតទំព័រ (Footer Banner)',
      enabled: false,
      network: 'adsterra',
      adUnitId: '728x90_footer',
      customTagOrLink: '',
      cooldownSec: 60,
      skipDelaySec: 0,
      maxWidthPx: 728,
    },
  ],
};

export const RECOMMENDED_SAFE_PLACEMENTS = DEFAULT_APP_SETTINGS.adsPlacements.map((p) => ({
  ...p,
  enabled:
    p.slot === 'home_top_banner' ||
    p.slot === 'feed_between_rows' ||
    p.slot === 'player_below',
  cooldownSec: Math.max(45, p.cooldownSec),
  skipDelaySec: p.slot.includes('roll') || p.slot.includes('interstitial') ? 5 : 0,
}));

export const SHOP_CATEGORIES = ['ទំនិញទាំងអស់'] as const;

export const SHOP_PRODUCT_CATEGORIES = ['ទំនិញទាំងអស់'] as const;

export const SHOP_HERO_DEFAULT_IMAGE = '/src/assets/images/shop_storefront_hero_1797060246699.jpg';
export const SHOP_PRODUCT_DEFAULT_IMAGE = '/src/assets/images/shop_default_product_1797060246687.jpg';

export const CAMBODIA_PROVINCES = [
  'ភ្នំពេញ (Phnom Penh)',
  'កណ្តាល (Kandal)',
  'សៀមរាប (Siem Reap)',
  'បាត់ដំបង (Battambang)',
  'ព្រះសីហនុ (Preah Sihanouk)',
  'កំពត (Kampot)',
  'កំពង់ចាម (Kampong Cham)',
  'កំពង់ស្ពឺ (Kampong Speu)',
  'កំពង់ធំ (Kampong Thom)',
  'តាកែវ (Takeo)',
  'បន្ទាយមានជ័យ (Banteay Meanchey)',
  'ស្វាយរៀង (Svay Rieng)',
  'ព្រៃវែង (Prey Veng)',
  'កំពង់ឆ្នាំង (Kampong Chhnang)',
  'កោះកុង (Koh Kong)',
  'ក្រចេះ (Kratie)',
  'មណ្ឌលគិរី (Mondulkiri)',
  'ឧត្តរមានជ័យ (Oddar Meanchey)',
  'ប៉ៃលិន (Pailin)',
  'ព្រះវិហារ (Preah Vihear)',
  'ពោធិ៍សាត់ (Pursat)',
  'រតនគិរី (Ratanakiri)',
  'ស្ទឹងត្រែង (Stung Treng)',
  'ត្បូងឃ្មុំ (Tboung Khmum)',
  'កែប (Kep)',
] as const;

export const CAMBODIA_DELIVERY_CARRIERS = [
  {
    id: 'vireak_buntham',
    label: 'វិរៈប៊ុនថាំ (Vireak Buntham)',
    shortLabel: 'វិរៈប៊ុនថាំ',
    addressLabel: 'អាសយដ្ឋានសាខា វិរៈប៊ុនថាំ ឬទីតាំងទទួល *',
    addressPlaceholder:
      'ឧ. សាខាវិរៈប៊ុនថាំ ផ្សារដើមគរ / សាខាស្ទឹងមានជ័យ / ឬសាខាខេត្តសៀមរាប...',
    guideText:
      'ផ្ញើតាម វិរៈប៊ុនថាំ៖ សូមសរសេរឈ្មោះសាខា វិរៈប៊ុនថាំ ដែលជិតអ្នកបំផុត (ឬអាសយដ្ឋានផ្ទះបើដឹកដល់ទីកន្លែង) និងដាក់លេខទូរស័ព្ទរបស់អ្នក។',
  },
  {
    id: 'zto_express',
    label: 'ZTO Express',
    shortLabel: 'ZTO Express',
    addressLabel: 'អាសយដ្ឋានសាខា ZTO Express ឬផ្ទះអ្នកទទួល *',
    addressPlaceholder:
      'ឧ. សាខា ZTO សែនសុខ / សាខា ZTO បាត់ដំបង / ឬផ្ទះលេខ... ផ្លូវ...',
    guideText:
      'ផ្ញើតាម ZTO Express៖ សូមសរសេរឈ្មោះសាខា ZTO Express ជិតលោកអ្នក ឬអាសយដ្ឋានផ្ទះ និងដាក់លេខទូរស័ព្ទអ្នកទទួល។',
  },
  {
    id: 'jt_express',
    label: 'J&T Express',
    shortLabel: 'J&T Express',
    addressLabel: 'អាសយដ្ឋានសាខា J&T Express ឬផ្ទះអ្នកទទួល *',
    addressPlaceholder:
      'ឧ. សាខា J&T ទួលគោក / ឬផ្ទះលេខ... ផ្លូវ... សង្កាត់... ខណ្ឌ...',
    guideText:
      'ផ្ញើតាម J&T Express៖ សូមសរសេរឈ្មោះសាខា J&T ឬអាសយដ្ឋានលម្អិត និងលេខទូរស័ព្ទទាក់ទង។',
  },
  {
    id: 'direct_home',
    label: 'ដឹកដល់ផ្ទះ / កន្លែងធ្វើការ',
    shortLabel: 'ដឹកដល់ផ្ទះ',
    addressLabel: 'អាសយដ្ឋានផ្ទះ ឬកន្លែងធ្វើការ (ផ្ទះលេខ, ផ្លូវ, សង្កាត់, ខណ្ឌ) *',
    addressPlaceholder:
      'ឧ. ផ្ទះលេខ ២៥, ផ្លូវ ២០០៤, សង្កាត់កាកាប, ខណ្ឌពោធិ៍សែនជ័យ...',
    guideText:
      'ដឹកដល់ផ្ទះផ្ទាល់៖ សូមសរសេរផ្ទះលេខ ផ្លូវ សង្កាត់ ខណ្ឌ និងលេខទូរស័ព្ទ ដើម្បីអ្នកដឹកជញ្ជូនជូនដល់មុខផ្ទះ។',
  },
  {
    id: 'other_carrier',
    label: 'ក្រុមហ៊ុនដឹកជញ្ជូនផ្សេងៗ',
    shortLabel: 'ផ្សេងៗ',
    addressLabel: 'អាសយដ្ឋានសាខា ឬទីតាំងទទួលទំនិញ *',
    addressPlaceholder:
      'ឧ. សាខា Capitol / VET / Flash Express / Kerry Express នៅ...',
    guideText:
      'ក្រុមហ៊ុនផ្សេងៗ៖ សូមសរសេរឈ្មោះក្រុមហ៊ុនដឹកជញ្ជូន + សាខា/ទីតាំងទទួល + លេខទូរស័ព្ទអ្នកទទួល។',
  },
] as const;

export type DeliveryCarrierId = (typeof CAMBODIA_DELIVERY_CARRIERS)[number]['id'];

export interface DeliveryAddressDraft {
  carrier?: DeliveryCarrierId;
  customCarrierName?: string;
  label: 'ផ្ទះ' | 'កន្លែងធ្វើការ' | 'ផ្សេងៗ';
  recipientName: string;
  phone: string;
  province: string;
  districtStreet: string;
  landmark: string;
  gpsCoords: string;
}

export function getDeliveryCarrierLabel(
  carrierId?: DeliveryCarrierId,
  customCarrierName?: string
): string {
  if (carrierId === 'other_carrier' && customCarrierName?.trim()) {
    return customCarrierName.trim();
  }
  const found = CAMBODIA_DELIVERY_CARRIERS.find((c) => c.id === carrierId);
  return found ? found.label : 'វិរៈប៊ុនថាំ (Vireak Buntham)';
}

export function formatDeliveryAddressForOrder(draft: DeliveryAddressDraft): string {
  const parts: string[] = [];
  const carrierText = getDeliveryCarrierLabel(draft.carrier, draft.customCarrierName);
  parts.push(`[ដឹកតាម៖ ${carrierText}${draft.label ? ` · ${draft.label}` : ''}]`);

  const locationParts = [draft.districtStreet.trim(), draft.province.trim()].filter(Boolean);
  if (locationParts.length > 0) {
    parts.push(locationParts.join(', '));
  }
  if (draft.phone.trim()) {
    parts.push(`ទូរស័ព្ទ៖ ${draft.phone.trim()}`);
  }
  if (draft.landmark.trim()) {
    parts.push(`ចំណុចសម្គាល់៖ ${draft.landmark.trim()}`);
  }
  if (draft.gpsCoords.trim()) {
    parts.push(`[GPS:${draft.gpsCoords.trim()}]`);
  }
  return parts.join(' · ').slice(0, 400);
}

export function parseDeliveryGpsFromAddress(address: string): {
  cleanAddress: string;
  gpsCoords: string | null;
  mapsUrl: string | null;
} {
  const match = address.match(/\[GPS:([-0-9.]+,[-0-9.]+)\]/);
  if (!match) {
    return { cleanAddress: address, gpsCoords: null, mapsUrl: null };
  }
  const coords = match[1];
  const cleanAddress = address
    .replace(/\s*·?\s*\[GPS:[-0-9.]+,[-0-9.]+\]/g, '')
    .trim();
  return {
    cleanAddress,
    gpsCoords: coords,
    mapsUrl: `https://maps.google.com/?q=${encodeURIComponent(coords)}`,
  };
}

export function isShopSellerPaidActive(
  active?: boolean,
  expiresAt?: string,
  nowMs = Date.now()
): boolean {
  if (!active) return false;
  if (!expiresAt) return true;
  const expiryMs = Date.parse(expiresAt);
  if (Number.isNaN(expiryMs)) return Boolean(active);
  return expiryMs > nowMs;
}

export interface ShopSellerEligibility {
  allowed: boolean;
  tier: 'admin' | 'vip' | 'monthly_fee' | 'none';
  reasonCode:
    | 'admin'
    | 'vip_active'
    | 'seller_fee_active'
    | 'banned'
    | 'blocked_by_admin'
    | 'vip_expired'
    | 'seller_expired'
    | 'not_vip_or_paid';
  vipActive: boolean;
  paidSellerActive: boolean;
  expiresAt: string;
  summaryKhmer: string;
}

export function evaluateShopSellerEligibility(
  user: UserProfile,
  nowMs = Date.now()
): ShopSellerEligibility {
  const vipActive = isUserVipActive(Boolean(user.isVip), user.vipExpiresAt || '', nowMs);
  const paidSellerActive = isShopSellerPaidActive(
    user.shopSellerActive,
    user.shopSellerExpiresAt || '',
    nowMs
  );

  if (user.isBanned) {
    return {
      allowed: false,
      tier: 'none',
      reasonCode: 'banned',
      vipActive,
      paidSellerActive,
      expiresAt: '',
      summaryKhmer: 'គណនីត្រូវបានផ្អាក (Banned) — មិនអនុញ្ញាតឱ្យដាក់លក់ទំនិញទេ។',
    };
  }

  if (user.shopSellerBlocked) {
    return {
      allowed: false,
      tier: 'none',
      reasonCode: 'blocked_by_admin',
      vipActive,
      paidSellerActive,
      expiresAt: '',
      summaryKhmer: 'Admin បានបិទសិទ្ធិដាក់លក់សម្រាប់គណនីនេះជាបណ្តោះអាសន្ន។',
    };
  }

  if (user.role === 'admin') {
    return {
      allowed: true,
      tier: 'admin',
      reasonCode: 'admin',
      vipActive,
      paidSellerActive,
      expiresAt: '',
      summaryKhmer: 'Admin Manager — អនុញ្ញាតឱ្យដាក់លក់ទំនិញពេញសិទ្ធិ។',
    };
  }

  if (vipActive) {
    return {
      allowed: true,
      tier: 'vip',
      reasonCode: 'vip_active',
      vipActive: true,
      paidSellerActive,
      expiresAt: user.vipExpiresAt || '',
      summaryKhmer: 'រកឃើញសមាជិក VIP សកម្ម — អនុញ្ញាតឱ្យដាក់លក់ដោយស្វ័យប្រវត្តិ (មិនបាច់បង់ $0.50/ខែទេ)។',
    };
  }

  if (paidSellerActive) {
    return {
      allowed: true,
      tier: 'monthly_fee',
      reasonCode: 'seller_fee_active',
      vipActive: false,
      paidSellerActive: true,
      expiresAt: user.shopSellerExpiresAt || '',
      summaryKhmer: 'រកឃើញគម្រោងអ្នកលក់ $0.50/ខែ សកម្ម — អនុញ្ញាតឱ្យដាក់លក់ទំនិញ។',
    };
  }

  if (user.isVip && user.vipExpiresAt) {
    return {
      allowed: false,
      tier: 'none',
      reasonCode: 'vip_expired',
      vipActive: false,
      paidSellerActive: false,
      expiresAt: user.vipExpiresAt,
      summaryKhmer: 'សមាជិក VIP បានផុតកំណត់ហើយ — សូមបន្ត VIP ឬបង់ $0.50/ខែ ដើម្បីដាក់លក់ទំនិញ។',
    };
  }

  if (user.shopSellerActive && user.shopSellerExpiresAt) {
    return {
      allowed: false,
      tier: 'none',
      reasonCode: 'seller_expired',
      vipActive: false,
      paidSellerActive: false,
      expiresAt: user.shopSellerExpiresAt,
      summaryKhmer: 'គម្រោងអ្នកលក់ប្រចាំខែបានផុតកំណត់ — សូមបង់ $0.50/ខែ ឬភ្ជាប់ VIP ឡើងវិញ។',
    };
  }

  return {
    allowed: false,
    tier: 'none',
    reasonCode: 'not_vip_or_paid',
    vipActive: false,
    paidSellerActive: false,
    expiresAt: '',
    summaryKhmer: 'រកមិនឃើញសមាជិក VIP ឬគម្រោងអ្នកលក់ទេ — មិនអនុញ្ញាតឱ្យដាក់លក់ (ត្រូវបង់ $0.50/ខែ ឬចូល VIP)។',
  };
}

export type ShopAuditErrorType =
  | 'stale_vip_flag'
  | 'stale_seller_flag'
  | 'unauthorized_active_listings'
  | 'banned_with_privileges'
  | 'vip_paid_duplicate_pending';

export interface ShopAuditIssue {
  id: string;
  user: UserProfile;
  type: ShopAuditErrorType;
  severity: 'high' | 'medium';
  titleKhmer: string;
  detailKhmer: string;
  activeListingsCount: number;
  listingIds: string[];
}

export interface ShopAuditReport {
  scannedAtMs: number;
  vipAllowedUsers: Array<{ user: UserProfile; eligibility: ShopSellerEligibility; activeListings: number }>;
  paidSellerUsers: Array<{ user: UserProfile; eligibility: ShopSellerEligibility; activeListings: number }>;
  noVipUsers: Array<{ user: UserProfile; eligibility: ShopSellerEligibility; activeListings: number }>;
  issues: ShopAuditIssue[];
}

export function auditShopMembersAndListings(
  users: UserProfile[],
  products: ShopProduct[],
  payments: PaymentRequest[],
  nowMs = Date.now()
): ShopAuditReport {
  const vipAllowedUsers: ShopAuditReport['vipAllowedUsers'] = [];
  const paidSellerUsers: ShopAuditReport['paidSellerUsers'] = [];
  const noVipUsers: ShopAuditReport['noVipUsers'] = [];
  const issues: ShopAuditIssue[] = [];

  for (const u of users) {
    const eligibility = evaluateShopSellerEligibility(u, nowMs);
    const activeUserListings = products.filter(
      (p) => p.sellerUid === u.uid && p.status === 'active'
    );
    const activeListings = activeUserListings.length;

    if (eligibility.tier === 'vip' || eligibility.tier === 'admin') {
      vipAllowedUsers.push({ user: u, eligibility, activeListings });
    } else if (eligibility.tier === 'monthly_fee') {
      paidSellerUsers.push({ user: u, eligibility, activeListings });
    } else {
      noVipUsers.push({ user: u, eligibility, activeListings });
    }

    // 1. Stale VIP flag (isVip: true while vipExpiresAt <= now)
    if (u.isVip && u.vipExpiresAt) {
      const expMs = Date.parse(u.vipExpiresAt);
      if (!Number.isNaN(expMs) && expMs <= nowMs) {
        issues.push({
          id: `stale_vip_${u.uid}`,
          user: u,
          type: 'stale_vip_flag',
          severity: 'high',
          titleKhmer: 'គណនី VIP ផុតកំណត់ តែ Database នៅបើកសិទ្ធិ VIP',
          detailKhmer: `${u.displayName} (${u.uniqueUserId}) បានផុតកំណត់ VIP នៅ ${formatDateTime(u.vipExpiresAt)} ប៉ុន្តែ flag isVip នៅ true។`,
          activeListingsCount: activeListings,
          listingIds: activeUserListings.map((p) => p.id),
        });
      }
    }

    // 2. Stale Paid Seller flag
    if (u.shopSellerActive && u.shopSellerExpiresAt) {
      const expMs = Date.parse(u.shopSellerExpiresAt);
      if (!Number.isNaN(expMs) && expMs <= nowMs) {
        issues.push({
          id: `stale_seller_${u.uid}`,
          user: u,
          type: 'stale_seller_flag',
          severity: 'medium',
          titleKhmer: 'គម្រោងអ្នកលក់ $0.50 ផុតកំណត់ តែនៅបើក Flag',
          detailKhmer: `${u.displayName} (${u.uniqueUserId}) បានផុតកំណត់សិទ្ធិអ្នកលក់នៅ ${formatDateTime(u.shopSellerExpiresAt)}។`,
          activeListingsCount: activeListings,
          listingIds: activeUserListings.map((p) => p.id),
        });
      }
    }

    // 3. Unauthorized Active Listings (User is NOT allowed to sell yet still has active products in shop)
    if (!eligibility.allowed && activeListings > 0) {
      issues.push({
        id: `unauth_listings_${u.uid}`,
        user: u,
        type: 'unauthorized_active_listings',
        severity: 'high',
        titleKhmer: 'រកឃើញទំនិញកំពុងដាក់លក់ខុសសិទ្ធិ (គ្មាន VIP ឬអស់សុពលភាព)',
        detailKhmer: `${u.displayName} (${u.uniqueUserId}) មិនមានសិទ្ធិ VIP ឬអ្នកលក់សកម្មទេ តែនៅមានទំនិញ ${activeListings} មុខកំពុងដាក់លក់ជាសាធារណៈ។`,
        activeListingsCount: activeListings,
        listingIds: activeUserListings.map((p) => p.id),
      });
    }

    // 4. Banned user still holding VIP/Seller privileges
    if (u.isBanned && (u.isVip || u.shopSellerActive)) {
      issues.push({
        id: `banned_priv_${u.uid}`,
        user: u,
        type: 'banned_with_privileges',
        severity: 'high',
        titleKhmer: 'គណនីត្រូវបាន Ban តែនៅជាប់សិទ្ធិ VIP/អ្នកលក់',
        detailKhmer: `${u.displayName} (${u.uniqueUserId}) ស្ថិតក្នុងស្ថានភាព Banned ប៉ុន្តែនៅមានសិទ្ធិ VIP ឬអ្នកលក់បើកចោល។`,
        activeListingsCount: activeListings,
        listingIds: activeUserListings.map((p) => p.id),
      });
    }

    // 5. Active VIP user submitted unnecessary $0.50 shop seller payment
    if (eligibility.vipActive) {
      const dupPending = payments.find(
        (p) =>
          p.userUid === u.uid &&
          p.purpose === 'shop_seller' &&
          p.status === 'pending'
      );
      if (dupPending) {
        issues.push({
          id: `vip_dup_${u.uid}`,
          user: u,
          type: 'vip_paid_duplicate_pending',
          severity: 'medium',
          titleKhmer: 'សមាជិក VIP ផ្ញើសំណើបង់ $0.50 ស្ទួន (គួរអនុញ្ញាតស្វ័យប្រវត្តិ)',
          detailKhmer: `${u.displayName} (${u.uniqueUserId}) មាន VIP សកម្មរួចហើយ មិនចាំបាច់បង់ $0.50 ទេ។`,
          activeListingsCount: activeListings,
          listingIds: [],
        });
      }
    }
  }

  return {
    scannedAtMs: nowMs,
    vipAllowedUsers,
    paidSellerUsers,
    noVipUsers,
    issues,
  };
}
