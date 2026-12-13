import { useEffect, useRef, useState } from 'react';
import {
  ExternalLink,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getCachedDriveToken } from '../firebase';
import type { ResolvedVideoSource } from '../lib/drive';
import type { VideoItem } from '../types/app';

export type VideoFitMode = 'contain' | 'cover';
export type VideoAspectPreset = 'auto' | '16:9' | '9:16' | '4:3' | '1:1' | 'tall';
export type VideoZoomLevel = 100 | 115 | 135 | 160 | 200;

const ZOOM_STEPS: VideoZoomLevel[] = [100, 115, 135, 160, 200];

const ZOOM_CLASS_MAP: Record<VideoZoomLevel, string> = {
  100: 'scale-100',
  115: 'scale-[1.15]',
  135: 'scale-[1.35]',
  160: 'scale-[1.60]',
  200: 'scale-[2]',
};

interface AutoPlayVideoPlayerProps {
  video: VideoItem;
  resolvedSource: ResolvedVideoSource;
  useDirectPlayer: boolean;
  loop?: boolean;
  onEnded?: () => void;
  unmuteButtonPositionClass?: string;
  showResizeToolbar?: boolean;
  defaultAspect?: VideoAspectPreset;
  isTheaterMode?: boolean;
  onToggleTheaterMode?: () => void;
  children?: React.ReactNode;
}

