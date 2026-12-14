import React, {useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Camera,
  FileText,
  GitFork,
  Mic,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {AnalyticsSummary} from '../services/api';
import type {Commitment, UserProfile} from '../types/pact';
import {CommitmentStatus} from '../types/pact';
import type {PactRoute} from '../components/AppShell';
import {formatCurrency, formatShortDate, formatStatusLabel, riskTextColor, statusTextColor} from '../utils/format';
import {t, type SupportedLang} from '../utils/i18n';

interface HomeDashboardProps {
  user: UserProfile | null;
  commitments: Array<Commitment & {evidenceCount?: number}>;
  analytics: AnalyticsSummary | null;
  dailySummary: string;
  summaryLoading: boolean;
  onRefreshSummary: () => Promise<void>;
  onNavigate: (route: PactRoute) => void;
  onSelectCommitment: (id: string) => void;
  onLaunchCaptureMode: (mode: 'camera' | 'voice' | 'screenshot' | 'document' | 'text') => void;
  onLoadDemo: () => Promise<void>;
  onStartDemo: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  user,
  commitments,
  analytics,
  dailySummary,
  summaryLoading,
  onRefreshSummary,
  onNavigate,
  onSelectCommitment,
  onLaunchCaptureMode,
  onLoadDemo,
  onStartDemo,
}) => {
  const lang: SupportedLang = user?.preferences.language ?? 'en';
  const [loadingDemo, setLoadingDemo] = useState(false);

  const activeCommitments = commitments.filter(
    (c) =>
      c.status !== CommitmentStatus.RESOLVED &&
      c.status !== CommitmentStatus.CANCELLED &&
      c.status !== CommitmentStatus.ARCHIVED,
  );
  const overdueList = commitments.filter((c) => c.status === CommitmentStatus.OVERDUE);
  const upcomingList = activeCommitments.filter((c) => c.deadline !== null).slice(0, 4);
  const highestRisk = activeCommitments.slice().sort((a, b) => b.riskScore - a.riskScore)[0] ?? null;

  const handleLoadDemoClick = async () => {
    setLoadingDemo(true);
    try {
      await onLoadDemo();
    } finally {
      setLoadingDemo(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Primary Hero Strip */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#64748B] dark:text-[#94ACA3]">
            {user?.isGuest ? 'Guest workspace' : 'Personal accountability ledger'}
            {analytics?.containsDemoData ? ' · Includes labelled demo records' : ''}
          </p>
          <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#172B24] dark:text-[#ECF3F0]">
            Welcome back, {user?.displayName ?? 'Guest'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {commitments.length === 0 && (
            <button
              onClick={handleLoadDemoClick}
              disabled={loadingDemo}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] text-sm font-semibold hover:bg-[#E4F7EE] dark:hover:bg-[#19332A] transition-colors whitespace-nowrap"
            >
              {loadingDemo ? 'Loading...' : t(lang, 'loadDemo')}
            </button>
          )}
          <button
            onClick={onStartDemo}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-sm font-semibold flex items-center gap-2 hover:bg-[#D2F0E2] dark:hover:bg-[#234539] transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>{t(lang, 'guidedDemo')}</span>
          </button>
          <button
            onClick={() => onLaunchCaptureMode('camera')}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Camera className="w-4 h-4" />
            <span>{t(lang, 'quickCapture')}</span>
          </button>
        </div>
      </section>

      {/* Primary KPI Strip (Strict Financial Accuracy: never label outstanding as money saved) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[#123D32] text-white p-5">
          <p className="text-xs text-[#A3E5C8] font-medium">{t(lang, 'outstandingTitle')}</p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold tabular-nums">
            {formatCurrency(analytics?.outstandingFinancialValue ?? 0)}
          </p>
          <p className="mt-2 text-xs text-[#CBE6D8]">
            Across {activeCommitments.length} open commitment{activeCommitments.length === 1 ? '' : 's'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] font-medium">
            {t(lang, 'recoveredTitle')}
          </p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-bold text-[#15803D] dark:text-emerald-400 tabular-nums">
            {formatCurrency(analytics?.confirmedRecoveredAmount ?? 0)}
          </p>
          <p className="mt-2 text-xs text-[#64748B] dark:text-[#94ACA3]">
            Strictly from user-confirmed payouts
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] font-medium">
            Active &amp; overdue
          </p>
          <div className="mt-2 flex items-baseline gap-4 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-bold text-[#172B24] dark:text-[#ECF3F0]">
              {analytics?.activeCount ?? activeCommitments.length}
            </span>
            <span className="text-sm font-semibold text-[#DC2626] dark:text-red-400">
              {overdueList.length} overdue
            </span>
          </div>
          <p className="mt-2 text-xs text-[#64748B] dark:text-[#94ACA3]">
            {upcomingList.length} with upcoming deadlines
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] font-medium">
            {t(lang, 'resolvedLabel')} commitments
          </p>
          <div className="mt-2 flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-2xl sm:text-3xl font-bold text-[#172B24] dark:text-[#ECF3F0]">
              {analytics?.resolvedCount ?? 0}
            </span>
            <span className="text-xs text-[#64748B] dark:text-[#94ACA3]">
              {analytics?.resolutionRate ?? 0}% rate
            </span>
          </div>
          <p className="mt-2 text-xs text-[#64748B] dark:text-[#94ACA3]">
            {commitments.length} total tracked in ledger
          </p>
        </div>
      </section>

      {/* Two-Column Core Intelligence Grid: AI Daily Briefing + Highest-Priority Risk */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#123D32] dark:text-[#79D8AE]">
                <Sparkles className="w-4 h-4" />
                <h3 className="font-display text-base font-bold">{t(lang, 'dailyBriefing')}</h3>
              </div>
              <button
                onClick={() => void onRefreshSummary()}
                disabled={summaryLoading}
                className="min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#EDF3EF] dark:hover:bg-[#1A2F28] flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${summaryLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {summaryLoading ? (
              <div className="mt-4 space-y-2.5 animate-pulse">
                <div className="h-3.5 bg-[#E5ECE8] dark:bg-[#1E332C] rounded w-11/12" />
                <div className="h-3.5 bg-[#E5ECE8] dark:bg-[#1E332C] rounded w-9/12" />
              </div>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-[#2C423B] dark:text-[#C5D6CF]">
                {dailySummary ||
                  'Capture a receipt, screenshot, or voice statement to receive a grounded daily accountability summary.'}
              </p>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-[#E5ECE8] dark:border-[#1E332C] flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('assistant')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EDF5F1] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#DCEEE6]"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Ask PACT Assistant</span>
            </button>
            <button
              onClick={() => onNavigate('actions')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold text-[#172B24] dark:text-[#ECF3F0] flex items-center gap-1.5 hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Open Action Center</span>
            </button>
          </div>
        </div>

        {/* Highest-Priority Risk Card */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#DC2626] dark:text-red-400">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="font-display text-base font-bold">{t(lang, 'highestRisk')}</h3>
              </div>
              {highestRisk && (
                <span className={`font-mono text-xs font-semibold tabular-nums ${riskTextColor(highestRisk.riskCategory)}`}>
                  {highestRisk.riskCategory} · {highestRisk.riskScore}/100
                </span>
              )}
            </div>

            {highestRisk ? (
              <div className="mt-3">
                <button
                  onClick={() => onSelectCommitment(highestRisk.id)}
                  className="text-left group"
                >
                  <p className="font-display text-lg font-bold text-[#172B24] dark:text-[#ECF3F0] group-hover:text-[#123D32] dark:group-hover:text-[#79D8AE]">
                    {highestRisk.title}
                  </p>
                </button>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
                  {highestRisk.responsibleParty} · Due {formatShortDate(highestRisk.deadline)}
                  {highestRisk.amount ? ` · ${formatCurrency(highestRisk.amount, highestRisk.currency)}` : ''}
                </p>
                {highestRisk.riskFactors.length > 0 && (
                  <ul className="mt-3 space-y-1.5 text-xs text-[#445B53] dark:text-[#A4B8B0]">
                    {highestRisk.riskFactors.slice(0, 2).map((f) => (
                      <li key={f.code}>• {f.label}: {f.reason}</li>
                    ))}
                  </ul>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#64748B] dark:text-[#94ACA3]">
                No high-priority risks detected. All tracked commitments are on track or resolved.
              </p>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-[#E5ECE8] dark:border-[#1E332C] flex items-center justify-between gap-2">
            <button
              onClick={() => onNavigate('graph')}
              className="text-xs font-semibold text-[#123D32] dark:text-[#79D8AE] flex items-center gap-1 hover:underline"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Inspect dependency graph</span>
            </button>
            <button
              onClick={() => onNavigate('risks')}
              className="text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] flex items-center gap-1 hover:text-[#172B24] dark:hover:text-white"
            >
              <span>All risks</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Quick Capture 5-Channel Strip */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display text-sm font-bold text-[#172B24] dark:text-[#ECF3F0]">
            Capture a new commitment
          </h3>
          <span className="text-xs text-[#64748B] dark:text-[#94ACA3]">
            Powered by Gemini structured extraction
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            {mode: 'camera' as const, label: 'Camera', icon: <Camera className="w-4 h-4" />},
            {mode: 'voice' as const, label: 'Voice', icon: <Mic className="w-4 h-4" />},
            {mode: 'screenshot' as const, label: 'Screenshot', icon: <Upload className="w-4 h-4" />},
            {mode: 'document' as const, label: 'Document', icon: <FileText className="w-4 h-4" />},
            {mode: 'text' as const, label: 'Paste text', icon: <Sparkles className="w-4 h-4" />},
          ].map((item) => (
            <button
              key={item.mode}
              onClick={() => onLaunchCaptureMode(item.mode)}
              className="min-h-[48px] px-3 py-2.5 rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] hover:bg-[#E4F7EE] dark:hover:bg-[#1A352C] border border-[#E2EAE6] dark:border-[#1F352E] text-xs font-semibold text-[#172B24] dark:text-[#ECF3F0] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <span className="text-[#123D32] dark:text-[#79D8AE]">{item.icon}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Commitments & Upcoming Deadlines */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5ECE8] dark:border-[#1E332C] flex items-center justify-between">
          <h3 className="font-display text-base font-bold">{t(lang, 'recentActivity')}</h3>
          <button
            onClick={() => onNavigate('commitments')}
            className="text-xs font-semibold text-[#123D32] dark:text-[#79D8AE] flex items-center gap-1 hover:underline"
          >
            <span>View ledger ({commitments.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {commitments.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-[#172B24] dark:text-[#ECF3F0]">
              Your commitment ledger is empty
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
              Capture a refund receipt, record a verbal promise, or load the 8-item demo dataset to explore PACT.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onLaunchCaptureMode('camera')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold"
              >
                Capture first commitment
              </button>
              <button
                onClick={handleLoadDemoClick}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold"
              >
                Load demo dataset
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#EDF2EF] dark:divide-[#1E332C]">
            {commitments.slice(0, 6).map((c) => (
              <button
                key={c.id}
                onClick={() => onSelectCommitment(c.id)}
                className="w-full px-5 py-4 text-left hover:bg-[#F8FAF8] dark:hover:bg-[#172B24] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[#172B24] dark:text-[#ECF3F0] truncate">
                    {c.title}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3] truncate">
                    {c.responsibleParty} · Due {formatShortDate(c.deadline)} · {c.evidenceCount ?? 0} evidence
                    {c.isDemo ? ' · Demo' : ''}
                  </p>
                </div>

                <div className="flex items-center gap-4 shrink-0 text-xs font-medium">
                  <span className="font-mono font-semibold text-[#172B24] dark:text-[#ECF3F0] tabular-nums">
                    {formatCurrency(c.amount, c.currency)}
                  </span>
                  <span className={`font-semibold ${statusTextColor(c.status)}`}>
                    {formatStatusLabel(c.status)}
                  </span>
                  <span className={`font-mono tabular-nums ${riskTextColor(c.riskCategory)}`}>
                    {c.riskCategory}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
