import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crop, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface CropPresetOption {
  id: '16:9' | '9:16' | '3:4' | '1:1' | '4:3' | 'free';
  label: string;
  subLabel: string;
  ratio: number | null; // width / height, null = original image ratio
}

export const CROP_PRESETS: CropPresetOption[] = [
  { id: '16:9', label: '16:9', subLabel: 'YouTube / វីដេអូ', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', subLabel: 'Shorts / បញ្ឈរ', ratio: 9 / 16 },
  { id: '3:4', label: '3:4', subLabel: 'Poster រឿងភាគ', ratio: 3 / 4 },
  { id: '1:1', label: '1:1', subLabel: 'ការ៉េ Square', ratio: 1 },
  { id: '4:3', label: '4:3', subLabel: 'ស្តង់ដា Classic', ratio: 4 / 3 },
  { id: 'free', label: 'ទំហំដើម', subLabel: 'Original Ratio', ratio: null },
];

interface ThumbnailCropModalProps {
  imageSrc: string;
  initialPresetId?: CropPresetOption['id'];
  title?: string;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void;
}

export function ThumbnailCropModal({
  imageSrc,
  initialPresetId = '16:9',
  title = 'កាត់ទំហំរូបភាព Thumbnail (Crop)',
  onCancel,
  onApply,
}: ThumbnailCropModalProps) {
  const [presetId, setPresetId] = useState<CropPresetOption['id']>(initialPresetId);
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0); // normalized -1..1
  const [offsetY, setOffsetY] = useState(0); // normalized -1..1
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [applying, setApplying] = useState(false);

  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
  });

  useEffect(() => {
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setLoadError(false);
    setNaturalSize(null);
    loadedImgRef.current = null;

    const img = new Image();
    if (!imageSrc.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        loadedImgRef.current = img;
        setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      } else {
        setLoadError(true);
      }
    };
    img.onerror = () => {
      setLoadError(true);
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const activePreset = useMemo(
    () => CROP_PRESETS.find((p) => p.id === presetId) || CROP_PRESETS[0],
    [presetId]
  );

  const targetRatio = useMemo(() => {
    if (activePreset.ratio !== null) return activePreset.ratio;
    if (naturalSize && naturalSize.h > 0) return naturalSize.w / naturalSize.h;
    return 16 / 9;
  }, [activePreset.ratio, naturalSize]);

  const frameDimensions = useMemo(() => {
    const maxW = 340;
    const maxH = 300;
    let w = maxW;
    let h = w / targetRatio;
    if (h > maxH) {
      h = maxH;
      w = h * targetRatio;
    }
    return {
      width: Math.max(120, Math.round(w)),
      height: Math.max(120, Math.round(h)),
    };
  }, [targetRatio]);

  const previewLayout = useMemo(() => {
    if (!naturalSize) {
      return { maxPanX: 0, maxPanY: 0 };
    }
    const imgRatio = naturalSize.w / naturalSize.h;
    let baseW: number;
    let baseH: number;
    if (imgRatio > targetRatio) {
      baseH = frameDimensions.height;
      baseW = baseH * imgRatio;
    } else {
      baseW = frameDimensions.width;
      baseH = baseW / imgRatio;
    }
    const drawW = baseW * zoom;
    const drawH = baseH * zoom;
    return {
      maxPanX: Math.max(0, (drawW - frameDimensions.width) / 2),
      maxPanY: Math.max(0, (drawH - frameDimensions.height) / 2),
    };
  }, [naturalSize, frameDimensions, targetRatio, zoom]);

  // Draw crisp live crop preview onto canvas
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img || !naturalSize) return;

    const { width, height } = frameDimensions;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const natW = naturalSize.w;
    const natH = naturalSize.h;
    const imgRatio = natW / natH;

    let cropW: number;
    let cropH: number;
    if (imgRatio > targetRatio) {
      cropH = natH / zoom;
      cropW = cropH * targetRatio;
    } else {
      cropW = natW / zoom;
      cropH = cropW / targetRatio;
    }

    const slackX = Math.max(0, natW - cropW);
    const slackY = Math.max(0, natH - cropH);
    const sx = Math.max(0, Math.min(slackX, slackX / 2 - (offsetX * slackX) / 2));
    const sy = Math.max(0, Math.min(slackY, slackY / 2 - (offsetY * slackY) / 2));

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, width, height);

    // Subtle rule-of-thirds guide lines
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(width / 3, 0);
    ctx.lineTo(width / 3, height);
    ctx.moveTo((width * 2) / 3, 0);
    ctx.lineTo((width * 2) / 3, height);
    ctx.moveTo(0, height / 3);
    ctx.lineTo(width, height / 3);
    ctx.moveTo(0, (height * 2) / 3);
    ctx.lineTo(width, (height * 2) / 3);
    ctx.stroke();
  }, [naturalSize, frameDimensions, targetRatio, zoom, offsetX, offsetY]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offsetX,
      origOffsetY: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX =
      previewLayout.maxPanX > 0
        ? Math.max(-1, Math.min(1, dragRef.current.origOffsetX + dx / previewLayout.maxPanX))
        : 0;
    const nextY =
      previewLayout.maxPanY > 0
        ? Math.max(-1, Math.min(1, dragRef.current.origOffsetY + dy / previewLayout.maxPanY))
        : 0;
    setOffsetX(nextX);
    setOffsetY(nextY);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleApplyCrop = async () => {
    const img = loadedImgRef.current;
    if (!img || !naturalSize) return;
    setApplying(true);
    try {
      const natW = naturalSize.w;
      const natH = naturalSize.h;
      const imgRatio = natW / natH;

      let cropW: number;
      let cropH: number;
      if (imgRatio > targetRatio) {
        cropH = natH / zoom;
        cropW = cropH * targetRatio;
      } else {
        cropW = natW / zoom;
        cropH = cropW / targetRatio;
      }

      const slackX = Math.max(0, natW - cropW);
      const slackY = Math.max(0, natH - cropH);
      const sx = Math.max(0, Math.min(slackX, slackX / 2 - (offsetX * slackX) / 2));
      const sy = Math.max(0, Math.min(slackY, slackY / 2 - (offsetY * slackY) / 2));

      const maxEdge = 1080;
      let outW: number;
      let outH: number;
      if (targetRatio >= 1) {
        outW = Math.min(maxEdge, Math.max(640, Math.round(cropW)));
        outH = Math.round(outW / targetRatio);
      } else {
        outH = Math.min(maxEdge, Math.max(640, Math.round(cropH)));
        outW = Math.round(outH * targetRatio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);

      let quality = 0.86;
      let dataUrl = canvas.toDataURL('image/jpeg', quality);
      while (dataUrl.length > 185000 && quality > 0.45) {
        quality -= 0.1;
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      onApply(dataUrl);
    } catch {
      setLoadError(true);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#12141C] border border-white/15 rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Crop className="w-4 h-4 text-rose-400" />
            <h3 className="text-sm font-bold text-white">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close crop modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-slate-400">
              ជ្រើសរើសទំហំ Crop មានស្រាប់៖
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {CROP_PRESETS.map((preset) => {
                const active = preset.id === presetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setPresetId(preset.id);
                      setOffsetX(0);
                      setOffsetY(0);
                    }}
                    className={`px-2 py-2 rounded-xl border text-center transition-colors ${
                      active
                        ? 'bg-rose-600/20 border-rose-500 text-white'
                        : 'bg-[#1A1D28] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <p className="text-xs font-bold leading-tight">{preset.label}</p>
                    <p className="text-[9px] text-slate-400 mt-0.5 truncate">{preset.subLabel}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col items-center justify-center bg-[#0A0B0F] border border-white/10 rounded-2xl p-4 min-h-[260px]">
            {loadError ? (
              <p className="text-xs text-amber-300 text-center px-4">
                រូបភាព URL ខាងក្រៅមិនអនុញ្ញាតឱ្យ Crop ដោយផ្ទាល់បានទេ — សូម Upload រូបភាពពីម៉ាស៊ីនរបស់អ្នក។
              </p>
            ) : !naturalSize ? (
              <p className="text-xs text-slate-400">កំពុងផ្ទុករូបភាព...</p>
            ) : (
              <canvas
                ref={previewCanvasRef}
                width={frameDimensions.width}
                height={frameDimensions.height}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="rounded-xl border-2 border-rose-500 bg-black touch-none cursor-grab active:cursor-grabbing select-none"
              />
            )}
            {!loadError && naturalSize && (
              <p className="text-[11px] text-slate-400 mt-2.5">
                អូសលើរូបភាពដើម្បីតម្រង់ទីតាំង · Zoom ដើម្បីពង្រីក/បង្រួម
              </p>
            )}
          </div>

          {!loadError && (
            <div className="flex items-center gap-3 bg-[#1A1D28] border border-white/10 rounded-xl px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.15).toFixed(2))))}
                className="text-slate-300 hover:text-white"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="flex-1 accent-rose-500"
              />
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
                className="text-slate-300 hover:text-white"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-mono text-slate-300 w-10 text-right">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setOffsetX(0);
                  setOffsetY(0);
                }}
                title="Reset"
                className="p-1 text-slate-400 hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-200"
            >
              បោះបង់
            </button>
            {!loadError && (
              <button
                type="button"
                disabled={applying || !naturalSize}
                onClick={handleApplyCrop}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-bold text-white"
              >
                <Check className="w-4 h-4" />
                <span>{applying ? 'កំពុងកាត់រូបភាព...' : 'រក្សាទុក Crop'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
