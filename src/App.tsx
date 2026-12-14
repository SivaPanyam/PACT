import React, {Component, useCallback, useEffect, useState} from 'react';
import {AppShell, ProfileHubPage, type PactRoute} from './components/AppShell';
import {GuidedDemoModal} from './components/GuidedDemoModal';
import {OnboardingPage} from './pages/OnboardingPage';
import {HomeDashboard} from './pages/HomeDashboard';
import {SmartCapturePage, type CaptureTab} from './pages/SmartCapturePage';
import {CommitmentLedgerPage} from './pages/CommitmentLedgerPage';
import {CommitmentDetailPage} from './pages/CommitmentDetailPage';
import {CommitmentGraphPage} from './pages/CommitmentGraphPage';
import {RiskIntelligencePage} from './pages/RiskIntelligencePage';
import {EvidenceVaultPage} from './pages/EvidenceVaultPage';
import {ActionCenterPage} from './pages/ActionCenterPage';
import {AssistantPage} from './pages/AssistantPage';
import {AnalyticsPage} from './pages/AnalyticsPage';
import {ConnectorsPage} from './pages/ConnectorsPage';
import {EvaluationsPage} from './pages/EvaluationsPage';
import {SettingsPage} from './pages/SettingsPage';
import {pactApi, type AnalyticsSummary} from './services/api';
import type {AppNotification, Commitment, UserProfile} from './types/pact';

