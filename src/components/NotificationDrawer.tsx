import { Bell, CheckCircle2, Crown, Film, Receipt, Unlock, Wallet, X } from 'lucide-react';
import type { AppNotification } from '../types/app';
import { formatDateTime } from '../lib/utils';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  lastSeenMs: number;
  onSelectNotification: (notif: AppNotification) => void;
}

export function NotificationDrawer({
  open,
  onClose,
  notifications,
  lastSeenMs,
  onSelectNotification,
}: NotificationDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-md bg-[#12141C] border-l border-white/10 h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-rose-400" />
            <h3 className="text-base font-semibold text-white">ការជូនដំណឹង (Notifications)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close notifications"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {notifications.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Bell className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-sm text-slate-400">មិនទាន់មានការជូនដំណឹងថ្មីនៅឡើយទេ</p>
            </div>
          ) : (
            notifications.map((notif) => {
              const createdMs =
                typeof notif.createdAt === 'object' &&
                notif.createdAt !== null &&
                'toMillis' in notif.createdAt
                  ? (notif.createdAt as { toMillis: () => number }).toMillis()
                  : 0;
              const isUnread = createdMs > lastSeenMs;

              return (
                <button
                  key={notif.id}
                  type="button"
                  onClick={() => onSelectNotification(notif)}
                  className={`w-full text-left px-5 py-4 hover:bg-white/5 transition-colors flex items-start gap-3.5 ${
                    isUnread ? 'bg-rose-500/5' : ''
                  }`}
                >
                  <div className="w-16 h-11 rounded-lg overflow-hidden bg-slate-800 shrink-0 flex items-center justify-center border border-white/10">
                    {notif.thumbnailUrl ? (
                      <img
                        src={notif.thumbnailUrl}
                        alt={notif.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : notif.type === 'payment_submitted' ? (
                      <Receipt className="w-5 h-5 text-amber-400" />
                    ) : notif.type === 'vip_approved' ? (
                      <Crown className="w-5 h-5 text-amber-400" />
                    ) : notif.type === 'wallet_topup_approved' || notif.type === 'wallet_topup_rejected' ? (
                      <Wallet className="w-5 h-5 text-emerald-400" />
                    ) : notif.type === 'episode_unlock_approved' || notif.type === 'episode_unlock_rejected' ? (
                      <Unlock className="w-5 h-5 text-sky-400" />
                    ) : (
                      <Film className="w-5 h-5 text-rose-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-white truncate">{notif.title}</p>
                      {isUnread && (
                        <span className="text-[11px] font-medium text-rose-400 shrink-0">ថ្មី</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                      {notif.message}
                    </p>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                      <span>{formatDateTime(notif.createdAt)}</span>
                      {notif.type === 'vip_approved' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            VIP Active
                          </span>
                        </>
                      )}
                      {notif.type === 'wallet_topup_approved' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            Wallet Credited
                          </span>
                        </>
                      )}
                      {notif.type === 'episode_unlock_approved' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-sky-400">
                            <Unlock className="w-3 h-3" />
                            Unlocked
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
