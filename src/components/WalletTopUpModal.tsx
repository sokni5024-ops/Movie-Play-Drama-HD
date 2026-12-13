import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  MessageCircle,
  QrCode,
  Upload,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  compressImageFile,
  convertUsdToKhr,
  formatDateTime,
  formatKhr,
  formatUsd,
  generateId,
  getEffectiveExchangeRate,
  TOPUP_AMOUNT_OPTIONS_USD,
} from '../lib/utils';
import type { AppSettings, PaymentRequest, UserProfile } from '../types/app';

interface WalletTopUpModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  settings: AppSettings;
  exchangeRate: number;
  userPayments: PaymentRequest[];
  onOpenSupportChat?: () => void;
}

export function WalletTopUpModal({
  open,
  onClose,
  userProfile,
  settings,
  exchangeRate,
  userPayments,
  onOpenSupportChat,
}: WalletTopUpModalProps) {
  const [selectedUsd, setSelectedUsd] = useState<number>(5);
  const [currencyUsed, setCurrencyUsed] = useState<'USD' | 'KHR'>('USD');
  const [bankMethod, setBankMethod] = useState<'ABA' | 'ACLEDA'>('ABA');
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [note, setNote] = useState<string>(
    () => localStorage.getItem('draft_wallet_topup_note') || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  useEffect(() => {
    localStorage.setItem('draft_wallet_topup_note', note);
  }, [note]);

  if (!open) return null;

  const rate = getEffectiveExchangeRate(exchangeRate);
  const walletBalanceUsd = Math.max(0, Number(userProfile.walletBalanceUsd || 0));
  const walletBalanceKhr = convertUsdToKhr(walletBalanceUsd, rate);
  const selectedKhr = convertUsdToKhr(selectedUsd, rate);

  const topupHistory = userPayments.filter((p) => p.purpose === 'wallet_topup');
  const hasPendingTopUp = topupHistory.some((p) => p.status === 'pending');

  const qrUrl = bankMethod === 'ABA' ? settings.abaQrUrl : settings.acledaQrUrl;
  const acctName = bankMethod === 'ABA' ? settings.abaAccountName : settings.acledaAccountName;
  const acctNumber = bankMethod === 'ABA' ? settings.abaAccountNumber : settings.acledaAccountNumber;

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSubmittedOk(false);
    try {
      const compressed = await compressImageFile(file, 900, 0.78);
      setReceiptPreview(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចអានរូបភាពវិក្កយប័ត្របានទេ');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile.isBanned) {
      setErrorMsg('គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្ន។');
      return;
    }
    if (!receiptPreview) {
      setErrorMsg('សូម Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ជាមុនសិន។');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    const reqId = generateId('topup');
    const notifId = generateId('notif');

    try {
      await setDoc(doc(collection(db, 'paymentRequests'), reqId), {
        id: reqId,
        userUid: userProfile.uid,
        userUniqueId: userProfile.uniqueUserId,
        userName: userProfile.displayName,
        userEmail: userProfile.email,
        bankMethod,
        purpose: 'wallet_topup',
        amountUsd: selectedUsd,
        amountKhr: selectedKhr,
        currencyUsed,
        targetVideoId: '',
        targetVideoTitle: '',
        receiptImageUrl: receiptPreview,
        transactionNote: note.trim().slice(0, 280),
        status: 'pending',
        adminNote: '',
        reviewedBy: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(collection(db, 'notifications'), notifId), {
        id: notifId,
        targetScope: 'admin',
        targetUid: '',
        type: 'payment_submitted',
        title: `សំណើ Top-Up លុយ ${formatUsd(selectedUsd)} (${bankMethod})`,
        message: `${userProfile.displayName} (ID: ${userProfile.uniqueUserId}) បានផ្ញើវិក្កយប័ត្រដាក់លុយ ${formatUsd(selectedUsd)} / ${formatKhr(selectedKhr)} រង់ចាំការ Approve។`,
        videoId: '',
        playlistId: '',
        thumbnailUrl: receiptPreview,
        actorName: userProfile.displayName,
        actorUniqueId: userProfile.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      localStorage.removeItem('draft_wallet_topup_note');
      setNote('');
      setReceiptPreview('');
      setSubmittedOk(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `paymentRequests/${reqId}`);
    } finally {
      setSubmitting(false);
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
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
              <Wallet className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                ដាក់លុយចូល App (Top-Up Wallet)
              </h3>
              <p className="text-[11px] text-slate-400">
                ប្រើសម្រាប់ដោះសោមើលភាគរឿងពិសេសភ្លាមៗតាមលុយក្នុងគណនី
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close wallet topup modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {/* Current Wallet Balance Banner */}
          <div className="bg-[#1A1D28] border border-emerald-500/25 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-slate-400">
                គណនី៖ <span className="text-white font-medium">{userProfile.displayName}</span> ·{' '}
                <span className="font-mono text-amber-400">{userProfile.uniqueUserId}</span>
              </p>
              <p className="text-xs text-slate-300 flex items-center gap-1.5">
                <ArrowLeftRight className="w-3.5 h-3.5 text-sky-400" />
                <span>អត្រាប្តូរប្រាក់ទូទៅស្វ័យប្រវត្តិ៖ 1 USD = {rate.toLocaleString()} ៛</span>
              </p>
              {hasPendingTopUp && (
                <p className="text-xs text-amber-300">
                  មានសំណើ Top-Up កំពុងរង់ចាំ Admin Approve
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-400">សមតុល្យបច្ចុប្បន្ន</p>
              <p className="text-xl font-bold text-emerald-400 tabular-nums">
                {formatUsd(walletBalanceUsd)}
              </p>
              <p className="text-xs text-slate-300 tabular-nums">
                ≈ {formatKhr(walletBalanceKhr)}
              </p>
            </div>
          </div>

          {/* Preset Amount Selector ($1, $2, $5, $10, $20) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-white">
                ១. ជ្រើសរើសចំនួនទឹកប្រាក់ Top-Up (USD / ប្រាក់រៀល)
              </label>
              <div className="flex items-center gap-1 p-1 bg-[#1A1D28] rounded-lg border border-white/10">
                <button
                  type="button"
                  onClick={() => setCurrencyUsed('USD')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    currencyUsed === 'USD'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  បង់ជា USD ($)
                </button>
                <button
                  type="button"
                  onClick={() => setCurrencyUsed('KHR')}
                  className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                    currencyUsed === 'KHR'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  បង់ជា រៀល (៛)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
              {TOPUP_AMOUNT_OPTIONS_USD.map((amt) => {
                const active = selectedUsd === amt;
                const amtKhr = convertUsdToKhr(amt, rate);
                return (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => {
                      setSelectedUsd(amt);
                      setSubmittedOk(false);
                    }}
                    className={`rounded-xl border p-3 text-center transition-colors ${
                      active
                        ? 'bg-emerald-600/20 border-emerald-400 text-white'
                        : 'bg-[#1A1D28] border-white/10 text-slate-200 hover:border-white/30'
                    }`}
                  >
                    <p className="text-base font-bold tabular-nums text-emerald-400">
                      ${amt}
                    </p>
                    <p className="text-[11px] text-slate-300 tabular-nums mt-0.5">
                      {formatKhr(amtKhr)}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bank QR Selector */}
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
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

              {onOpenSupportChat && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSupportChat();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-sky-300"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>ជជែកសួរ Admin</span>
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-6 items-center bg-[#1A1D28] border border-white/10 rounded-xl p-5">
              <div className="flex flex-col items-center justify-center bg-white rounded-xl p-3 min-h-[210px]">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`${bankMethod} QR Code`}
                    referrerPolicy="no-referrer"
                    className="max-h-[200px] w-auto object-contain rounded-lg"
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
                <div className="bg-[#12141C] border border-emerald-500/25 rounded-lg p-3 space-y-1">
                  <p className="text-[11px] text-slate-400">ចំនួនទឹកប្រាក់ត្រូវផ្ទេរ</p>
                  <p className="text-lg font-bold text-emerald-400 tabular-nums">
                    {currencyUsed === 'USD'
                      ? `${formatUsd(selectedUsd)} (${formatKhr(selectedKhr)})`
                      : `${formatKhr(selectedKhr)} (${formatUsd(selectedUsd)})`}
                  </p>
                </div>
                <ol className="space-y-1.5 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
                  <li>ស្កេន QR {bankMethod} ខាងឆ្វេងដោយប្រើកម្មវិធីធនាគារ</li>
                  <li>
                    ផ្ទេរប្រាក់ {currencyUsed === 'USD' ? formatUsd(selectedUsd) : formatKhr(selectedKhr)}
                  </li>
                  <li>Upload រូបវិក្កយប័ត្រខាងក្រោម ហើយចុច Submit</li>
                  <li>ពេល Admin Approve លុយនឹងចូល Wallet របស់អ្នកភ្លាម</li>
                </ol>
                <div className="pt-2 border-t border-white/10 text-xs text-slate-400 space-y-1">
                  <p>ឈ្មោះគណនី៖ <span className="text-white">{acctName || '—'}</span></p>
                  <p>លេខគណនី៖ <span className="font-mono text-white">{acctNumber || '—'}</span></p>
                </div>
              </div>
            </div>
          </div>

          {/* Receipt Upload Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                ២. Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ (Screenshot Receipt)
              </label>
              <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-emerald-400/60 rounded-xl p-5 cursor-pointer bg-[#1A1D28]/60 transition-colors">
                {receiptPreview ? (
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    referrerPolicy="no-referrer"
                    className="max-h-48 rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-center space-y-1.5">
                    <Upload className="w-6 h-6 text-emerald-400 mx-auto" />
                    <p className="text-xs text-slate-300">
                      ចុចដើម្បីជ្រើសរើសរូបភាពវិក្កយប័ត្រ (JPG/PNG)
                    </p>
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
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
                <span>
                  បានបញ្ជូនវិក្កយប័ត្រ Top-Up {formatUsd(selectedUsd)} ជោគជ័យ! សូមរង់ចាំការ Approve ពី Admin។
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {submitting
                ? 'កំពុងបញ្ជូនវិក្កយប័ត្រ...'
                : `បញ្ជូនវិក្កយប័ត្រ Top-Up (${currencyUsed === 'USD' ? formatUsd(selectedUsd) : formatKhr(selectedKhr)})`}
            </button>
          </form>

          {/* Top-Up History */}
          {topupHistory.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <h4 className="text-xs font-semibold text-slate-300">ប្រវត្តិសំណើដាក់លុយ Top-Up</h4>
              <div className="space-y-2">
                {topupHistory.slice(0, 6).map((pay) => (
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
                          Top-Up {pay.bankMethod} · +{formatUsd(pay.amountUsd)} (
                          {formatKhr(pay.amountKhr || convertUsdToKhr(pay.amountUsd, rate))})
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