class ErrorBoundary extends Component<
  {children: React.ReactNode},
  {hasError: boolean; message: string}
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error) {
    return {hasError: true, message: error.message || 'Unexpected application error'};
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F5F7F5] dark:bg-[#0C1714] p-6">
          <div className="max-w-md rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#243E35] p-6 space-y-3">
            <h1 className="font-display text-lg font-bold text-[#172B24] dark:text-[#ECF3F0]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#64748B] dark:text-[#94ACA3]">{this.state.message}</p>
            <button
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-4 rounded-xl bg-[#123D32] text-white text-sm font-semibold"
            >
              Reload PACT
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [route, setRoute] = useState<PactRoute>('home');
  const [selectedCommitmentId, setSelectedCommitmentId] = useState<string | null>(null);
  const [captureMode, setCaptureMode] = useState<CaptureTab>('camera');
  const [sharedCaptureText, setSharedCaptureText] = useState<string>('');
  const [graphSimulateId, setGraphSimulateId] = useState<string | null>(null);
  const [actionCommitmentId, setActionCommitmentId] = useState<string | null>(null);
  const [demoModalOpen, setDemoModalOpen] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [commitments, setCommitments] = useState<Array<Commitment & {evidenceCount?: number}>>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [dailySummary, setDailySummary] = useState<string>('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [bootstrapping, setBootstrapping] = useState(false);

  // Sync Tailwind v4 dark class on <html>
  useEffect(() => {
    const theme = user?.preferences.theme ?? 'light';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [user?.preferences.theme]);

  // Capture incoming PWA Web Share Target parameters
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedText = [params.get('title'), params.get('text'), params.get('url')]
      .filter(Boolean)
      .join(' — ');
    if (params.get('capture') === 'shared' && sharedText) {
      setSharedCaptureText(sharedText);
      setCaptureMode('text');
      setRoute('capture');
      window.history.replaceState({}, '', '/');
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    const [profileRes, commRes, analyticsRes, notifRes] = await Promise.all([
      pactApi.getProfile(),
      pactApi.getCommitments(),
      pactApi.getAnalytics(),
      pactApi.getNotifications(),
    ]);
    setUser(profileRes.user);
    setCommitments(commRes.commitments);
    setAnalytics(analyticsRes);
    setNotifications(notifRes.notifications);
  }, []);

  const refreshSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const res = await pactApi.getDailySummary();
      setDailySummary(res.summary);
    } catch {
      setDailySummary(
        'Review overdue and high-risk commitments first, verify any incoming payment receipts, and follow up before downstream deadlines are impacted.',
      );
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  // Verify existing HttpOnly signed session on initial load (no localStorage credentials)
  useEffect(() => {
    let active = true;
    void pactApi
      .authMe()
      .then(async (session) => {
        if (!active) return;
        if (session) {
          setUser(session.user);
          setAuthenticated(true);
          setBootstrapping(true);
          try {
            await refreshWorkspace();
            void refreshSummary();
          } finally {
            if (active) setBootstrapping(false);
          }
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [refreshWorkspace, refreshSummary]);

  const handleEnterGuest = async (loadDemo: boolean) => {
    const session = await pactApi.authGuest(loadDemo);
    setUser(session.user);
    setAuthenticated(true);
    await refreshWorkspace();
    void refreshSummary();
  };

  const handleRegisterAccount = async (payload: {
    email: string;
    password: string;
    displayName: string;
  }) => {
    const session = await pactApi.authRegister(payload);
    setUser(session.user);
    setAuthenticated(true);
    await refreshWorkspace();
  };

  const handleLoginAccount = async (payload: {email: string; password: string}) => {
    const session = await pactApi.authLogin(payload);
    setUser(session.user);
    setAuthenticated(true);
    await refreshWorkspace();
    void refreshSummary();
  };

  const handleSignOut = async () => {
    await pactApi.authLogout();
    setAuthenticated(false);
    setUser(null);
    setCommitments([]);
    setAnalytics(null);
    setNotifications([]);
    setDailySummary('');
    setRoute('home');
  };

  const handleToggleTheme = async () => {
    const next = user?.preferences.theme === 'dark' ? 'light' : 'dark';
    const res = await pactApi.updateProfile({theme: next});
    setUser(res.user);
  };

  const handleMarkNotificationRead = async (id: string) => {
    await pactApi.markNotificationRead(id, true);
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? {...n, readStatus: true} : n)),
    );
  };

  const handleSelectCommitment = (id: string) => {
    setSelectedCommitmentId(id);
    setRoute('detail');
  };

  const handleLoadDemo = async () => {
    await pactApi.loadDemoData(false);
    await refreshWorkspace();
    void refreshSummary();
  };

  const handleResetDemo = async () => {
    await pactApi.resetDemoData();
    await refreshWorkspace();
  };

  const handleNavigate = (next: PactRoute) => {
    if (next !== 'capture') {
      setSharedCaptureText('');
    }
    if (next !== 'graph') {
      setGraphSimulateId(null);
    }
    setRoute(next);
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F7F5] dark:bg-[#0C1714] text-sm text-[#64748B] dark:text-[#94ACA3]">
        Verifying PACT session...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <ErrorBoundary>
        <OnboardingPage
          onEnterGuest={handleEnterGuest}
          onRegisterAccount={handleRegisterAccount}
          onLoginAccount={handleLoginAccount}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <AppShell
        route={route}
        onNavigate={handleNavigate}
        user={user}
        notifications={notifications}
        onMarkNotificationRead={(id) => void handleMarkNotificationRead(id)}
        onToggleTheme={() => void handleToggleTheme()}
        onStartDemo={() => setDemoModalOpen(true)}
      >
        {bootstrapping ? (
          <div className="py-16 text-center text-sm text-[#64748B] dark:text-[#94ACA3]">
            Loading your PACT workspace...
          </div>
        ) : (
          <>
            {route === 'home' && (
              <HomeDashboard
                user={user}
                commitments={commitments}
                analytics={analytics}
                dailySummary={dailySummary}
                summaryLoading={summaryLoading}
                onRefreshSummary={refreshSummary}
                onNavigate={handleNavigate}
                onSelectCommitment={handleSelectCommitment}
                onLaunchCaptureMode={(mode) => {
                  setCaptureMode(mode);
                  setSharedCaptureText('');
                  setRoute('capture');
                }}
                onLoadDemo={handleLoadDemo}
                onStartDemo={() => setDemoModalOpen(true)}
              />
            )}

            {route === 'commitments' && (
              <CommitmentLedgerPage
                commitments={commitments}
                onSelect={handleSelectCommitment}
                onNewCapture={() => {
                  setCaptureMode('camera');
                  setRoute('capture');
                }}
              />
            )}

            {route === 'detail' && selectedCommitmentId && (
              <CommitmentDetailPage
                commitmentId={selectedCommitmentId}
                onBack={() => setRoute('commitments')}
                onPrepareFollowUp={(id) => {
                  setActionCommitmentId(id);
                  setRoute('actions');
                }}
                onOpenGraph={(id) => {
                  setGraphSimulateId(id);
                  setRoute('graph');
                }}
                onMutated={refreshWorkspace}
              />
            )}

            {route === 'capture' && (
              <SmartCapturePage
                initialMode={captureMode}
                initialSharedText={sharedCaptureText}
                onSaved={async (id) => {
                  await refreshWorkspace();
                  setSharedCaptureText('');
                  setSelectedCommitmentId(id);
                  setRoute('detail');
                }}
              />
            )}

            {route === 'graph' && (
              <CommitmentGraphPage
                commitments={commitments}
                initialSimulateId={graphSimulateId}
                onSelectCommitment={handleSelectCommitment}
                onMutated={refreshWorkspace}
              />
            )}

            {route === 'risks' && (
              <RiskIntelligencePage
                onSelectCommitment={handleSelectCommitment}
                onOpenGraph={(id) => {
                  setGraphSimulateId(id);
                  setRoute('graph');
                }}
              />
            )}

            {route === 'vault' && (
              <EvidenceVaultPage commitments={commitments} onMutated={refreshWorkspace} />
            )}

            {route === 'actions' && (
              <ActionCenterPage
                commitments={commitments}
                initialCommitmentId={actionCommitmentId}
              />
            )}

            {route === 'assistant' && (
              <AssistantPage
                commitments={commitments}
                onSelectCommitment={handleSelectCommitment}
              />
            )}

            {route === 'analytics' && (
              <AnalyticsPage analytics={analytics} onLoadDemo={handleLoadDemo} />
            )}

            {route === 'connectors' && (
              <ConnectorsPage
                onSendToCapture={(text) => {
                  setSharedCaptureText(text);
                  setCaptureMode('text');
                  setRoute('capture');
                }}
                onOpenGraph={() => setRoute('graph')}
                onMutated={refreshWorkspace}
              />
            )}

            {route === 'evaluations' && <EvaluationsPage />}

            {route === 'settings' && (
              <SettingsPage
                user={user}
                onProfileUpdated={setUser}
                onLoadDemo={handleLoadDemo}
                onResetDemo={handleResetDemo}
                onDataCleared={refreshWorkspace}
                onSignOut={handleSignOut}
              />
            )}

            {route === 'profile' && (
              <ProfileHubPage
                user={user}
                onNavigate={handleNavigate}
                onStartDemo={() => setDemoModalOpen(true)}
              />
            )}
          </>
        )}
      </AppShell>

      <GuidedDemoModal
        open={demoModalOpen}
        commitments={commitments}
        onClose={() => setDemoModalOpen(false)}
        onLoadDemo={handleLoadDemo}
        onOpenGraphWithCascade={(id) => {
          setGraphSimulateId(id);
          setRoute('graph');
        }}
        onOpenConnectors={() => setRoute('connectors')}
        onMutated={refreshWorkspace}
      />
    </ErrorBoundary>
  );
}
