import { useEffect, useState } from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import type { AdSlotId, AppSettings } from '../types/app';

interface AdSlotRendererProps {
  slot: AdSlotId;
  settings: AppSettings;
  isUserVip: boolean;
  onDismissInterstitial?: () => void;
}

const NETWORK_LABEL: Record<string, string> = {
  admob: 'Google AdMob',
  adsterra: 'Adsterra Network',
  google_ads: 'Google Ads',
};

export function AdSlotRenderer({
  slot,
  settings,
  isUserVip,
  onDismissInterstitial,
}: AdSlotRendererProps) {
  const [countdown, setCountdown] = useState<number>(0);

  const placement = settings.adsPlacements.find((p) => p.slot === slot);

  // Check network activation & global rules
  const networkEnabled = placement ? settings.adsNetworks[placement.network]?.enabled : false;
  const shouldRender =
    Boolean(settings.adsEnabled) &&
    Boolean(placement?.enabled) &&
    Boolean(networkEnabled) &&
    (!isUserVip || settings.adsShowToVip);

  useEffect(() => {
    if (!shouldRender || !placement) return;
    if (placement.skipDelaySec > 0) {
      setCountdown(placement.skipDelaySec);
      const timer = window.setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            window.clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => window.clearInterval(timer);
    }
    setCountdown(0);
  }, [shouldRender, placement?.id, placement?.skipDelaySec]);

  if (!shouldRender || !placement) return null;

  const isOverlay = slot === 'player_pre_roll' || slot === 'episode_switch_interstitial';
  const networkTitle = NETWORK_LABEL[placement.network] || placement.network;
  const smartLink =
    placement.customTagOrLink ||
    (placement.network === 'adsterra' ? settings.adsNetworks.adsterra.smartLinkUrl : '');

  if (isOverlay) {
    return (
      <div className="bg-[#12141C] border border-amber-500/25 rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-4 min-h-[240px]">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-amber-400" />
          <span>Sponsored · {networkTitle}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{placement.adUnitId || 'UNIT-AUTO'}</span>
        </div>

        <div className="max-w-md space-y-2">
          <h4 className="text-base font-semibold text-white">
            ពាណិជ្ជកម្មគាំទ្រការទស្សនាឥតគិតថ្លៃ ({networkTitle})
          </h4>
          <p className="text-xs text-slate-400 leading-relaxed">
            រក្សាស្តង់ដាសុវត្ថិភាពមិនរំខាន ({placement.cooldownSec}s cooldown) · ចូលរួម VIP ដើម្បីទស្សនាគ្មានពាណិជ្ជកម្ម។
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {smartLink && (
            <a
              href={smartLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors"
            >
              <span>មើលព័ត៌មានបន្ថែម</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          {onDismissInterstitial && (
            <button
              type="button"
              disabled={countdown > 0}
              onClick={onDismissInterstitial}
              className="px-4 py-2 rounded-lg bg-rose-600 disabled:bg-slate-800 disabled:text-slate-400 hover:bg-rose-500 text-xs font-semibold text-white transition-colors tabular-nums"
            >
              {countdown > 0 ? `រំលងក្នុង ${countdown} វិនាទី` : 'បន្តទស្សនាវីដេអូ'}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="w-full mx-auto bg-[#12141C] border border-white/10 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      style={{ maxWidth: placement.maxWidthPx ? `${placement.maxWidthPx}px` : '100%' }}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-amber-400">Ad</span>
          <span aria-hidden="true">·</span>
          <span>{networkTitle}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono truncate">{placement.adUnitId || 'DEFAULT_SLOT'}</span>
        </div>
        <p className="text-xs text-slate-300 mt-1 truncate">
          {placement.label} — Safe standard container ({placement.cooldownSec}s interval)
        </p>
      </div>

      {smartLink ? (
        <a
          href={smartLink}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white shrink-0 whitespace-nowrap transition-colors"
        >
          <span>Open</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      ) : (
        <span className="text-xs font-mono text-slate-500 shrink-0 whitespace-nowrap">
          {placement.maxWidthPx}px Safe
        </span>
      )}
    </div>
  );
}
