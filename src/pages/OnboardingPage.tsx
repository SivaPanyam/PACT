import React, {useState} from 'react';
import {ArrowRight, Camera, CheckCircle2, GitFork, Lock, ShieldCheck} from 'lucide-react';
import {PactMark} from '../components/AppShell';

interface OnboardingPageProps {
  onEnterGuest: (loadDemo: boolean) => Promise<void>;
  onCreateNamedWorkspace: (name: string) => Promise<void>;
}

const SLIDES = [
  {
    icon: <Camera className="w-6 h-6" />,
    title: 'Capture scattered promises in seconds',
    body: 'Snap a receipt, record a voice note, upload a rental PDF, or paste a WhatsApp message. Gemini extracts the responsible party, amount, conditions, and deadline while preserving verbatim evidence.',
  },
  {
    icon: <GitFork className="w-6 h-6" />,
    title: 'See how delays impact your real life',
    body: 'PACT builds a Personal Commitment Graph linking promises to upcoming exams, interviews, or presentations—surfacing cascading risks before they derail your week.',
  },
  {
    icon: <ShieldCheck className="w-6 h-6" />,
    title: 'Verify outcomes with evidence, never guesswork',
    body: 'Every follow-up draft requires your explicit review and approval. Matching payment amounts alone never auto-close a record—you confirm fulfillment with proof.',
  },
];

export const OnboardingPage: React.FC<OnboardingPageProps> = ({
  onEnterGuest,
  onCreateNamedWorkspace,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);
  const [loadDemo, setLoadDemo] = useState(true);
  const [workspaceName, setWorkspaceName] = useState('');
  const [showNamedInput, setShowNamedInput] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleGuest = async () => {
    setBusy(true);
    try {
      await onEnterGuest(loadDemo);
    } finally {
      setBusy(false);
    }
  };

  const handleNamed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workspaceName.trim()) return;
    setBusy(true);
    try {
      await onCreateNamedWorkspace(workspaceName.trim());
    } finally {
      setBusy(false);
    }
  };

  const activeSlide = SLIDES[slideIdx];

  return (
    <div className="min-h-screen bg-[#F5F7F5] dark:bg-[#0C1714] text-[#172B24] dark:text-[#ECF3F0] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Brand & Slides Panel */}
        <div className="lg:col-span-7 rounded-3xl bg-[#123D32] text-white p-7 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <PactMark size={40} />
              <div>
                <span className="font-display text-2xl font-extrabold tracking-tight block leading-none">
                  PACT
                </span>
                <span className="text-xs text-[#A3E5C8]">Personal AI Commitment Tracker</span>
              </div>
            </div>

            <h1 className="mt-8 font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white">
              Never lose track of what you&apos;re promised.
            </h1>

            <div className="mt-8 rounded-2xl bg-white/10 p-5 border border-white/15">
              <div className="w-11 h-11 rounded-xl bg-[#79D8AE] text-[#123D32] flex items-center justify-center">
                {activeSlide.icon}
              </div>
              <h2 className="mt-4 font-display text-lg font-bold text-white">{activeSlide.title}</h2>
              <p className="mt-2 text-sm text-[#D7EAE1] leading-relaxed">{activeSlide.body}</p>
            </div>
          </div>

          <div className="mt-8 flex items-center justify-between">
            <div className="flex items-center gap-2">
              {SLIDES.map((s, idx) => (
                <button
                  key={s.title}
                  onClick={() => setSlideIdx(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`h-2.5 rounded-full transition-all ${
                    idx === slideIdx ? 'w-8 bg-[#79D8AE]' : 'w-2.5 bg-white/30 hover:bg-white/50'
                  }`}
                />
              ))}
            </div>
            <button
              onClick={() => setSlideIdx((prev) => (prev + 1) % SLIDES.length)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white flex items-center gap-1.5"
            >
              <span>Next ({slideIdx + 1}/3)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right Entry & Privacy Consent Panel */}
        <div className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-xl font-bold">Start tracking with consent</h2>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#94ACA3]">
              Try PACT immediately in an isolated guest workspace with real Gemini extraction, or create a personal local workspace.
            </p>

            <div className="mt-6 space-y-3 text-xs text-[#445B53] dark:text-[#A4B8B0]">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE] shrink-0 mt-0.5" />
                <span>OTPs, passwords, and payment card numbers are redacted locally before AI processing.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE] shrink-0 mt-0.5" />
                <span>No messages are ever sent automatically; every follow-up requires explicit approval.</span>
              </div>
            </div>

            <label className="mt-6 flex items-start gap-3 p-3.5 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] border border-[#E2EAE6] dark:border-[#1F352E] cursor-pointer">
              <input
                type="checkbox"
                checked={loadDemo}
                onChange={(e) => setLoadDemo(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#123D32]"
              />
              <span className="text-xs text-[#172B24] dark:text-[#ECF3F0]">
                <strong>Pre-load 8 realistic demo commitments</strong>
                <span className="block text-[#64748B] dark:text-[#94ACA3] mt-0.5">
                  Includes laptop replacement dependency graph, overdue ₹2,499 refund, security deposit, and evidence vault.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-6 space-y-3">
            <button
              onClick={handleGuest}
              disabled={busy}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              <span>{busy ? 'Preparing workspace...' : 'Continue as Guest'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {!showNamedInput ? (
              <button
                onClick={() => setShowNamedInput(true)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-sm font-semibold text-[#172B24] dark:text-[#ECF3F0] hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28] transition-colors"
              >
                Personal Workspace Sign-In
              </button>
            ) : (
              <form onSubmit={handleNamed} className="space-y-2.5 pt-2 border-t border-[#E5ECE8] dark:border-[#1E332C]">
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Your name (e.g., Aarav Sharma)"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-white dark:bg-[#0F1D18] text-sm"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] rounded-xl bg-[#184E40] text-white text-sm font-semibold"
                >
                  Open Personal Workspace
                </button>
              </form>
            )}

            <p className="text-[11px] text-[#64748B] dark:text-[#869E95] text-center">
              Google Sign-In via Firebase Auth is optional and not configured in this local build. All local records persist across page reloads.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
