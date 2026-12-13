import type { SponsorOverlayConfig, VideoItem } from '../types/app';

// Discrete 2% Tailwind arbitrary utility maps (no inline styles required; works reliably across browsers with <video> and <iframe>)
export const SPONSOR_LEFT_CLASSES: Record<number, string> = {
  0: 'left-[0%]',
  2: 'left-[2%]',
  4: 'left-[4%]',
  6: 'left-[6%]',
  8: 'left-[8%]',
  10: 'left-[10%]',
  12: 'left-[12%]',
  14: 'left-[14%]',
  16: 'left-[16%]',
  18: 'left-[18%]',
  20: 'left-[20%]',
  22: 'left-[22%]',
  24: 'left-[24%]',
  26: 'left-[26%]',
  28: 'left-[28%]',
  30: 'left-[30%]',
  32: 'left-[32%]',
  34: 'left-[34%]',
  36: 'left-[36%]',
  38: 'left-[38%]',
  40: 'left-[40%]',
  42: 'left-[42%]',
  44: 'left-[44%]',
  46: 'left-[46%]',
  48: 'left-[48%]',
  50: 'left-[50%]',
  52: 'left-[52%]',
  54: 'left-[54%]',
  56: 'left-[56%]',
  58: 'left-[58%]',
  60: 'left-[60%]',
  62: 'left-[62%]',
  64: 'left-[64%]',
  66: 'left-[66%]',
  68: 'left-[68%]',
  70: 'left-[70%]',
  72: 'left-[72%]',
  74: 'left-[74%]',
  76: 'left-[76%]',
  78: 'left-[78%]',
  80: 'left-[80%]',
  82: 'left-[82%]',
  84: 'left-[84%]',
  86: 'left-[86%]',
  88: 'left-[88%]',
  90: 'left-[90%]',
  92: 'left-[92%]',
};

export const SPONSOR_TOP_CLASSES: Record<number, string> = {
  0: 'top-[0%]',
  2: 'top-[2%]',
  4: 'top-[4%]',
  6: 'top-[6%]',
  8: 'top-[8%]',
  10: 'top-[10%]',
  12: 'top-[12%]',
  14: 'top-[14%]',
  16: 'top-[16%]',
  18: 'top-[18%]',
  20: 'top-[20%]',
  22: 'top-[22%]',
  24: 'top-[24%]',
  26: 'top-[26%]',
  28: 'top-[28%]',
  30: 'top-[30%]',
  32: 'top-[32%]',
  34: 'top-[34%]',
  36: 'top-[36%]',
  38: 'top-[38%]',
  40: 'top-[40%]',
  42: 'top-[42%]',
  44: 'top-[44%]',
  46: 'top-[46%]',
  48: 'top-[48%]',
  50: 'top-[50%]',
  52: 'top-[52%]',
  54: 'top-[54%]',
  56: 'top-[56%]',
  58: 'top-[58%]',
  60: 'top-[60%]',
  62: 'top-[62%]',
  64: 'top-[64%]',
  66: 'top-[66%]',
  68: 'top-[68%]',
  70: 'top-[70%]',
  72: 'top-[72%]',
  74: 'top-[74%]',
  76: 'top-[76%]',
  78: 'top-[78%]',
  80: 'top-[80%]',
  82: 'top-[82%]',
  84: 'top-[84%]',
  86: 'top-[86%]',
  88: 'top-[88%]',
  90: 'top-[90%]',
  92: 'top-[92%]',
};

export const SPONSOR_WIDTH_CLASSES: Record<number, string> = {
  8: 'w-[8%]',
  10: 'w-[10%]',
  12: 'w-[12%]',
  14: 'w-[14%]',
  16: 'w-[16%]',
  18: 'w-[18%]',
  20: 'w-[20%]',
  22: 'w-[22%]',
  24: 'w-[24%]',
  26: 'w-[26%]',
  28: 'w-[28%]',
  30: 'w-[30%]',
  32: 'w-[32%]',
  34: 'w-[34%]',
  36: 'w-[36%]',
  38: 'w-[38%]',
  40: 'w-[40%]',
  42: 'w-[42%]',
  44: 'w-[44%]',
  46: 'w-[46%]',
  48: 'w-[48%]',
  50: 'w-[50%]',
  52: 'w-[52%]',
  54: 'w-[54%]',
  56: 'w-[56%]',
  58: 'w-[58%]',
  60: 'w-[60%]',
  62: 'w-[62%]',
  64: 'w-[64%]',
  66: 'w-[66%]',
  68: 'w-[68%]',
  70: 'w-[70%]',
  72: 'w-[72%]',
  74: 'w-[74%]',
  76: 'w-[76%]',
  78: 'w-[78%]',
  80: 'w-[80%]',
  82: 'w-[82%]',
  84: 'w-[84%]',
  86: 'w-[86%]',
  88: 'w-[88%]',
  90: 'w-[90%]',
  92: 'w-[92%]',
  94: 'w-[94%]',
  96: 'w-[96%]',
  98: 'w-[98%]',
  100: 'w-[100%]',
};

