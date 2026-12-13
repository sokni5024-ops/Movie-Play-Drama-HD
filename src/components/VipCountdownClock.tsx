import { useEffect, useState } from 'react';
import { CalendarClock, Clock, Crown } from 'lucide-react';
import { formatDateTime, getVipCountdownParts } from '../lib/utils';

interface VipCountdownClockProps {
  isVip: boolean;
  vipExpiresAt: string;
  variant: 'banner' | 'card';
  nowMs?: number;
  userName?: string;
  uniqueUserId?: string;
  onActionClick?: () => void;
}

export function VipCountdownClock({
  isVip,
  vipExpiresAt,
  variant,
  nowMs: externalNowMs,
  userName,
  uniqueUserId,
  onActionClick,
}: VipCountdownClockProps) {
  const [internalNowMs, setInternalNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (externalNowMs !== undefined) return;
    if (!isVip || !vipExpiresAt) return;
    setInternalNowMs(Date.now());
    const id = window.setInterval(() => {
      setInternalNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [externalNowMs, isVip, vipExpiresAt]);

  const nowMs = externalNowMs ?? internalNowMs;
  const parts = getVipCountdownParts(isVip, vipExpiresAt, nowMs);

  if (parts.status === 'inactive') return null;

  const pad = (n: number) => String(n).padStart(2, '0');

  if (variant === 'banner') {
    if (parts.status === 'lifetime') {
      return (
        <div className="bg-[#12141C] border-b border-amber-400/20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-amber-300 font-semibold">
              <Crown className="w-4 h-4 shrink-0" />
              <span>
                {userName ? `${userName} · ` : ''}សមាជិក VIP សកម្ម (គ្មានថ្ងៃកំណត់)
              </span>
            </div>
            {onActionClick && (
              <button
                type="button"
                onClick={onActionClick}
                className="text-amber-300 hover:text-amber-200 font-semibold underline underline-offset-4"
              >
                ព័ត៌មាន VIP
              </button>
            )}
          </div>
        </div>
      );
    }

    const isExpired = parts.status === 'expired';
    return (
      <div
        className={`border-b ${
          isExpired
            ? 'bg-rose-950/35 border-rose-500/30'
            : parts.isExpiringSoon
            ? 'bg-amber-950/30 border-amber-400/30'
            : 'bg-[#12141C] border-amber-400/20'
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isExpired ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/15 text-amber-400'
              }`}
            >
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`font-bold ${isExpired ? 'text-rose-300' : 'text-white'}`}>
                  {isExpired
                    ? 'សមាជិក VIP របស់អ្នកបានផុតកំណត់ហើយ'
                    : 'ពេលវេលាសមាជិក VIP កំពុងដំណើរការ'}
                </span>
                {uniqueUserId && (
                  <span className="font-mono text-[11px] text-amber-400">{uniqueUserId}</span>
                )}
              </div>
              {vipExpiresAt && (
                <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>ផុតកំណត់នៅ៖ {formatDateTime(vipExpiresAt)}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
            {!isExpired && (
              <div
                className="flex items-center gap-1.5 font-mono text-xs tabular-nums"
                aria-label="VIP remaining time countdown"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <div className="px-2 py-1 rounded-lg bg-[#1A1D28] border border-white/10 text-center">
                  <span className="text-amber-300 font-bold">{parts.days}</span>
                  <span className="text-[10px] text-slate-400 ml-0.5">ថ្ងៃ</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#1A1D28] border border-white/10 text-center">
                  <span className="text-white font-bold">{pad(parts.hours)}</span>
                  <span className="text-[10px] text-slate-400 ml-0.5">ម៉ោង</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#1A1D28] border border-white/10 text-center">
                  <span className="text-white font-bold">{pad(parts.minutes)}</span>
                  <span className="text-[10px] text-slate-400 ml-0.5">នាទី</span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#1A1D28] border border-rose-500/35 text-center">
                  <span className="text-rose-300 font-bold">{pad(parts.seconds)}</span>
                  <span className="text-[10px] text-rose-400/80 ml-0.5">វិ</span>
                </div>
              </div>
            )}

            {onActionClick && (
              <button
                type="button"
                onClick={onActionClick}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  isExpired || parts.isExpiringSoon
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-white/10 hover:bg-white/15 text-amber-300'
                }`}
              >
                {isExpired || parts.isExpiringSoon ? 'បន្ត VIP ឥឡូវ' : 'មើលព័ត៌មាន VIP'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // variant === 'card' (Detailed live clock inside VipSubscribeModal & Home Account strip)
  if (parts.status === 'lifetime') {
    return (
      <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-emerald-300 text-xs font-semibold">
          <Crown className="w-4 h-4 shrink-0" />
          <span>គណនី VIP សកម្ម (គ្មានថ្ងៃផុតកំណត់)</span>
        </div>
        {onActionClick && (
          <button
            type="button"
            onClick={onActionClick}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-4 shrink-0"
          >
            ព័ត៌មាន VIP
          </button>
        )}
      </div>
    );
  }

  const isExpired = parts.status === 'expired';
  return (
    <div
      className={`rounded-2xl p-4 border space-y-3 ${
        isExpired
          ? 'bg-rose-500/10 border-rose-500/30'
          : parts.isExpiringSoon
          ? 'bg-amber-500/10 border-amber-400/30'
          : 'bg-[#151823] border-emerald-500/25'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <Clock
            className={`w-4 h-4 shrink-0 ${
              isExpired ? 'text-rose-400' : 'text-emerald-400'
            }`}
          />
          <span className="font-bold text-white">
            {isExpired
              ? 'សមាជិក VIP បានផុតកំណត់ហើយ'
              : 'ពេលវេលាសមាជិក VIP កំពុងរត់ផ្ទាល់'}
          </span>
        </div>
        {vipExpiresAt && (
          <span className="text-amber-300 font-medium">
            ផុតកំណត់៖ {formatDateTime(vipExpiresAt)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
        {[
          { value: String(parts.days), label: 'ថ្ងៃ (Days)', accent: 'text-amber-300' },
          { value: pad(parts.hours), label: 'ម៉ោង (Hrs)', accent: 'text-white' },
          { value: pad(parts.minutes), label: 'នាទី (Min)', accent: 'text-white' },
          {
            value: pad(parts.seconds),
            label: 'វិនាទី (Sec)',
            accent: isExpired ? 'text-rose-400' : 'text-rose-300',
          },
        ].map((box) => (
          <div
            key={box.label}
            className="bg-[#0C0E15] border border-white/10 rounded-xl py-2.5 px-2"
          >
            <p className={`text-xl sm:text-2xl font-mono font-bold ${box.accent}`}>
              {box.value}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5">{box.label}</p>
          </div>
        ))}
      </div>

      {onActionClick && (
        <div className="flex items-center justify-between gap-2 pt-1 text-xs">
          <span className="text-slate-400">
            {userName ? `${userName}` : ''}
            {uniqueUserId ? ` · ${uniqueUserId}` : ''}
          </span>
          <button
            type="button"
            onClick={onActionClick}
            className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold transition-colors"
          >
            {isExpired ? 'បន្តគម្រោង VIP ឥឡូវ' : 'គ្រប់គ្រង / បន្ត VIP'}
          </button>
        </div>
      )}
    </div>
  );
}
