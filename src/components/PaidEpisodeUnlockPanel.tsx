import { useState } from 'react';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  QrCode,
  Unlock,
  Upload,
  Wallet,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  compressImageFile,
  convertUsdToKhr,
  formatKhr,
  formatUsd,
  generateId,
  getEffectiveExchangeRate,
} from '../lib/utils';
import type { AppSettings, PaymentRequest, UserProfile, VideoItem } from '../types/app';

interface PaidEpisodeUnlockPanelProps {
  video: VideoItem;
  userProfile: UserProfile;
  settings: AppSettings;
  exchangeRate: number;
  userPayments: PaymentRequest[];
  onOpenTopUp: () => void;
  onUnlocked?: () => void;
  variant?: 'watch' | 'shorts';
}

export function PaidEpisodeUnlockPanel({
  video,
  userProfile,
  settings,
  exchangeRate,
  userPayments,
  onOpenTopUp,
  onUnlocked,
  variant = 'watch',
}: PaidEpisodeUnlockPanelProps) {
  const [payTab, setPayTab] = useState<'wallet' | 'direct_qr'>('wallet');
  const [currencyUsed, setCurrencyUsed] = useState<'USD' | 'KHR'>(
    video.paidCurrency === 'KHR' ? 'KHR' : 'USD'
  );
  const [bankMethod, setBankMethod] = useState<'ABA' | 'ACLEDA'>('ABA');
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [unlockingWallet, setUnlockingWallet] = useState(false);
  const [submittingQr, setSubmittingQr] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedQrOk, setSubmittedQrOk] = useState(false);

  const rate = getEffectiveExchangeRate(exchangeRate);
  const priceUsd = Math.max(0.01, Number(video.paidPriceUsd || 0));
  const priceKhr =
    video.paidCurrency === 'KHR' && (video.paidPriceKhr || 0) > 0
      ? Math.round(video.paidPriceKhr!)
      : convertUsdToKhr(priceUsd, rate);

  const walletBalanceUsd = Math.max(0, Number(userProfile.walletBalanceUsd || 0));
  const walletBalanceKhr = convertUsdToKhr(walletBalanceUsd, rate);
  const hasEnoughWallet = walletBalanceUsd + 0.0001 >= priceUsd;
  const shortfallUsd = Math.max(0, Number((priceUsd - walletBalanceUsd).toFixed(2)));

  const pendingDirectRequest = userPayments.find(
    (p) =>
      p.purpose === 'episode_unlock' &&
      p.targetVideoId === video.id &&
      p.status === 'pending'
  );

  const qrUrl = bankMethod === 'ABA' ? settings.abaQrUrl : settings.acledaQrUrl;
  const acctName = bankMethod === 'ABA' ? settings.abaAccountName : settings.acledaAccountName;
  const acctNumber = bankMethod === 'ABA' ? settings.abaAccountNumber : settings.acledaAccountNumber;

  const handleUnlockWithWallet = async () => {
    if (userProfile.isBanned) {
      setErrorMsg('គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្ន។');
      return;
    }
    if (!hasEnoughWallet) {
      setErrorMsg('សមតុល្យ Wallet មិនគ្រប់គ្រាន់ទេ។ សូម Top-Up លុយបន្ថែមជាមុនសិន។');
      return;
    }

    setUnlockingWallet(true);
    setErrorMsg(null);
    try {
      const nextBalanceUsd = Math.max(0, Number((walletBalanceUsd - priceUsd).toFixed(2)));
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', userProfile.uid, 'unlockedVideos', video.id), {
        videoId: video.id,
        userUid: userProfile.uid,
        amountPaidUsd: priceUsd,
        amountPaidKhr: priceKhr,
        currencyUsed,
        paymentSource: 'wallet',
        unlockedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', userProfile.uid), {
        walletBalanceUsd: nextBalanceUsd,
        lastUnlockedVideoId: video.id,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      onUnlocked?.();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចដោះសោដោយប្រើ Wallet បានទេ។ សូមព្យាយាមម្តងទៀត។'
      );
      handleFirestoreError(err, OperationType.WRITE, `users/${userProfile.uid}/unlockedVideos/${video.id}`);
    } finally {
      setUnlockingWallet(false);
    }
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setSubmittedQrOk(false);
    try {
      const compressed = await compressImageFile(file, 900, 0.78);
      setReceiptPreview(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'មិនអាចអានរូបភាពវិក្កយប័ត្របានទេ');
    }
  };

  const handleSubmitDirectQr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile.isBanned) {
      setErrorMsg('គណនីរបស់អ្នកត្រូវបានផ្អាកបណ្តោះអាសន្ន។');
      return;
    }
    if (!receiptPreview) {
      setErrorMsg('សូម Upload រូបភាពវិក្កយប័ត្របង់ប្រាក់ជាមុនសិន។');
      return;
    }

    setSubmittingQr(true);
    setErrorMsg(null);
    const reqId = generateId('eppay');
    const notifId = generateId('notif');

    try {
      await setDoc(doc(collection(db, 'paymentRequests'), reqId), {
        id: reqId,
        userUid: userProfile.uid,
        userUniqueId: userProfile.uniqueUserId,
        userName: userProfile.displayName,
        userEmail: userProfile.email,
        bankMethod,
        purpose: 'episode_unlock',
        amountUsd: priceUsd,
        amountKhr: priceKhr,
        currencyUsed,
        targetVideoId: video.id,
        targetVideoTitle: video.title.slice(0, 180),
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
        title: `សំណើដោះសោភាគ (${bankMethod}) · ${formatUsd(priceUsd)}`,
        message: `${userProfile.displayName} (ID: ${userProfile.uniqueUserId}) បានផ្ញើវិក្កយប័ត្រដោះសោ៖ "${video.title.slice(0, 60)}" (${formatUsd(priceUsd)} / ${formatKhr(priceKhr)})។`,
        videoId: video.id,
        playlistId: video.playlistId || '',
        thumbnailUrl: receiptPreview,
        actorName: userProfile.displayName,
        actorUniqueId: userProfile.uniqueUserId,
        createdAt: serverTimestamp(),
      });

      setNote('');
      setReceiptPreview('');
      setSubmittedQrOk(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `paymentRequests/${reqId}`);
    } finally {
      setSubmittingQr(false);
    }
  };

  return (
    <div
      className={`relative w-full overflow-y-auto bg-[#0B0D14] border-y sm:border border-white/15 sm:rounded-2xl ${
        variant === 'shorts' ? 'h-full p-4 pt-14' : 'min-h-[430px] p-4 sm:p-6'
      }`}
    >
      {video.thumbnailUrl && (
        <img
          src={video.thumbnailUrl}
          alt={video.title}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover blur-md opacity-20 pointer-events-none"
        />
      )}

      <div className="relative z-10 max-w-xl mx-auto space-y-4">
        {/* Lock Title & Price Readout */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6 text-rose-400" />
          </div>
          <h3 className="text-base sm:text-xl font-bold text-white">
            ភាគនេះតម្រូវឱ្យបង់លុយដើម្បីទស្សនា
          </h3>
          <p className="text-xs text-slate-300 line-clamp-1">{video.title}</p>

          <div className="inline-flex flex-wrap items-center justify-center gap-2 bg-[#12141C]/90 border border-white/10 rounded-xl px-4 py-2">
            <span className="text-base sm:text-lg font-bold text-emerald-400 tabular-nums">
              {currencyUsed === 'USD' ? formatUsd(priceUsd) : formatKhr(priceKhr)}
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-xs text-slate-300 tabular-nums">
              {currencyUsed === 'USD' ? formatKhr(priceKhr) : formatUsd(priceUsd)}
            </span>
          </div>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <ArrowLeftRight className="w-3 h-3 text-sky-400" />
            <span>1 USD = {rate.toLocaleString()} ៛ (ប្តូរតាមអត្រាប្តូរប្រាក់ទូទៅស្វ័យប្រវត្តិ)</span>
          </div>
        </div>

        {/* Currency Switch + Payment Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#12141C]/90 border border-white/10 rounded-xl p-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPayTab('wallet')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                payTab === 'wallet'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>លុយក្នុង App</span>
            </button>
            <button
              type="button"
              onClick={() => setPayTab('direct_qr')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                payTab === 'direct_qr'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>បង់ផ្ទាល់ (QR)</span>
            </button>
          </div>

          <div className="flex items-center gap-1 bg-[#1A1D28] rounded-lg p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setCurrencyUsed('USD')}
              className={`px-2 py-1 rounded text-[11px] font-semibold ${
                currencyUsed === 'USD' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
            >
              USD ($)
            </button>
            <button
              type="button"
              onClick={() => setCurrencyUsed('KHR')}
              className={`px-2 py-1 rounded text-[11px] font-semibold ${
                currencyUsed === 'KHR' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
            >
              រៀល (៛)
            </button>
          </div>
        </div>

        {/* Mode 1: App Wallet Instant Unlock */}
        {payTab === 'wallet' && (
          <div className="bg-[#12141C]/95 border border-white/10 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <p className="text-slate-400">សមតុល្យ Wallet របស់អ្នក</p>
                <p className="text-base font-bold text-white tabular-nums">
                  {formatUsd(walletBalanceUsd)}{' '}
                  <span className="text-xs font-normal text-slate-400">
                    ({formatKhr(walletBalanceKhr)})
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenTopUp}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Top-Up លុយ ($1–$20)</span>
              </button>
            </div>

            {hasEnoughWallet ? (
              <button
                type="button"
                disabled={unlockingWallet}
                onClick={handleUnlockWithWallet}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Unlock className="w-4 h-4" />
                <span>
                  {unlockingWallet
                    ? 'កំពុងដោះសោវីដេអូ...'
                    : `ដោះសោមើលឥឡូវនេះ (${currencyUsed === 'USD' ? formatUsd(priceUsd) : formatKhr(priceKhr)})`}
                </span>
              </button>
            ) : (
              <div className="space-y-2.5">
                <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg p-3">
                  ទឹកប្រាក់ក្នុង App មិនទាន់គ្រប់គ្រាន់ទេ (ខ្វះ {formatUsd(shortfallUsd)} /{' '}
                  {formatKhr(convertUsdToKhr(shortfallUsd, rate))})។ សូម Top-Up លុយបន្ថែម ឬបង់ដោយផ្ទាល់តាម QR។
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onOpenTopUp}
                    className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Wallet className="w-4 h-4" />
                    <span>Top-Up ចូល App ($1–$20)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayTab('direct_qr')}
                    className="py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>បង់លុយផ្ទាល់ ABA / ACLEDA</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mode 2: Direct ABA / ACLEDA QR Payment */}
        {payTab === 'direct_qr' && (
          <div className="bg-[#12141C]/95 border border-white/10 rounded-xl p-4 space-y-4">
            {pendingDirectRequest && (
              <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-lg p-3">
                <Clock className="w-4 h-4 shrink-0" />
                <span>
                  អ្នកបានផ្ញើវិក្កយប័ត្រ ({pendingDirectRequest.bankMethod} ·{' '}
                  {formatUsd(pendingDirectRequest.amountUsd)}) រួចហើយ — កំពុងរង់ចាំ Admin Approve។
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 p-1 bg-[#1A1D28] rounded-xl w-fit border border-white/10">
              <button
                type="button"
                onClick={() => setBankMethod('ABA')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                  bankMethod === 'ABA' ? 'bg-sky-600 text-white' : 'text-slate-300'
                }`}
              >
                ABA Pay QR
              </button>
              <button
                type="button"
                onClick={() => setBankMethod('ACLEDA')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                  bankMethod === 'ACLEDA' ? 'bg-amber-600 text-white' : 'text-slate-300'
                }`}
              >
                ACLEDA QR
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-center bg-[#1A1D28] border border-white/10 rounded-xl p-3.5">
              <div className="flex flex-col items-center justify-center bg-white rounded-xl p-2.5 min-h-[150px]">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt={`${bankMethod} QR`}
                    referrerPolicy="no-referrer"
                    className="max-h-[145px] w-auto object-contain rounded"
                  />
                ) : (
                  <div className="text-center text-slate-600 p-2">
                    <QrCode className="w-10 h-10 mx-auto text-slate-400" />
                    <p className="text-[11px] mt-1">មិនទាន់មានរូប QR {bankMethod}</p>
                  </div>
                )}
              </div>

              <div className="text-xs text-slate-300 space-y-2">
                <p className="font-bold text-white">
                  ផ្ទេរប្រាក់៖{' '}
                  <span className="text-emerald-400 tabular-nums">
                    {currencyUsed === 'USD'
                      ? `${formatUsd(priceUsd)} (${formatKhr(priceKhr)})`
                      : `${formatKhr(priceKhr)} (${formatUsd(priceUsd)})`}
                  </span>
                </p>
                <p>ឈ្មោះគណនី៖ <span className="text-white">{acctName || '—'}</span></p>
                <p>លេខគណនី៖ <span className="font-mono text-white">{acctNumber || '—'}</span></p>
                <p className="text-[11px] text-slate-400">
                  បន្ទាប់ពីស្កេនបង់រួច សូម Upload រូបវិក្កយប័ត្រខាងក្រោមដើម្បីឱ្យ Admin Approve ដោះសោភាគនេះ។
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmitDirectQr} className="space-y-3">
              <label className="flex flex-col items-center justify-center border border-dashed border-white/20 hover:border-sky-400/60 rounded-xl p-4 cursor-pointer bg-[#1A1D28]/60">
                {receiptPreview ? (
                  <img
                    src={receiptPreview}
                    alt="Receipt preview"
                    referrerPolicy="no-referrer"
                    className="max-h-36 rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-center space-y-1">
                    <Upload className="w-5 h-5 text-sky-400 mx-auto" />
                    <p className="text-xs text-slate-300">Upload រូបវិក្កយប័ត្រ (Screenshot)</p>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptChange}
                  className="hidden"
                />
              </label>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                placeholder="ចំណាំប្រតិបត្តិការ (ជម្រើសបន្ថែម)..."
                className="w-full px-3 py-2 rounded-xl bg-[#1A1D28] border border-white/10 text-xs text-white placeholder:text-slate-500"
              />

              {submittedQrOk && (
                <div className="flex items-center gap-2 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>បានផ្ញើវិក្កយប័ត្រជោគជ័យ! រង់ចាំ Admin Approve ដើម្បីបើកសោភាគនេះ។</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submittingQr}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-bold"
              >
                {submittingQr ? 'កំពុងបញ្ជូនវិក្កយប័ត្រ...' : 'បញ្ជូនវិក្កយប័ត្រដោះសោភាគ'}
              </button>
            </form>
          </div>
        )}

        {errorMsg && (
          <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg p-3">
            {errorMsg}
          </p>
        )}
      </div>
    </div>
  );
}