export const SPONSOR_HEIGHT_CLASSES: Record<number, string> = {
  8: 'h-[8%]',
  10: 'h-[10%]',
  12: 'h-[12%]',
  14: 'h-[14%]',
  16: 'h-[16%]',
  18: 'h-[18%]',
  20: 'h-[20%]',
  22: 'h-[22%]',
  24: 'h-[24%]',
  26: 'h-[26%]',
  28: 'h-[28%]',
  30: 'h-[30%]',
  32: 'h-[32%]',
  34: 'h-[34%]',
  36: 'h-[36%]',
  38: 'h-[38%]',
  40: 'h-[40%]',
  42: 'h-[42%]',
  44: 'h-[44%]',
  46: 'h-[46%]',
  48: 'h-[48%]',
  50: 'h-[50%]',
  52: 'h-[52%]',
  54: 'h-[54%]',
  56: 'h-[56%]',
  58: 'h-[58%]',
  60: 'h-[60%]',
  62: 'h-[62%]',
  64: 'h-[64%]',
  66: 'h-[66%]',
  68: 'h-[68%]',
  70: 'h-[70%]',
  72: 'h-[72%]',
  74: 'h-[74%]',
  76: 'h-[76%]',
  78: 'h-[78%]',
  80: 'h-[80%]',
  82: 'h-[82%]',
  84: 'h-[84%]',
  86: 'h-[86%]',
  88: 'h-[88%]',
  90: 'h-[90%]',
  92: 'h-[92%]',
  94: 'h-[94%]',
  96: 'h-[96%]',
  98: 'h-[98%]',
  100: 'h-[100%]',
};

