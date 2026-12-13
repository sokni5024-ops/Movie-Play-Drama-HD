import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Film, X } from 'lucide-react';
import { resolveVideoSource } from '../lib/drive';
import { getSponsorBoxLayoutClasses } from '../lib/sponsorLayout';
import type { SponsorOverlayConfig } from '../types/app';

interface VideoSponsorOverlayProps {
  videoId: string;
  playlistId: string;
  sponsors: SponsorOverlayConfig[];
  isUserVip: boolean;
  isAdmin: boolean;
  isActivePlayback: boolean;
}

interface ActiveSponsorView {
  sponsor: SponsorOverlayConfig;
  cycleKey: number;
  secondsShownInCycle: number;
}

export function VideoSponsorOverlay({
  videoId,
  playlistId,
  sponsors,
  isUserVip,
  isAdmin,
  isActivePlayback,
}: VideoSponsorOverlayProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [dismissedCycle, setDismissedCycle] = useState<Record<string, number>>({});

  // Reset watch clock and cycle dismissals when switching episode/video
  useEffect(() => {
    setElapsedSec(0);
    setDismissedCycle({});
  }, [videoId]);

  // 1-second playback watch timer
  useEffect(() => {
    if (!isActivePlayback) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isActivePlayback, videoId]);

  const matchingSponsors = useMemo(() => {
    return (Array.isArray(sponsors) ? sponsors : []).filter((sp) => {
      if (!sp.enabled || !sp.mediaUrl?.trim()) return false;
      if (isUserVip && !sp.showToVip && !isAdmin) return false;
      const targets = Array.isArray(sp.targetPlaylistIds) ? sp.targetPlaylistIds : [];
      if (targets.length === 0) return true;
      return Boolean(playlistId) && targets.includes(playlistId);
    });
  }, [sponsors, playlistId, isUserVip, isAdmin]);

  const activeItems = useMemo(() => {
    if (!isActivePlayback || matchingSponsors.length === 0) return [];
    const results: ActiveSponsorView[] = [];
    let hasTimedPopup = false;

    for (const sp of matchingSponsors) {
      const startDelay = Math.max(0, Number(sp.startDelaySec) || 0);
      if (elapsedSec < startDelay) continue;

      const intervalMin = Math.max(0, Number(sp.intervalMinutes) || 0);
      const displaySec = Math.max(0, Number(sp.displayDurationSec) || 0);

      if (intervalMin === 0) {
        // Continuous / pinned watermark mode
        const shownSec = elapsedSec - startDelay;
        if (displaySec > 0 && shownSec >= displaySec) continue;
        if (dismissedCycle[sp.id] === 0) continue;
        results.push({
          sponsor: sp,
          cycleKey: 0,
          secondsShownInCycle: shownSec,
        });
      } else {
        // Repeating periodic popup mode
        const periodSec = Math.max(30, intervalMin * 60);
        const rel = elapsedSec - startDelay;
        const cycleIdx = Math.floor(rel / periodSec);
        const inCycleSec = rel % periodSec;
        const windowSec = displaySec > 0 ? Math.min(displaySec, periodSec) : 15;

        if (inCycleSec >= windowSec) continue;
        if (dismissedCycle[sp.id] === cycleIdx) continue;
        // Show at most one timed popup simultaneously so the viewer isn't overwhelmed
        if (hasTimedPopup) continue;
        hasTimedPopup = true;

        results.push({
          sponsor: sp,
          cycleKey: cycleIdx,
          secondsShownInCycle: inCycleSec,
        });
      }
    }

    return results;
  }, [isActivePlayback, matchingSponsors, elapsedSec, dismissedCycle]);

  if (activeItems.length === 0) return null;

  return (
    <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
      {activeItems.map(({ sponsor, cycleKey, secondsShownInCycle }) => {
        const layoutClasses = getSponsorBoxLayoutClasses(sponsor);
        const skipAfter = Math.max(0, Number(sponsor.skipAfterSec) || 0);
        const canSkip = secondsShownInCycle >= skipAfter;
        const remainingSkip = Math.max(0, skipAfter - secondsShownInCycle);
        const resolvedVideo =
          sponsor.mediaType === 'video' ? resolveVideoSource(sponsor.mediaUrl) : null;

        return (
          <div
            key={sponsor.id}
            className={`absolute ${layoutClasses} pointer-events-auto rounded-xl overflow-hidden border border-amber-400/50 bg-black/85 shadow-2xl shadow-black/80 backdrop-blur-sm group`}
          >
            {/* Media Content */}
            {sponsor.mediaType === 'image' ? (
              sponsor.clickUrl ? (
                <a
                  href={sponsor.clickUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full h-full"
                  title={sponsor.name}
                >
                  <img
                    src={sponsor.mediaUrl}
                    alt={sponsor.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </a>
              ) : (
                <img
                  src={sponsor.mediaUrl}
                  alt={sponsor.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )
            ) : resolvedVideo?.provider === 'direct_mp4' ? (
              <video
                src={sponsor.mediaUrl}
                autoPlay
                muted
                loop
                playsInline
                controls
                className="w-full h-full object-cover bg-black"
              />
            ) : resolvedVideo?.embedUrl ? (
              <iframe
                src={resolvedVideo.embedUrl}
                title={sponsor.name}
                allow="autoplay; fullscreen; encrypted-media"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : (
              <a
                href={sponsor.clickUrl || sponsor.mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-gradient-to-br from-amber-950/60 to-black"
              >
                <Film className="w-5 h-5 text-amber-300" />
                <span className="text-[11px] font-bold text-white mt-1 line-clamp-1">
                  {sponsor.name}
                </span>
              </a>
            )}

            {/* Sponsor Tag */}
            <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] font-bold text-amber-300 pointer-events-none">
              Sponsor · {sponsor.name}
            </div>

            {/* Close / Skip Countdown Button */}
            <button
              type="button"
              disabled={!canSkip}
              onClick={() =>
                setDismissedCycle((prev) => ({
                  ...prev,
                  [sponsor.id]: cycleKey,
                }))
              }
              title={canSkip ? 'បិទ Sponsor' : `រង់ចាំ ${remainingSkip} វិនាទី`}
              className={`absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                canSkip
                  ? 'bg-black/80 hover:bg-rose-600 text-white border border-white/20 cursor-pointer'
                  : 'bg-black/70 text-slate-300 border border-white/10 cursor-not-allowed'
              }`}
            >
              {canSkip ? (
                <X className="w-3 h-3" />
              ) : (
                <span>រំលង {remainingSkip}s</span>
              )}
            </button>

            {/* Optional CTA Link Chip for Video Sponsors or Clickable Banner */}
            {sponsor.clickUrl && (
              <a
                href={sponsor.clickUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold shadow"
              >
                <span>មើលបន្ថែម</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            )}
          </div>
        );
      })}
    </div>
  );
}
