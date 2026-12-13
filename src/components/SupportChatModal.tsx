import { useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  ExternalLink,
  MessageCircle,
  QrCode,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ADMIN_CONTACT_QR_DEFAULT_URL,
  ADMIN_TELEGRAM_DEFAULT_URL,
  formatDateTime,
  generateId,
} from '../lib/utils';
import type {
  AppSettings,
  SupportChatMessage,
  SupportChatThread,
  UserProfile,
} from '../types/app';

interface SupportChatModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  settings: AppSettings;
  thread: SupportChatThread | null;
}

const QUICK_PROMPTS = [
  'សួស្តី Admin! ខ្ញុំចង់បន្តគម្រោង VIP ប្រចាំខែ',
  'ខ្ញុំបានផ្ញើវិក្កយប័ត្របង់ប្រាក់រួចហើយ សូមជួយពិនិត្យផង',
  'ជួយបង្ហាញវិធីទស្សនារឿង VIP ឱ្យខ្ញុំផង',
];

export function SupportChatModal({
  open,
  onClose,
  userProfile,
  settings,
  thread,
}: SupportChatModalProps) {
  const [messages, setMessages] = useState<SupportChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showQrBox, setShowQrBox] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const telegramUrl = settings.adminTelegramUrl?.trim() || ADMIN_TELEGRAM_DEFAULT_URL;
  const contactQrUrl = settings.adminContactQrUrl?.trim() || ADMIN_CONTACT_QR_DEFAULT_URL;

  useEffect(() => {
    if (!open || !userProfile.uid) return;

    const q = query(
      collection(db, 'supportChats', userProfile.uid, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(60)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as SupportChatMessage));
      },
      (err) =>
        handleFirestoreError(
          err,
          OperationType.LIST,
          `supportChats/${userProfile.uid}/messages`
        )
    );

    return unsub;
  }, [open, userProfile.uid]);

  // Mark admin replies as read when modal is open
  useEffect(() => {
    if (!open || !thread || thread.unreadForUser <= 0) return;
    updateDoc(doc(db, 'supportChats', userProfile.uid), {
      unreadForUser: 0,
      updatedAt: serverTimestamp(),
    }).catch((err) => {
      console.warn('Could not clear unreadForUser:', err);
    });
  }, [open, thread?.unreadForUser, userProfile.uid]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length]);

  if (!open) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim().slice(0, 1000);
    if (!cleaned || sending) return;

    setSending(true);
    setErrorMsg(null);
    const msgId = generateId('msg');

    try {
      const batch = writeBatch(db);
      const threadRef = doc(db, 'supportChats', userProfile.uid);
      const msgRef = doc(db, 'supportChats', userProfile.uid, 'messages', msgId);

      if (!thread) {
        batch.set(threadRef, {
          uid: userProfile.uid,
          uniqueUserId: userProfile.uniqueUserId,
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          lastMessage: cleaned.slice(0, 600),
          lastSenderRole: 'user',
          unreadForAdmin: 1,
          unreadForUser: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(threadRef, {
          userName: userProfile.displayName,
          userEmail: userProfile.email,
          uniqueUserId: userProfile.uniqueUserId,
          lastMessage: cleaned.slice(0, 600),
          lastSenderRole: 'user',
          unreadForAdmin: increment(1),
          unreadForUser: 0,
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(msgRef, {
        id: msgId,
        chatUid: userProfile.uid,
        senderUid: userProfile.uid,
        senderName: userProfile.displayName,
        senderUniqueId: userProfile.uniqueUserId,
        senderRole: 'user',
        text: cleaned,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      setText('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'មិនអាចផ្ញើសារបានទេ សូមព្យាយាមម្តងទៀត។'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg h-[86vh] max-h-[680px] flex flex-col bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#161924]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-600/20 border border-rose-500/30 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-rose-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                ជជែកផ្ទាល់ជាមួយ Admin Support
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                គណនីរបស់អ្នក៖ {userProfile.displayName} · {userProfile.uniqueUserId}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close chat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Telegram Quick Bar + Toggle QR */}
        <div className="px-4 py-2.5 bg-[#0E1017] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Telegram Admin: {telegramUrl.replace(/^https?:\/\//, '')}</span>
          </a>

          <button
            type="button"
            onClick={() => setShowQrBox((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1A1D28] border border-white/10 hover:border-sky-400/40 text-[11px] font-medium text-slate-200"
          >
            <QrCode className="w-3.5 h-3.5 text-sky-400" />
            <span>{showQrBox ? 'លាក់ QR Telegram' : 'មើល QR Telegram'}</span>
          </button>
        </div>

        {/* Expandable Telegram QR */}
        {showQrBox && (
          <div className="p-4 bg-[#181B26] border-b border-white/10 flex items-center gap-4 shrink-0">
            <img
              src={contactQrUrl}
              alt="Admin Telegram QR"
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-xl bg-white p-1 object-contain shrink-0"
            />
            <div className="space-y-1.5 text-xs">
              <p className="font-bold text-white">ស្កេន Telegram ទាក់ទង Admin</p>
              <p className="text-slate-400 leading-relaxed">
                អាចស្កេន QR ឬចុច Link ខាងក្រោមដើម្បីផ្ញើសារបន្តគម្រោង VIP ឬសួរព័ត៌មានបន្ថែម។
              </p>
              <a
                href={telegramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>បើក Telegram @NATHEBKH</span>
              </a>
            </div>
          </div>
        )}

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0A0B0F]">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-rose-400" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  ស្វាគមន៍មកកាន់ប្រអប់ជជែកជាមួយ Admin
                </p>
                <p className="text-xs text-slate-400 leading-relaxed max-w-xs">
                  សរសេរសំណួរ ឬផ្ញើដំណឹងអំពីការបន្តគម្រោង VIP នៅទីនេះ Admin នឹងឆ្លើយតបវិញក្នុង App ភ្លាមៗ។
                </p>
              </div>
              <div className="flex flex-col gap-2 w-full">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setText(q)}
                    className="text-left px-3.5 py-2 rounded-xl bg-[#141722] border border-white/10 hover:border-rose-500/40 text-xs text-slate-200 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.senderRole === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                      isMine
                        ? 'bg-rose-600 text-white rounded-br-sm'
                        : 'bg-[#1A1D28] border border-white/10 text-slate-100 rounded-bl-sm'
                    }`}
                  >
                    {!isMine && (
                      <p className="text-[10px] font-bold text-amber-400 mb-0.5">
                        Admin · {m.senderName}
                      </p>
                    )}
                    <p>{m.text}</p>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 px-1">
                    {formatDateTime(m.createdAt)}
                  </span>
                </div>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Input Box */}
        <form
          onSubmit={handleSend}
          className="p-3.5 border-t border-white/10 bg-[#12141C] space-y-2 shrink-0"
        >
          {errorMsg && <p className="text-[11px] text-rose-400 px-1">{errorMsg}</p>}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder="សរសេរសារទៅកាន់ Admin..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#1A1D28] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="min-h-[42px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>ផ្ញើ</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
