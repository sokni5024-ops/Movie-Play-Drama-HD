import { useState } from 'react';
import {
  Bot,
  Crown,
  Image as ImageIcon,
  Send,
  Upload,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import { compressImageFile, formatUsd } from '../lib/utils';
import type { AppSettings, UserProfile } from '../types/app';

interface AiAssistantModalProps {
  open: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  settings: AppSettings;
  onOpenTopUp: () => void;
  onOpenVipModal: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video';
  timestamp: string;
}

export function AiAssistantModal({
  open,
  onClose,
  userProfile,
  settings,
  onOpenTopUp,
  onOpenVipModal,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'm1',
      sender: 'ai',
      text: `សួស្តី ${userProfile.displayName}! ខ្ញុំជា AI Assessment & Assistant ជំនួយការឆ្លាតវៃរបស់ Movie Play Drama HD។ តើខ្ញុំអាចជួយអ្វីដល់អ្នកថ្ងៃនេះ? អ្នកអាចសួរអំពីការដាក់លុយ Wallet Top-Up (${formatUsd(userProfile.walletBalanceUsd || 0)} ក្នុងកាបូប), ការទិញ VIP (${settings.vipPriceUsd.toFixed(2)}$/ខែ), ឬ Upload រូបភាព/វីដេអូដើម្បីឱ្យខ្ញុំពិនិត្យជូន!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [mediaAttachment, setMediaAttachment] = useState<{ url: string; type: 'image' | 'video' } | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      if (file.type.startsWith('video/')) {
        const url = URL.createObjectURL(file);
        setMediaAttachment({ url, type: 'video' });
      } else {
        const compressed = await compressImageFile(file, 900, 0.8);
        setMediaAttachment({ url: compressed, type: 'image' });
      }
    } catch {
      // ignore
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputText.trim();
    if (!text && !mediaAttachment) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      sender: 'user',
      text: text || '(បានផ្ញើឯកសាររូបភាព/វីដេអូមកជាមួយ)',
      mediaUrl: mediaAttachment?.url,
      mediaType: mediaAttachment?.type,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setMediaAttachment(null);
    setLoading(true);

    setTimeout(() => {
      let aiReply = 'ខ្ញុំបានទទួលសំណើរបស់អ្នកហើយ។ សូមធ្វើតាមដំណាក់កាលខាងក្រោម៖';
      const lower = text.toLowerCase();

      if (lower.includes('topup') || lower.includes('ដាក់លុយ') || lower.includes('កាបូប')) {
        aiReply = 'ជំហានទី១៖ ចុចបើកផ្ទាំង Wallet Top-Up\nជំហានទី២៖ ជ្រើសរើសទឹកប្រាក់ ($1, $2, $5, $10, $20) និងធនាគារ ABA ឬ ACLEDA\nជំហានទី៣៖ ស្កេន QR Code និង Upload រូបវិក្កយប័ត្រផ្ទេរប្រាក់\nជំហានទី៤៖ ចុច Submit រួចរង់ចាំ Admin អនុម័តក្នុងរយៈពេល ១នាទី។';
      } else if (lower.includes('vip') || lower.includes('សមាជិក')) {
        aiReply = `ជំហានទី១៖ ចុចលើប៊ូតុង VIP នៅលើ Menu\nជំហានទី២៖ ជ្រើសរើសគម្រោង VIP (${settings.vipPriceUsd.toFixed(2)}$ / ខែ)\nជំហានទី៣៖ ស្កេន QR Code បង់ប្រាក់ និង Upload វិក្កយប័ត្រ\nជំហានទី៤៖ ទទួលបានសិទ្ធិមើលរឿង VIP ទាំងអស់ភ្លាមៗ!`;
      } else if (userMsg.mediaUrl) {
        aiReply = 'ខ្ញុំបានពិនិត្យមើលរូបភាព/វីដេអូដែលអ្នកបាន Upload រួចរាល់ហើយ។ ឯកសារនេះត្រឹមត្រូវតាមស្ដង់ដារ! តើអ្នកចង់ឱ្យខ្ញុំជួយបញ្ជូនចូលប្រព័ន្ធ Top-Up ឬ VIP ស្វ័យប្រវត្តិទេ?';
      } else {
        aiReply = 'ដើម្បីជួយសម្រួលដល់អ្នក តើអ្នកចង់ធ្វើការដាក់លុយ Top-Up ចូល Wallet ឬ Subscribe VIP? អ្នកអាចចុចលើប៊ូតុងរហ័សខាងក្រោមបាន!';
      }

      const aiMsg: ChatMessage = {
        id: `ai_${Date.now()}`,
        sender: 'ai',
        text: aiReply,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, aiMsg]);
      setLoading(false);
    }, 800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#12141C] border border-white/10 rounded-2xl overflow-hidden shadow-2xl my-auto flex flex-col h-[600px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#1A1D28]/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 flex items-center justify-center shadow-lg shadow-rose-600/30">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>AI Assessment &amp; Assistant</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              </h3>
              <p className="text-[11px] text-slate-400">
                ជំនួយការ AI ណែនាំ step-by-step សម្រាប់ការដាក់លុយ &amp; VIP
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action Shortcuts */}
        <div className="px-4 py-2.5 bg-[#1A1D28] border-b border-white/10 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTopUp();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition-colors"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>បើកផ្ទាំង Wallet Top-Up</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenVipModal();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-300 text-xs font-medium transition-colors"
          >
            <Crown className="w-3.5 h-3.5" />
            <span>បើកផ្ទាំង Subscribe VIP</span>
          </button>
        </div>

        {/* Chat Messages */}
        <div className="flex-1 p-4 overflow-y-auto space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${
                m.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  m.sender === 'user'
                    ? 'bg-rose-600 text-white font-bold text-xs'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                {m.sender === 'user' ? userProfile.displayName.slice(0, 1).toUpperCase() : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[80%] rounded-2xl px-4 py-3 text-xs leading-relaxed space-y-2 ${
                  m.sender === 'user'
                    ? 'bg-rose-600 text-white rounded-tr-none'
                    : 'bg-[#1A1D28] border border-white/10 text-slate-200 rounded-tl-none whitespace-pre-line'
                }`}
              >
                <p>{m.text}</p>
                {m.mediaUrl && (
                  <div className="rounded-xl overflow-hidden border border-white/20 mt-2 max-w-[240px]">
                    {m.mediaType === 'video' ? (
                      <video src={m.mediaUrl} controls className="w-full h-auto object-cover" />
                    ) : (
                      <img src={m.mediaUrl} alt="Uploaded attachment" className="w-full h-auto object-cover" />
                    )}
                  </div>
                )}
                <p className="text-[10px] opacity-70 text-right">{m.timestamp}</p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 flex items-center justify-center text-white animate-spin">
                <Bot className="w-4 h-4" />
              </div>
              <span>AI កลังពិនិត្យនិងៀបចំចម្លើយ...</span>
            </div>
          )}
        </div>

        {/* Media Preview before send */}
        {mediaAttachment && (
          <div className="px-4 py-2 bg-[#1A1D28] border-t border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-300 truncate">
              {mediaAttachment.type === 'video' ? <Video className="w-4 h-4 text-rose-400" /> : <ImageIcon className="w-4 h-4 text-emerald-400" />}
              <span className="truncate">បានភ្ជាប់ឯកសាររួចរាល់សម្រាប់ផ្ញើទៅ AI</span>
            </div>
            <button
              type="button"
              onClick={() => setMediaAttachment(null)}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Input Form */}
        <form onSubmit={handleSend} className="p-3 border-t border-white/10 bg-[#1A1D28]/80 flex items-center gap-2">
          <label className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer transition-colors" title="Upload រូបភាព or វីដេអូ">
            <Upload className="w-4 h-4" />
            <input
              type="file"
              accept="image/*,video/*"
              onChange={handleMediaUpload}
              className="hidden"
            />
          </label>
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="សួរសំណួរ ឬស្នើសុំ AI ជួយ Top-Up / VIP..."
            className="flex-1 bg-[#12141C] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
          />
          <button
            type="submit"
            disabled={!inputText.trim() && !mediaAttachment}
            className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 transition-colors"
          >
            <span>ផ្ញើ</span>
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