export function snapEvenPercent(val: number, min: number, max: number): number {
  const clamped = Math.max(min, Math.min(max, Math.round(val / 2) * 2));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

export function normalizeSponsorGeometry(
  posX: number,
  posY: number,
  widthPercent: number,
  heightPercent: number
): { posX: number; posY: number; widthPercent: number; heightPercent: number } {
  const w = snapEvenPercent(widthPercent, 8, 100);
  const h = snapEvenPercent(heightPercent, 8, 100);
  const maxX = Math.max(0, Math.min(92, 100 - w));
  const maxY = Math.max(0, Math.min(92, 100 - h));
  const x = snapEvenPercent(posX, 0, maxX);
  const y = snapEvenPercent(posY, 0, maxY);
  return { posX: x, posY: y, widthPercent: w, heightPercent: h };
}

export function getSponsorBoxLayoutClasses(sponsor: {
  posX: number;
  posY: number;
  widthPercent: number;
  heightPercent: number;
}): string {
  const g = normalizeSponsorGeometry(
    sponsor.posX,
    sponsor.posY,
    sponsor.widthPercent,
    sponsor.heightPercent
  );
  const lCls = SPONSOR_LEFT_CLASSES[g.posX] || 'left-[66%]';
  const tCls = SPONSOR_TOP_CLASSES[g.posY] || 'top-[64%]';
  const wCls = SPONSOR_WIDTH_CLASSES[g.widthPercent] || 'w-[30%]';
  const hCls = SPONSOR_HEIGHT_CLASSES[g.heightPercent] || 'h-[28%]';
  return `${lCls} ${tCls} ${wCls} ${hCls}`;
}

export interface SponsorPositionPreset {
  id: string;
  label: string;
  posX: number;
  posY: number;
  widthPercent: number;
  heightPercent: number;
}

export const SPONSOR_POSITION_PRESETS: SponsorPositionPreset[] = [
  {
    id: 'top_right_logo',
    label: 'ជ្រុងលើស្តាំ (Logo តូច)',
    posX: 74,
    posY: 4,
    widthPercent: 22,
    heightPercent: 18,
  },
  {
    id: 'bottom_right_card',
    label: 'ជ្រុងក្រោមស្តាំ (Popup)',
    posX: 66,
    posY: 60,
    widthPercent: 30,
    heightPercent: 32,
  },
  {
    id: 'top_left_watermark',
    label: 'ជ្រុងលើឆ្វេង (Watermark)',
    posX: 4,
    posY: 4,
    widthPercent: 22,
    heightPercent: 18,
  },
  {
    id: 'bottom_banner',
    label: 'បាតវីដេអូ (Bottom Banner)',
    posX: 16,
    posY: 76,
    widthPercent: 68,
    heightPercent: 18,
  },
  {
    id: 'center_spotlight',
    label: 'កណ្តាលអេក្រង់ (ស្លាយធំ)',
    posX: 26,
    posY: 22,
    widthPercent: 48,
    heightPercent: 52,
  },
  {
    id: 'side_left_tall',
    label: 'ចំហៀងឆ្វេង (Banner ឈរ)',
    posX: 4,
    posY: 24,
    widthPercent: 24,
    heightPercent: 52,
  },
];

export interface SponsorTimingPreset {
  id: string;
  label: string;
  intervalMinutes: number;
  startDelaySec: number;
  displayDurationSec: number;
  skipAfterSec: number;
}

export const SPONSOR_TIMING_PRESETS: SponsorTimingPreset[] = [
  {
    id: 'short_video',
    label: 'ស្តង់ដារឿងខ្លី (5–15 នាទី) · រាល់ 4 នាទី',
    intervalMinutes: 4,
    startDelaySec: 8,
    displayDurationSec: 12,
    skipAfterSec: 3,
  },
  {
    id: 'series_episode',
    label: 'ស្តង់ដារឿងភាគ (20–45 នាទី) · រាល់ 7 នាទី',
    intervalMinutes: 7,
    startDelaySec: 12,
    displayDurationSec: 15,
    skipAfterSec: 4,
  },
  {
    id: 'long_movie',
    label: 'ស្តង់ដារឿងវែង (60+ នាទី) · រាល់ 12 នាទី',
    intervalMinutes: 12,
    startDelaySec: 18,
    displayDurationSec: 18,
    skipAfterSec: 5,
  },
  {
    id: 'always_pinned',
    label: 'ជាប់លើជ្រុងអេក្រង់រហូត (0 នាទី)',
    intervalMinutes: 0,
    startDelaySec: 2,
    displayDurationSec: 0,
    skipAfterSec: 0,
  },
];

export function parseDurationLabelMinutes(durationLabel: string | undefined): number {
  const raw = (durationLabel || '').trim();
  if (!raw) return 0;
  const parts = raw.split(':').map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) {
    const singleMin = raw.match(/(\d+(?:\.\d+)?)\s*(?:m|min|នាទី)/i);
    return singleMin ? Math.max(1, Math.round(Number(singleMin[1]))) : 0;
  }
  if (parts.length === 3) {
    return Math.max(1, Math.round(parts[0] * 60 + parts[1] + parts[2] / 60));
  }
  if (parts.length === 2) {
    return Math.max(1, Math.round(parts[0] + parts[1] / 60));
  }
  return 0;
}

export function estimatePlaylistAverageMinutes(
  playlistIds: string[],
  videos: VideoItem[]
): number {
  const targetVideos =
    playlistIds.length === 0
      ? videos
      : videos.filter((v) => v.playlistId && playlistIds.includes(v.playlistId));
  const parsed = targetVideos
    .map((v) => parseDurationLabelMinutes(v.durationLabel))
    .filter((m) => m > 0);
  if (parsed.length === 0) return 30;
  const sum = parsed.reduce((acc, n) => acc + n, 0);
  return Math.max(3, Math.round(sum / parsed.length));
}

export function createEmptySponsor(id: string): SponsorOverlayConfig {
  return {
    id,
    name: '',
    enabled: true,
    mediaType: 'image',
    mediaUrl: '',
    clickUrl: '',
    posX: 66,
    posY: 60,
    widthPercent: 30,
    heightPercent: 32,
    intervalMinutes: 7,
    startDelaySec: 12,
    displayDurationSec: 15,
    skipAfterSec: 4,
    showToVip: false,
    targetPlaylistIds: [],
    aiReasonKhmer: '',
  };
}
