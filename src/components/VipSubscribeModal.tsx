import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  MessageCircle,
  QrCode,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ADMIN_CONTACT_QR_DEFAULT_URL,
  ADMIN_TELEGRAM_DEFAULT_URL,
  compressImageFile,
  formatDateTime,
  formatVipRemainingLabel,
  generateId,
  isUserVipActive,
} from '../lib/utils';
import { VipCountdownClock } from './VipCountdownClock';
import type { AppSettings, PaymentRequest, UserProfile } from '../types/app';

interface VipSubscribeModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  settings: AppSettings;
  userPayments: PaymentRequest[];
  nowMs?: number;
  onOpenSupportChat?: () => void;
}

export function VipSubscribeModal({
  open,
  onClose,
  userProfile,
  settings,
  userPayments,
  nowMs: externalNowMs,
  onOpenSupportChat,
}: VipSubscribeModalProps) {
  const [bankMethod, setBankMethod] = useState<'ABA' | 'ACLEDA'>('ABA');
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [note, setNote] = useState<string>(() => localStorage.getItem('draft_vip_note') || '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [copiedTelegram, setCopiedTelegram] = useState(false);
  const [internalNowMs, setInternalNowMs] = useState(() => Date.now());

  useEffect(() => {
    localStorage.setItem('draft_vip_note', note);
  }, [note]);

  useEffect(() => {
    if (!open || externalNowMs !== undefined) return;
    if (!userProfile.isVip || !userProfile.vipExpiresAt) return;
    setInternalNowMs(Date.now());
    const id = window.setInterval(() => setInternalNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open, externalNowMs, userProfile.isVip, userProfile.vipExpiresAt]);

  if (!open) return null;

  const effectiveNowMs = externalNowMs ?? internalNowMs;
  const activeVip = isUserVipActive(userProfile.isVip, userProfile.vipExpiresAt, effectiveNowMs);
  const hasPending = userPayments.some((p) => p.status === 'pending');

  const qrUrl = bankMethod === 'ABA' ? settings.abaQrUrl : settings.acledaQrUrl;
  const acctName = bankMethod === 'ABA' ? settings.abaAccountName : settings.acledaAccountName;
  const acctNumber = bankMethod === 'ABA' ? settings.abaAccountNumber : settings.acledaAccountNumber;

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressImageFile(file, 900, 0.78);
      setReceiptPreview(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចអានរូបភាពវិក្កយប័ត្របានទេ');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptPreview) {
      setErrorMsg('សូម Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ជាមុនសិន។');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    const reqId = generateId('pay');
    const notifId = generateId('notif');

    try {
      await setDoc(doc(collection(db, 'paymentRequests'), reqId), {
        id: reqId,
        userUid: userProfile.uid,
        userUniqueId: userProfile.uniqueUserId,
        userName: userProfile.displayName,
        userEmail: userProfile.email,
        bankMethod,
        amountUsd: settings.vipPriceUsd,
        receiptImageUrl: receiptPreview,
        transactionNote: note.trim().slice(0, 280),
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // Notify Admin Manager immediately with receipt + user ID & name
      await setDoc(doc(collection(db, 'notifications'), notifId), {
        id: notifId,
        targetScope: 'admin',
        targetUid: '',
        type: 'payment_submitted',
        title: `សំណើ VIP ថ្មី (${bankMethod})`,
        message: `${userProfile.displayName} (ID: ${userProfile.uniqueUserId}) បានផ្ញើវិក្កយប័ត្រ $${settings.vipPriceUsd} រង់ចាំការ Approve។`,
        videoId: '',
        playlistId: '',
        thumbnailUrl: receiptPreview,
        actorName: userProfile.displayName,
        actorUniqueId: userProfile.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      localStorage.removeItem('draft_vip_note');
      setNote('');
      setReceiptPreview('');
      setSubmittedOk(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `paymentRequests/${reqId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const telegramUrl = settings.adminTelegramUrl?.trim() || ADMIN_TELEGRAM_DEFAULT_URL;
  const contactQrUrl = settings.adminContactQrUrl?.trim() || ADMIN_CONTACT_QR_DEFAULT_URL;
  const telegramHandle = telegramUrl.replace(/^https?:\/\/t\.me\//i, '@');

  const handleCopyTelegram = async () => {
    try {
      await navigator.clipboard.writeText(telegramUrl);
      setCopiedTelegram(true);
      window.setTimeout(() => setCopiedTelegram(false), 2000);
    } catch {
      setCopiedTelegram(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-amber-400" />
            <h3 className="text-lg font-bold text-white">សមាជិក VIP ប្រចាំខែ (Monthly Membership)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* Current VIP Status Banner */}
          <div className="bg-[#1A1D28] border border-white/10 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-slate-400">
                គណនី៖ <span className="text-white font-medium">{userProfile.displayName}</span> ·{' '}
                <span className="font-mono text-amber-400">{userProfile.uniqueUserId}</span>
              </p>
              <p className="text-sm font-semibold text-white">
                {activeVip
                  ? `ស្ថានភាព៖ សមាជិក VIP សកម្ម (${formatVipRemainingLabel(true, userProfile.vipExpiresAt, effectiveNowMs)})`
                  : hasPending
                  ? 'ស្ថានភាព៖ កំពុងរង់ចាំការ Approve ពី Admin Manager'
                  : 'ស្ថានភាព៖ គណនីធម្មតា (Free Viewer)'}
              </p>
              {activeVip && userProfile.vipExpiresAt && (
                <p className="text-xs text-emerald-400">
                  ផុតកំណត់នៅ៖ {formatDateTime(userProfile.vipExpiresAt)}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-lg font-bold text-amber-400 tabular-nums">
                ${settings.vipPriceUsd.toFixed(2)} / ខែ
              </p>
              <p className="text-xs text-slate-400 tabular-nums">
                ឬ {settings.vipPriceKhr.toLocaleString()} ៛ / ខែ
              </p>
            </div>
          </div>

          {userProfile.isVip && (
            <VipCountdownClock
              variant="card"
              isVip={userProfile.isVip}
              vipExpiresAt={userProfile.vipExpiresAt}
              nowMs={effectiveNowMs}
            />
          )}

          {/* Bank QR Selector */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 p-1 bg-[#1A1D28] rounded-xl w-fit border border-white/10">
              <button
                type="button"
                onClick={() => setBankMethod('ABA')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  bankMethod === 'ABA'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                ABA Pay QR
              </button>
              <button
                type="button"
                onClick={() => setBankMethod('ACLEDA')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  bankMethod === 'ACLEDA'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                ACLEDA QR
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-6 items-center bg-[#1A1D28] border border-white/10 rounded-xl p-5">
              <div className="flex flex-col items-center justify-center bg-white rounded-xl p-3 min-h-[220px]">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`${bankMethod} QR Code`}
                    referrerPolicy="no-referrer"
                    className="max-h-[210px] w-auto object-contain rounded-lg"
                  />
                ) : (
                  <div className="text-center text-slate-600 space-y-2 p-4">
                    <QrCode className="w-12 h-12 mx-auto text-slate-400" />
                    <p className="text-xs font-medium">
                      Admin មិនទាន់បាន Upload រូប QR {bankMethod} នៅឡើយទេ
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-3 text-sm">
                <p className="font-semibold text-white">ជំហានបង់ប្រាក់ប្រចាំខែ</p>
                <ol className="space-y-2 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
                  <li>ស្កេន QR {bankMethod} ខាងឆ្វេង ដោយប្រើកម្មវិធីធនាគារ</li>
                  <li>ផ្ទេរទឹកប្រាក់ ${settings.vipPriceUsd.toFixed(2)} ({settings.vipPriceKhr.toLocaleString()} ៛)</li>
                  <li>Upload រូបភាពវិក្កយប័ត្រខាងក្រោម ហើយចុច Submit</li>
                  <li>រង់ចាំ Admin Manager Approve ដើម្បីបើកសោរឿង VIP ទាំងអស់</li>
                </ol>
                <div className="pt-2 border-t border-white/10 text-xs text-slate-400 space-y-1">
                  <p>ឈ្មោះគណនី៖ <span className="text-white">{acctName || '—'}</span></p>
                  <p>លេខគណនី៖ <span className="font-mono text-white">{acctNumber || '—'}</span></p>
                </div>
              </div>
            </div>
          </div>

          {/* Contact Admin Section for VIP Renewal / Support (Telegram Link + QR + In-App Chat) */}
          <div className="bg-[#161925] border border-sky-400/25 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">
                  ទាក់ទង Admin ផ្ទាល់ដើម្បីបន្តគម្រោង VIP ឬសួរនាំបន្ថែម
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  ស្កេន QR Telegram ឬជជែកផ្ទាល់ក្នុងកម្មវិធីជាមួយ Admin Manager
                </p>
              </div>
              {onOpenSupportChat && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSupportChat();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>ជជែកជាមួយ Admin ក្នុង App</span>
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 bg-[#10121B] border border-white/10 rounded-xl p-3.5">
              <div className="bg-white rounded-xl p-2 shrink-0">
                <img
                  src={contactQrUrl}
                  alt="Admin Telegram QR"
                  referrerPolicy="no-referrer"
                  className="w-28 h-28 object-contain rounded-lg"
                />
              </div>

              <div className="flex-1 space-y-2.5 text-center sm:text-left min-w-0">
                <div>
                  <p className="text-xs text-slate-400">Telegram Admin ផ្លូវការ</p>
                  <p className="text-sm font-bold text-sky-400 font-mono truncate">
                    {telegramHandle} · {telegramUrl.replace(/^https?:\/\//, '')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <a
                    href={telegramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>បើក Telegram Admin</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyTelegram}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1A1D28] border border-white/10 hover:border-white/25 text-xs font-medium text-slate-200 transition-colors"
                  >
                    {copiedTelegram ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>បានចម្លង Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Receipt Upload Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ (Screenshot Receipt)
              </label>
              <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-rose-400/60 rounded-xl p-5 cursor-pointer bg-[#1A1D28]/60 transition-colors">
                {receiptPreview ? (
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    referrerPolicy="no-referrer"
                    className="max-h-48 rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-center space-y-1.5">
                    <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-300">ចុចដើម្បីជ្រើសរើសរូបភាពវិក្កយប័ត្រ (JPG/PNG)</p>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptChange}
                  className="hidden"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                ចំណាំប្រតិបត្តិការ (ជម្រើសបន្ថែម / Auto-saved)
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                placeholder="ឧ. លេខកូដប្រតិបត្តិការ ឬឈ្មោះអ្នកផ្ទេរ..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>

            {errorMsg && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg p-3">
                {errorMsg}
              </p>
            )}

            {submittedOk && (
              <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>បានបញ្ជូនវិក្កយប័ត្រជោគជ័យ! សូមរង់ចាំការ Approve ពី Admin Manager។</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? 'កំពុងបញ្ជូនវិក្កយប័ត្រ...' : 'បញ្ជូនវិក្កយប័ត្រដើម្បីរង់ចាំការ Approve'}
            </button>
          </form>

          {/* User's Recent Payment History */}
          {userPayments.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <h4 className="text-xs font-semibold text-slate-300">ប្រវត្តិសំណើបង់ប្រាក់របស់អ្នក</h4>
              <div className="space-y-2">
                {userPayments.slice(0, 5).map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-3 bg-[#1A1D28] border border-white/5 rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {pay.status === 'approved' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : pay.status === 'rejected' ? (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      ) : (
                        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-white font-medium truncate">
                          {pay.bankMethod} · ${pay.amountUsd.toFixed(2)}
                        </p>
                        <p className="text-slate-400 truncate">
                          {formatDateTime(pay.createdAt)}
                          {pay.adminNote ? ` · ${pay.adminNote}` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-medium shrink-0 ${
                        pay.status === 'approved'
                          ? 'text-emerald-400'
                          : pay.status === 'rejected'
                          ? 'text-rose-400'
                          : 'text-amber-400'
                      }`}
                    >
                      {pay.status === 'approved'
                        ? 'Approved'
                        : pay.status === 'rejected'
                        ? 'Rejected'
                        : 'Pending'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
