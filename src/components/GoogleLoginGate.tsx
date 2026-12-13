import { Film, ShieldCheck, Tv } from 'lucide-react';

interface GoogleLoginGateProps {
  isLoading: boolean;
  errorMessage: string | null;
  inviteCode?: string | null;
  onLogin: () => void;
}

export function GoogleLoginGate({ isLoading, errorMessage, inviteCode, onLogin }: GoogleLoginGateProps) {
  return (
    <div className="min-h-screen bg-[#0A0B0F] text-slate-100 grid lg:grid-cols-12 items-stretch">
      {/* Left Cinematic Showcase */}
      <div className="relative lg:col-span-7 min-h-[340px] lg:min-h-screen overflow-hidden">
        <img
          src="/src/assets/images/hero_khmer_cinema_1797048301768.jpg"
          alt="Movie Play Drama HD Cinema Showcase"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0B0F] via-[#0A0B0F]/65 to-black/30 lg:bg-gradient-to-r lg:from-black/35 lg:via-[#0A0B0F]/55 lg:to-[#0A0B0F]" />
        <div className="relative z-10 h-full flex flex-col justify-end p-8 lg:p-14 max-w-2xl">
          <p className="text-xs font-medium tracking-wider text-rose-400 mb-3">
            MOVIE PLAY DRAMA HD STREAMING PLATFORM
          </p>
          <h1 className="text-3xl lg:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
            ទស្សនារឿងភាគ និងវីដេអូគុណភាពខ្ពស់ដូច YouTube &amp; DramaBox
          </h1>
          <p className="mt-4 text-sm lg:text-base text-slate-300 leading-relaxed max-w-xl">
            ផ្ទុកវីដេអូលើ Google Drive រៀបចំជាភាគ Playlist ច្បាស់លាស់ ជូនដំណឹងពេលមានភាគថ្មី និងអាចចូលរួមសមាជិក VIP តាមរយៈ ABA ឬ ACLEDA QR។
          </p>
        </div>
      </div>

      {/* Right Mandatory Google Sign-In Gate */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#0A0B0F]">
        <div className="w-full max-w-md space-y-8">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2.5 text-white font-display text-xl font-bold">
              <span className="w-9 h-9 rounded-xl bg-rose-600 flex items-center justify-center">
                <Film className="w-5 h-5 text-white" />
              </span>
              <span>Movie Play Drama HD</span>
            </div>
            {inviteCode && (
              <div className="mt-3 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed">
                អ្នកត្រូវបានអញ្ជើញចូលទស្សនាវីដេអូ និងរឿងភាគលើ Movie Play Drama HD (កូដអញ្ជើញ៖{' '}
                <span className="font-mono text-amber-300">{inviteCode}</span>)។
              </div>
            )}
            <h2 className="text-2xl font-bold text-white pt-4">
              ចូលប្រើដោយគណនី Google
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              តម្រូវឱ្យចូលគណនី Gmail / Google មុនពេលចូលទស្សនា។ ប្រព័ន្ធនឹងចងចាំគណនីរបស់អ្នកដោយស្វ័យប្រវត្តិ និងបង្កើត ID និងឈ្មោះសម្គាល់តែមួយគត់ដោយ AI។
            </p>
          </div>

          <div className="space-y-4 bg-[#12141C] border border-white/10 rounded-2xl p-6">
            <button
              type="button"
              onClick={onLogin}
              disabled={isLoading}
              className="gsi-material-button w-full"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span>
                  {isLoading
                    ? 'កំពុងភ្ជាប់គណនី និងបង្កើត ID ដោយ AI...'
                    : 'Sign in with Google / ចូលដោយ Gmail'}
                </span>
              </div>
            </button>

            {errorMessage && (
              <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg p-3 leading-relaxed">
                {errorMessage}
              </p>
            )}

            <div className="pt-3 border-t border-white/10 space-y-2.5 text-xs text-slate-400">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>ចងចាំការចូលដោយស្វ័យប្រវត្តិ (Auto-remember session) និងបង្កើត ID មិនជាន់គ្នា</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Tv className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>មើលបានភ្លាមៗលើវេបសាយផ្ទាល់ ដោយមិនចាំបាច់ដំឡើងកម្មវិធី (No install needed)</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