export function AutoPlayVideoPlayer({
  video,
  resolvedSource,
  useDirectPlayer,
  loop = false,
  onEnded,
  unmuteButtonPositionClass = 'top-3 left-3',
  showResizeToolbar = true,
  defaultAspect = 'auto',
  isTheaterMode = false,
  onToggleTheaterMode,
  children,
}: AutoPlayVideoPlayerProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [streamFailed, setStreamFailed] = useState(false);
  const [privateBlobUrl, setPrivateBlobUrl] = useState<string | null>(null);
  const [loadingPrivateBlob, setLoadingPrivateBlob] = useState(false);
  const [isMutedAutoplay, setIsMutedAutoplay] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);

  // User-adjustable player sizing / zoom / crop-fit state
  const [detectedPortrait, setDetectedPortrait] = useState(false);
  const [aspectPreset, setAspectPreset] = useState<VideoAspectPreset>(defaultAspect);
  const [fitMode, setFitMode] = useState<VideoFitMode>('contain');
  const [zoomLevel, setZoomLevel] = useState<VideoZoomLevel>(100);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Reset state whenever active video changes
  useEffect(() => {
    setStreamFailed(false);
    setLoadingPrivateBlob(false);
    setIsMutedAutoplay(false);
    setNeedsTapToPlay(false);
    setDetectedPortrait(false);
    setAspectPreset(defaultAspect);
    setFitMode('contain');
    setZoomLevel(100);
    setPrivateBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [video.id, resolvedSource.streamUrl, defaultAspect]);

  useEffect(() => {
    return () => {
      if (privateBlobUrl) {
        URL.revokeObjectURL(privateBlobUrl);
      }
    };
  }, [privateBlobUrl]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const effectiveStreamUrl = privateBlobUrl
    ? privateBlobUrl
    : !streamFailed && (useDirectPlayer || Boolean(resolvedSource.streamUrl))
    ? resolvedSource.streamUrl || video.driveUrl
    : null;

  const attemptAutoPlay = async () => {
    const el = videoRef.current;
    if (!el) return;
    try {
      el.muted = false;
      await el.play();
      setIsMutedAutoplay(false);
      setNeedsTapToPlay(false);
    } catch {
      try {
        el.muted = true;
        await el.play();
        setIsMutedAutoplay(true);
        setNeedsTapToPlay(false);
      } catch {
        setNeedsTapToPlay(true);
      }
    }
  };

  useEffect(() => {
    if (!effectiveStreamUrl) return;
    const timer = window.setTimeout(() => {
      void attemptAutoPlay();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [video.id, effectiveStreamUrl]);

  const handleStreamError = async () => {
    if (
      !privateBlobUrl &&
      !loadingPrivateBlob &&
      resolvedSource.provider === 'google_drive' &&
      resolvedSource.driveFileId
    ) {
      const token = getCachedDriveToken();
      if (token) {
        setLoadingPrivateBlob(true);
        try {
          const mediaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
              resolvedSource.driveFileId
            )}?alt=media`,
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
          if (mediaRes.ok) {
            const blob = await mediaRes.blob();
            if (blob.size > 0 && !blob.type.includes('text/html')) {
              const objUrl = URL.createObjectURL(blob);
              setPrivateBlobUrl(objUrl);
              setLoadingPrivateBlob(false);
              return;
            }
          }
        } catch {
          // Fall through to iframe fallback
        } finally {
          setLoadingPrivateBlob(false);
        }
      }
    }

    if (resolvedSource.embedUrl) {
      setStreamFailed(true);
    }
  };

  const handleUnmute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    el.volume = 1;
    void el.play().catch(() => {
      // ignore
    });
    setIsMutedAutoplay(false);
    setNeedsTapToPlay(false);
  };

  const handleToggleFullscreen = async () => {
    const container = stageRef.current;
    const vid = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        return;
      }
      if (container && container.requestFullscreen) {
        await container.requestFullscreen();
        return;
      }
      if (vid && typeof vid.webkitEnterFullscreen === 'function') {
        vid.webkitEnterFullscreen();
      }
    } catch {
      if (vid && typeof vid.webkitEnterFullscreen === 'function') {
        try {
          vid.webkitEnterFullscreen();
        } catch {
          // ignore
        }
      }
    }
  };

  const stepZoom = (delta: 1 | -1) => {
    const idx = ZOOM_STEPS.indexOf(zoomLevel);
    const nextIdx = Math.max(0, Math.min(ZOOM_STEPS.length - 1, idx + delta));
    setZoomLevel(ZOOM_STEPS[nextIdx]);
  };

  const resolveStageAspectClass = () => {
    if (isFullscreen) return 'w-full h-full';
    if (aspectPreset === '9:16') {
      return 'aspect-[9/16] w-full max-w-[440px] max-h-[78vh] mx-auto';
    }
    if (aspectPreset === 'tall') {
      return 'h-[66vh] sm:h-[75vh] w-full';
    }
    if (aspectPreset === '4:3') {
      return 'aspect-[4/3] w-full max-h-[78vh] mx-auto';
    }
    if (aspectPreset === '1:1') {
      return 'aspect-square w-full max-w-[540px] max-h-[76vh] mx-auto';
    }
    if (aspectPreset === '16:9') {
      return 'aspect-video w-full';
    }
    // 'auto' mode: automatically give portrait videos tall vertical room, and landscape videos 16:9
    if (detectedPortrait) {
      return 'aspect-[9/16] w-full max-w-[440px] max-h-[78vh] mx-auto';
    }
    return isTheaterMode
      ? 'aspect-video w-full max-h-[80vh]'
      : 'aspect-[4/3] sm:aspect-video w-full';
  };

  const zoomClass = ZOOM_CLASS_MAP[zoomLevel];
  const fitClass = fitMode === 'cover' ? 'object-cover' : 'object-contain';

  return (
    <div className="space-y-2">
      <div
        ref={stageRef}
        className={`relative overflow-hidden bg-black sm:rounded-2xl border-y sm:border border-white/10 ${resolveStageAspectClass()}`}
      >
        {loadingPrivateBlob ? (
          <div className="w-full h-full flex items-center justify-center bg-black">
            <p className="text-xs text-slate-300">កំពុងដំណើរការវីដេអូ...</p>
          </div>
        ) : effectiveStreamUrl ? (
          <div className="relative w-full h-full overflow-hidden bg-black">
            <video
              ref={videoRef}
              key={`${video.id}_${effectiveStreamUrl}`}
              src={effectiveStreamUrl}
              poster={video.thumbnailUrl || undefined}
              controls
              autoPlay
              playsInline
              preload="auto"
              loop={loop}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (el.videoWidth > 0 && el.videoHeight > 0) {
                  setDetectedPortrait(el.videoHeight > el.videoWidth);
                }
              }}
              onCanPlay={() => {
                if (videoRef.current && videoRef.current.paused) {
                  void attemptAutoPlay();
                }
              }}
              onEnded={onEnded}
              onError={() => {
                void handleStreamError();
              }}
              className={`w-full h-full bg-black transition-transform duration-200 origin-center ${fitClass} ${zoomClass}`}
            />

            {isMutedAutoplay && (
              <button
                type="button"
                onClick={handleUnmute}
                className={`absolute ${unmuteButtonPositionClass} z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 backdrop-blur border border-white/20 text-xs font-semibold text-white transition-colors`}
              >
                <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                <span>ចុចបើកសំឡេង</span>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              </button>
            )}

            {needsTapToPlay && (
              <button
                type="button"
                onClick={() => void attemptAutoPlay()}
                className="absolute inset-0 z-20 flex items-center justify-center bg-black/45"
              >
                <span className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold shadow-xl">
                  <Play className="w-5 h-5 fill-current" />
                  <span>ចុចដើម្បីចាក់វីដេអូ</span>
                </span>
              </button>
            )}
          </div>
        ) : resolvedSource.embedUrl ? (
          <div className="relative w-full h-full overflow-hidden bg-black">
            <iframe
              key={`${video.id}_${resolvedSource.embedUrl}`}
              src={resolvedSource.embedUrl}
              title={video.title}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              className={`w-full h-full border-0 bg-black transition-transform duration-200 origin-center ${zoomClass}`}
            />
          </div>
        ) : (
          <div className="relative w-full h-full flex items-center justify-center p-6 bg-[#0B0D14]">
            {video.thumbnailUrl && (
              <img
                src={video.thumbnailUrl}
                alt={video.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-30 blur-sm"
              />
            )}
            <div className="relative z-10 max-w-md text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center mx-auto">
                <Play className="w-7 h-7 text-rose-400" />
              </div>
              <h3 className="text-lg font-bold text-white">វីដេអូត្រៀមរួចរាល់</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                ប្រសិន video មិនដើរសូមចុចត្រង់កន្លែងនេះ
              </p>
              <a
                href={video.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm transition-colors"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Watch</span>
              </a>
            </div>
          </div>
        )}

        {/* Sponsor Overlays / Custom Stage Badges */}
        {children}
      </div>

      {/* Ready-made User Video Resize / Zoom / Fit / Fullscreen Controls */}
      {showResizeToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 sm:rounded-xl bg-[#12141C] border border-white/10 text-[11px]">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 sm:pb-0">
            <span className="text-slate-400 font-medium mr-1 shrink-0">ទំហំអេក្រង់៖</span>
            {(
              [
                { id: 'auto', label: 'ស្វ័យប្រវត្តិ' },
                { id: '16:9', label: '16:9' },
                { id: '9:16', label: '9:16 បញ្ឈរ' },
                { id: 'tall', label: 'ពេញខ្ពស់' },
                { id: '4:3', label: '4:3' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAspectPreset(opt.id)}
                className={`px-2 py-1 rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors ${
                  aspectPreset === opt.id
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}

            {effectiveStreamUrl && (
              <button
                type="button"
                onClick={() => setFitMode((m) => (m === 'contain' ? 'cover' : 'contain'))}
                className={`px-2 py-1 rounded-lg border font-medium whitespace-nowrap shrink-0 transition-colors ${
                  fitMode === 'cover'
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                {fitMode === 'cover' ? 'ពេញប្រអប់ (Fill)' : 'សមល្មម (Fit)'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 ml-auto shrink-0">
            <button
              type="button"
              disabled={zoomLevel <= 100}
              onClick={() => stepZoom(-1)}
              aria-label="Zoom out video"
              className="p-1.5 rounded-lg bg-[#1A1D28] border border-white/10 text-slate-200 hover:text-white disabled:opacity-40"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-slate-200 w-9 text-center">{zoomLevel}%</span>
            <button
              type="button"
              disabled={zoomLevel >= 200}
              onClick={() => stepZoom(1)}
              aria-label="Zoom in video"
              className="p-1.5 rounded-lg bg-[#1A1D28] border border-white/10 text-slate-200 hover:text-white disabled:opacity-40"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            {(aspectPreset !== defaultAspect || fitMode !== 'contain' || zoomLevel !== 100) && (
              <button
                type="button"
                onClick={() => {
                  setAspectPreset(defaultAspect);
                  setFitMode('contain');
                  setZoomLevel(100);
                }}
                title="កំណត់ទំហំដើមវិញ"
                className="p-1.5 rounded-lg bg-[#1A1D28] border border-white/10 text-slate-300 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            {onToggleTheaterMode && (
              <button
                type="button"
                onClick={onToggleTheaterMode}
                className={`hidden lg:inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border font-medium transition-colors ${
                  isTheaterMode
                    ? 'bg-sky-600/25 border-sky-500 text-sky-300'
                    : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:text-white'
                }`}
              >
                <span>{isTheaterMode ? 'បង្រួម' : 'ពង្រីកធំ'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-rose-200 font-semibold"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>{isFullscreen ? 'បង្រួម' : 'ពេញអេក្រង់'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
