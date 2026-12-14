import React, {useState} from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Camera,
  CheckSquare,
  Download,
  FileArchive,
  FlaskConical,
  GitFork,
  Home,
  Moon,
  Play,
  Plug,
  Send,
  Settings,
  ShieldAlert,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import type {AppNotification, UserProfile} from '../types/pact';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';
import {t, type SupportedLang} from '../utils/i18n';

export type PactRoute =
  | 'home'
  | 'commitments'
  | 'detail'
  | 'capture'
  | 'graph'
  | 'risks'
  | 'vault'
  | 'actions'
  | 'assistant'
  | 'analytics'
  | 'connectors'
  | 'evaluations'
  | 'settings'
  | 'profile';

interface AppShellProps {
  route: PactRoute;
  onNavigate: (route: PactRoute) => void;
  user: UserProfile | null;
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onToggleTheme: () => void;
  onStartDemo: () => void;
  children: React.ReactNode;
}

export const PactMark: React.FC<{size?: number}> = ({size = 28}) => (
  <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true" className="shrink-0">
    <rect width="512" height="512" rx="112" fill="#123D32" />
    <path
      d="M156 156h124c56 0 96 36 96 88s-40 88-96 88h-60v64h-64V156zm64 116h56c22 0 36-11 36-28s-14-28-36-28h-56v56z"
      fill="#F5F7F5"
    />
    <circle cx="348" cy="348" r="56" fill="#79D8AE" />
    <path
      d="M324 348l17 17 34-36"
      fill="none"
      stroke="#123D32"
      strokeWidth="16"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const AppShell: React.FC<AppShellProps> = ({
  route,
  onNavigate,
  user,
  notifications,
  onMarkNotificationRead,
  onToggleTheme,
  onStartDemo,
  children,
}) => {
  const lang: SupportedLang = user?.preferences.language ?? 'en';
  const theme = user?.preferences.theme ?? 'light';
  const isOnline = useOnlineStatus();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showNotifs, setShowNotifs] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const unreadCount = notifications.filter((n) => !n.readStatus).length;

  const primaryDesktopNav: Array<{id: PactRoute; label: string; icon: React.ReactNode}> = [
    {id: 'home', label: t(lang, 'navHome'), icon: <Home className="w-4 h-4" />},
    {id: 'commitments', label: t(lang, 'navCommitments'), icon: <CheckSquare className="w-4 h-4" />},
    {id: 'capture', label: t(lang, 'navCapture'), icon: <Camera className="w-4 h-4" />},
    {id: 'graph', label: t(lang, 'navGraph'), icon: <GitFork className="w-4 h-4" />},
  ];

  const intelligenceDesktopNav: Array<{id: PactRoute; label: string; icon: React.ReactNode}> = [
    {id: 'risks', label: t(lang, 'navRisks'), icon: <ShieldAlert className="w-4 h-4" />},
    {id: 'vault', label: t(lang, 'navVault'), icon: <FileArchive className="w-4 h-4" />},
    {id: 'actions', label: t(lang, 'navActions'), icon: <Send className="w-4 h-4" />},
    {id: 'assistant', label: t(lang, 'navAssistant'), icon: <Bot className="w-4 h-4" />},
    {id: 'analytics', label: t(lang, 'navAnalytics'), icon: <BarChart3 className="w-4 h-4" />},
    {id: 'connectors', label: t(lang, 'navConnectors'), icon: <Plug className="w-4 h-4" />},
    {id: 'evaluations', label: t(lang, 'navEvals'), icon: <FlaskConical className="w-4 h-4" />},
    {id: 'settings', label: t(lang, 'navSettings'), icon: <Settings className="w-4 h-4" />},
  ];

  const mobileTabs: Array<{id: PactRoute; label: string; icon: React.ReactNode; isCenter?: boolean}> = [
    {id: 'home', label: t(lang, 'navHome'), icon: <Home className="w-5 h-5" />},
    {id: 'commitments', label: t(lang, 'navCommitments'), icon: <CheckSquare className="w-5 h-5" />},
    {id: 'capture', label: t(lang, 'navCapture'), icon: <Camera className="w-5 h-5" />, isCenter: true},
    {id: 'graph', label: t(lang, 'navGraph'), icon: <GitFork className="w-5 h-5" />},
    {id: 'profile', label: t(lang, 'navProfile'), icon: <User className="w-5 h-5" />},
  ];

  const routeTitle: Record<PactRoute, string> = {
    home: t(lang, 'navHome'),
    commitments: t(lang, 'navCommitments'),
    detail: 'Commitment details',
    capture: 'Smart capture',
    graph: 'Personal commitment graph',
    risks: t(lang, 'navRisks'),
    vault: t(lang, 'navVault'),
    actions: t(lang, 'navActions'),
    assistant: t(lang, 'navAssistant'),
    analytics: t(lang, 'navAnalytics'),
    connectors: t(lang, 'navConnectors'),
    evaluations: t(lang, 'navEvals'),
    settings: t(lang, 'navSettings'),
    profile: 'Account & tools',
  };

  return (
    <div className="min-h-screen flex bg-[#F5F7F5] text-[#172B24] dark:bg-[#0C1714] dark:text-[#ECF3F0]">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-[260px] lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#DCE4DF] dark:border-[#1E332C] bg-white dark:bg-[#11201B] z-30">
        <div className="h-16 px-6 flex items-center gap-3 border-b border-[#E5ECE8] dark:border-[#1E332C]">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#123D32]"
          >
            <PactMark size={30} />
            <span className="font-display text-lg font-extrabold tracking-tight text-[#123D32] dark:text-[#ECF3F0] whitespace-nowrap">
              PACT
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
            {primaryDesktopNav.map((item) => {
              const active = route === item.id || (item.id === 'commitments' && route === 'detail');
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                      : 'text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#EDF3EF] dark:hover:bg-[#1A2F28] hover:text-[#172B24] dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-4 border-t border-[#E5ECE8] dark:border-[#1E332C] space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-[#64748B] dark:text-[#869E95]">
              Intelligence & workspace
            </p>
            {intelligenceDesktopNav.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full min-h-[40px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#E4F7EE] text-[#123D32] dark:bg-[#1D3B31] dark:text-[#79D8AE]'
                      : 'text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#EDF3EF] dark:hover:bg-[#1A2F28] hover:text-[#172B24] dark:hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        <div className="p-4 border-t border-[#E5ECE8] dark:border-[#1E332C] space-y-2">
          <button
            onClick={onStartDemo}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#D2F0E2] dark:hover:bg-[#234539] transition-colors whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            <span>{t(lang, 'guidedDemo')}</span>
          </button>

          {!isInstalled && (isInstallable || isIOS) && (
            <button
              onClick={() => (isInstallable ? void install() : setShowIOSGuide(true))}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-medium text-[#172B24] dark:text-[#ECF3F0] flex items-center justify-center gap-2 hover:bg-[#F5F7F5] dark:hover:bg-[#182B25]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isIOS ? 'Install on iOS' : 'Install PACT App'}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-[260px] min-w-0">
        {/* Compact Top Bar (<= 56px on mobile, single row) */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 bg-white/90 dark:bg-[#11201B]/90 backdrop-blur-md border-b border-[#E5ECE8] dark:border-[#1E332C] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden flex items-center gap-2">
              <PactMark size={26} />
            </div>
            <h1 className="font-display text-base lg:text-lg font-bold text-[#172B24] dark:text-[#ECF3F0] truncate">
              {routeTitle[route]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={onStartDemo}
              className="lg:hidden min-h-[40px] px-3 py-1.5 rounded-lg bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Demo</span>
            </button>

            <button
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#EDF3EF] dark:hover:bg-[#1A2F28] transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="relative">
              <button
                onClick={() => setShowNotifs((v) => !v)}
                aria-label="Notifications"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#445B53] dark:text-[#A4B8B0] hover:bg-[#EDF3EF] dark:hover:bg-[#1A2F28] transition-colors relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-2 right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#243E35] shadow-xl p-4 z-50">
                  <div className="flex items-center justify-between pb-3 border-b border-[#E5ECE8] dark:border-[#1E332C]">
                    <span className="font-display text-sm font-bold">Notifications</span>
                    <button
                      onClick={() => setShowNotifs(false)}
                      className="text-xs text-[#64748B] hover:text-[#172B24] dark:hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <div className="mt-2 max-h-80 overflow-y-auto divide-y divide-[#EDF2EF] dark:divide-[#1E332C]">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#64748B]">No alerts right now.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-semibold ${
                                n.severity === 'critical'
                                  ? 'text-[#DC2626] dark:text-red-400'
                                  : n.severity === 'warning'
                                    ? 'text-[#D97706] dark:text-amber-400'
                                    : 'text-[#172B24] dark:text-[#ECF3F0]'
                              }`}
                            >
                              {n.title}
                            </p>
                            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3]">
                              {n.message}
                            </p>
                          </div>
                          {!n.readStatus && (
                            <button
                              onClick={() => onMarkNotificationRead(n.id)}
                              className="text-[11px] font-medium text-[#123D32] dark:text-[#79D8AE] whitespace-nowrap shrink-0"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={() => onNavigate('capture')}
              className="hidden sm:flex min-h-[40px] px-4 py-2 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] dark:hover:bg-[#A3E5C8] text-xs font-semibold items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{t(lang, 'navCapture')}</span>
            </button>
          </div>
        </header>

        {/* Offline Connectivity Banner */}
        {!isOnline && (
          <div className="bg-amber-600 text-white px-4 py-2 text-xs font-medium flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline mode — showing locally cached commitment records.</span>
          </div>
        )}

        {/* Main Viewport Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed 5-Destination Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#11201B]/95 backdrop-blur-md border-t border-[#DCE4DF] dark:border-[#1E332C] pb-safe"
      >
        <div className="grid grid-cols-5 items-center h-16 max-w-lg mx-auto px-1">
          {mobileTabs.map((tab) => {
            const active =
              route === tab.id ||
              (tab.id === 'commitments' && route === 'detail') ||
              (tab.id === 'profile' &&
                ['risks', 'vault', 'actions', 'assistant', 'analytics', 'connectors', 'evaluations', 'settings'].includes(
                  route,
                ));

            if (tab.isCenter) {
              return (
                <button
                  key={tab.id}
                  onClick={() => onNavigate(tab.id)}
                  className="flex flex-col items-center justify-center min-h-[48px] focus-visible:outline-2 focus-visible:outline-[#123D32]"
                >
                  <span className="w-11 h-11 rounded-2xl bg-[#123D32] dark:bg-[#79D8AE] text-white dark:text-[#0C1714] flex items-center justify-center shadow-sm">
                    {tab.icon}
                  </span>
                </button>
              );
            }

            return (
              <button
                key={tab.id}
                onClick={() => onNavigate(tab.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] gap-0.5 transition-colors ${
                  active
                    ? 'text-[#123D32] dark:text-[#79D8AE] font-semibold'
                    : 'text-[#64748B] dark:text-[#869E95]'
                }`}
              >
                {tab.icon}
                <span className="text-[10px] leading-tight whitespace-nowrap">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* iOS Safari PWA Guide Modal */}
      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#243E35] p-6">
            <h3 className="font-display text-base font-bold">Install PACT on iOS</h3>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#94ACA3]">
              1. Tap the <strong>Share</strong> icon in Safari.<br />
              2. Scroll down and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#123D32] text-white text-sm font-semibold"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export const ProfileHubPage: React.FC<{
  user: UserProfile | null;
  onNavigate: (route: PactRoute) => void;
  onStartDemo: () => void;
}> = ({user, onNavigate, onStartDemo}) => {
  const items: Array<{route: PactRoute; title: string; desc: string; icon: React.ReactNode}> = [
    {route: 'risks', title: 'Risk Intelligence', desc: 'Explainable priority scores, exposure & missing evidence', icon: <ShieldAlert className="w-5 h-5" />},
    {route: 'vault', title: 'Evidence Vault', desc: 'Receipts, screenshots, emails, transcripts & hashes', icon: <FileArchive className="w-5 h-5" />},
    {route: 'actions', title: 'Action Center', desc: 'Approve & share AI-drafted follow-ups & escalations', icon: <Send className="w-5 h-5" />},
    {route: 'assistant', title: 'AI Assistant', desc: 'Ask questions grounded strictly in your ledger', icon: <Bot className="w-5 h-5" />},
    {route: 'analytics', title: 'Analytics', desc: 'Real resolution rate, exposure & recovery trends', icon: <BarChart3 className="w-5 h-5" />},
    {route: 'connectors', title: 'Connectors & Android Spec', desc: '10 capture channels + Native Android simulator', icon: <Plug className="w-5 h-5" />},
    {route: 'evaluations', title: 'AI Evaluation Suite', desc: '104 labelled test cases & live Gemini benchmark', icon: <FlaskConical className="w-5 h-5" />},
    {route: 'settings', title: 'Settings & Privacy', desc: 'Language, quiet hours, export & data controls', icon: <Settings className="w-5 h-5" />},
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold">{user?.displayName ?? 'Guest Workspace'}</h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94ACA3]">
            {user?.isGuest ? 'Isolated guest demonstration workspace' : 'Local persistent workspace'} · Timezone:{' '}
            {user?.preferences.timezone ?? 'Asia/Kolkata'}
          </p>
        </div>
        <button
          onClick={onStartDemo}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Activity className="w-4 h-4" />
          <span>Launch 3-Minute Guided Demo</span>
        </button>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((item) => (
          <button
            key={item.route}
            onClick={() => onNavigate(item.route)}
            className="text-left rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-4 hover:border-[#123D32] dark:hover:border-[#79D8AE] transition-colors flex items-start gap-3.5 min-h-[76px]"
          >
            <div className="w-10 h-10 rounded-xl bg-[#EDF5F1] dark:bg-[#1B332B] text-[#123D32] dark:text-[#79D8AE] flex items-center justify-center shrink-0">
              {item.icon}
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm font-bold text-[#172B24] dark:text-[#ECF3F0]">
                {item.title}
              </p>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3]">{item.desc}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
