import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Mail,
  Plug,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Unplug,
} from 'lucide-react';
import {pactApi} from '../services/api';
import type {CapturePipelineResponse, ConnectorRecord} from '../types/pact';
import {formatShortDate} from '../utils/format';

interface ConnectorsPageProps {
  onSendToCapture: (text: string) => void;
  onOpenGraph: () => void;
  onMutated: () => Promise<void>;
}

const SIMULATED_ANDROID_NOTIFICATIONS = [
  {
    id: 'otp',
    app: 'HDFC Bank SMS',
    title: 'Security OTP (Should Be Blocked Locally)',
    body: 'Your OTP for transaction of Rs. 4,500 is 839201. Do not share this code with anyone.',
    expected: 'Blocked locally by privacy filter — never sent to Gemini',
  },
  {
    id: 'refund',
    app: 'Flipkart Support',
    title: 'Return Pickup & Refund Promise',
    body: 'Return picked up for Order #OD-99210. Your refund of Rs 1,899 will be credited to original UPI within 4 business days.',
    expected: 'Passes relevance filter -> Gemini extracts refund commitment',
  },
  {
    id: 'courier',
    app: 'BlueDart Express',
    title: 'Rescheduled Delivery Commitment',
    body: 'We missed you today. Your replacement monitor parcel AWB 4491029 will be delivered tomorrow by 6 PM.',
    expected: 'Passes relevance filter -> Gemini extracts delivery commitment',
  },
];

export const ConnectorsPage: React.FC<ConnectorsPageProps> = ({
  onSendToCapture,
  onOpenGraph,
  onMutated,
}) => {
  const [connectors, setConnectors] = useState<ConnectorRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [gmailSamples, setGmailSamples] = useState<
    Array<{sourceReference: string; text: string}>
  >([]);
  const [calendarEvents, setCalendarEvents] = useState<
    Array<{label: string; date: string; suggestedDependencyReason: string}>
  >([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Android Notification Simulator state
  const [simRunningId, setSimRunningId] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<{
    app: string;
    response: CapturePipelineResponse;
  } | null>(null);
  const [customSimText, setCustomSimText] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await pactApi.getConnectors();
      setConnectors(res.connectors);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleConnect = async (provider: string) => {
    setBusyProvider(provider);
    setStatusMessage(null);
    try {
      const res = await pactApi.connectConnector(provider);
      setStatusMessage(
        res.demoMode
          ? `${res.connector.name} enabled in transparent Demo Mode (no live OAuth credentials configured on server).`
          : `${res.connector.name} status updated: ${res.connector.status}.`,
      );
      await load();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to connect channel.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSync = async (provider: string) => {
    setBusyProvider(provider);
    setStatusMessage(null);
    try {
      const res = await pactApi.syncConnector(provider);
      if (res.discoveredSamples && res.discoveredSamples.length > 0) {
        setGmailSamples(res.discoveredSamples);
      }
      if (res.discoveredEvents && res.discoveredEvents.length > 0) {
        setCalendarEvents(res.discoveredEvents);
      }
      setStatusMessage(
        res.isDemoSync
          ? `${res.connector.name} completed a Demo Mode sync — review discovered items below.`
          : `${res.connector.name} synchronized.`,
      );
      await load();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = async (provider: string) => {
    setBusyProvider(provider);
    setStatusMessage(null);
    try {
      const res = await pactApi.disconnectConnector(provider);
      setStatusMessage(`${res.connector.name} disconnected.`);
      if (provider === 'gmail') setGmailSamples([]);
      if (provider === 'google_calendar') setCalendarEvents([]);
      await load();
    } finally {
      setBusyProvider(null);
    }
  };

  const handleSimulateNotification = async (id: string, app: string, text: string) => {
    if (!text.trim()) return;
    setSimRunningId(id);
    setSimResult(null);
    try {
      const res = await pactApi.captureText(text, 'notification_sim');
      setSimResult({app, response: res});
    } finally {
      setSimRunningId(null);
    }
  };

  const handleImportCalendarEventToGraph = async (ev: {label: string; date: string}) => {
    const {commitments} = await pactApi.getCommitments();
    const anchor = commitments[0];
    if (!anchor) {
      setStatusMessage('Add or load at least one commitment before linking a calendar event.');
      return;
    }
    await pactApi.createDependency({
      sourceNodeId: anchor.id,
      targetNodeId: `cal-node-${Date.now()}`,
      relationshipType: 'Depends on',
      confirmedByUser: true,
      newTargetNode: {
        type: 'Calendar event',
        label: ev.label,
        subtitle: 'Imported from Calendar Demo Sync',
        date: ev.date,
      },
    });
    await onMutated();
    setStatusMessage(`Added "${ev.label}" to your Personal Commitment Graph.`);
    onOpenGraph();
  };

  const statusTone = (status: ConnectorRecord['status']): string => {
    switch (status) {
      case 'Connected':
        return 'text-[#15803D] dark:text-emerald-400';
      case 'Demo mode':
        return 'text-[#D97706] dark:text-amber-400';
      case 'Native application required':
      case 'Permission required':
        return 'text-[#64748B] dark:text-[#94ACA3]';
      case 'Error':
        return 'text-[#DC2626] dark:text-red-400';
      default:
        return 'text-[#445B53] dark:text-[#94ACA3]';
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold">Capture channels & connectors</h2>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B] dark:text-[#94ACA3]">
              Every connector reports its exact runtime capability honestly—no silent mocks or
              hidden background scraping.
            </p>
          </div>
          <button
            onClick={() => void load()}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-2 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh status</span>
          </button>
        </div>

        {statusMessage && (
          <div className="mt-4 rounded-xl bg-[#EDF5F1] dark:bg-[#182E26] border border-[#CBE5D8] dark:border-[#254539] px-4 py-3 text-xs sm:text-sm text-[#123D32] dark:text-[#79D8AE]">
            {statusMessage}
          </div>
        )}
      </section>

      {/* Connector Cards Grid */}
      {loading ? (
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-8 text-center text-sm text-[#64748B]">
          Loading connectors...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {connectors.map((c) => {
            const isBusy = busyProvider === c.provider;
            const canConnect =
              c.implementationTier === 'requires_config' ||
              c.implementationTier === 'demo_simulation';
            const canSync = c.provider === 'gmail' || c.provider === 'google_calendar';
            const isConnectedOrDemo = c.status === 'Connected' || c.status === 'Demo mode';

            return (
              <article
                key={c.id}
                className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#172B24] dark:text-[#ECF3F0]">
                        {c.name}
                      </h3>
                      <p className={`mt-0.5 text-xs font-semibold ${statusTone(c.status)}`}>
                        {c.status}
                        {c.lastSync ? ` · Last sync ${formatShortDate(c.lastSync)}` : ''}
                      </p>
                    </div>
                    <Plug className="w-4 h-4 text-[#64748B] shrink-0" />
                  </div>

                  <p className="mt-2.5 text-xs text-[#445B53] dark:text-[#B4C6BE] leading-relaxed">
                    {c.purpose}
                  </p>

                  <div className="mt-3 pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C] space-y-1 text-[11px] text-[#64748B] dark:text-[#8CA39A]">
                    <p>
                      <span className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                        Permissions:
                      </span>{' '}
                      {c.permissionRequirements}
                    </p>
                    <p>
                      <span className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                        Privacy:
                      </span>{' '}
                      {c.privacyNote}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canConnect && !isConnectedOrDemo && (
                    <button
                      disabled={isBusy}
                      onClick={() => void handleConnect(c.provider)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold disabled:opacity-50"
                    >
                      {isBusy ? 'Connecting...' : 'Enable Demo Sync'}
                    </button>
                  )}

                  {canSync && isConnectedOrDemo && (
                    <button
                      disabled={isBusy}
                      onClick={() => void handleSync(c.provider)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E4F7EE] dark:bg-[#1B382E] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                      <span>Run demo sync</span>
                    </button>
                  )}

                  {canConnect && isConnectedOrDemo && (
                    <button
                      disabled={isBusy}
                      onClick={() => void handleDisconnect(c.provider)}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-medium text-[#64748B] hover:text-[#DC2626] flex items-center gap-1.5"
                    >
                      <Unplug className="w-3.5 h-3.5" />
                      <span>Disconnect</span>
                    </button>
                  )}

                  {c.implementationTier === 'live' && (
                    <span className="text-[11px] font-medium text-[#15803D] dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Available directly in Smart Capture
                    </span>
                  )}

                  {c.implementationTier === 'native_android' && (
                    <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94ACA3]">
                      Use simulator below · Full Kotlin spec in /android-companion
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Discovered Gmail Demo Messages */}
      {gmailSamples.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
            <h3 className="font-display text-sm font-bold">
              Gmail Demo Sync — Candidate commitment emails
            </h3>
          </div>
          <div className="space-y-3">
            {gmailSamples.map((s) => (
              <div
                key={s.sourceReference}
                className="rounded-xl border border-[#E5ECE8] dark:border-[#1E332C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#123D32] dark:text-[#79D8AE]">
                    {s.sourceReference}
                  </p>
                  <p className="mt-1 text-xs text-[#445B53] dark:text-[#B4C6BE]">{s.text}</p>
                </div>
                <button
                  onClick={() => onSendToCapture(s.text)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                >
                  <span>Extract in Capture</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Discovered Calendar Demo Events */}
      {calendarEvents.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
            <h3 className="font-display text-sm font-bold">
              Google Calendar Demo Sync — Upcoming events for dependency mapping
            </h3>
          </div>
          <div className="space-y-3">
            {calendarEvents.map((ev) => (
              <div
                key={ev.label}
                className="rounded-xl border border-[#E5ECE8] dark:border-[#1E332C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                    {ev.label} · {formatShortDate(ev.date)}
                  </p>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3]">
                    {ev.suggestedDependencyReason}
                  </p>
                </div>
                <button
                  onClick={() => void handleImportCalendarEventToGraph(ev)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold shrink-0 whitespace-nowrap"
                >
                  Link to Graph
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Dedicated Native Android Companion & Notification Simulator */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EDF5F1] dark:bg-[#1B332B] text-[#123D32] dark:text-[#79D8AE] flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold">
              Native Android Companion & Notification Simulator (Demo Simulation)
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B] dark:text-[#94ACA3]">
              Browser apps cannot read OS notifications. In production, the PACT Android Companion
              (Kotlin + Jetpack Compose +{' '}
              <code className="font-mono text-xs">NotificationListenerService</code>) filters OTPs
              and banking secrets strictly on-device before syncing approved alerts. Test that exact
              pipeline below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {SIMULATED_ANDROID_NOTIFICATIONS.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-[#E5ECE8] dark:border-[#1E332C] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="text-[11px] font-semibold text-[#123D32] dark:text-[#79D8AE]">
                  {item.app}
                </p>
                <p className="mt-0.5 text-xs font-bold text-[#172B24] dark:text-[#ECF3F0]">
                  {item.title}
                </p>
                <p className="mt-1.5 text-xs text-[#445B53] dark:text-[#B4C6BE]">"{item.body}"</p>
                <p className="mt-2 text-[11px] text-[#64748B] dark:text-[#8CA39A]">
                  {item.expected}
                </p>
              </div>
              <button
                disabled={simRunningId !== null}
                onClick={() => void handleSimulateNotification(item.id, item.app, item.body)}
                className="min-h-[40px] w-full px-3 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold disabled:opacity-50"
              >
                {simRunningId === item.id ? 'Processing...' : 'Simulate Android alert'}
              </button>
            </div>
          ))}
        </div>

        {/* Custom Notification Test */}
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={customSimText}
            onChange={(e) => setCustomSimText(e.target.value)}
            placeholder="Or type any simulated Android notification / SMS message..."
            className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-sm"
          />
          <button
            disabled={simRunningId !== null || !customSimText.trim()}
            onClick={() =>
              void handleSimulateNotification('custom', 'Custom Android Alert', customSimText)
            }
            className="min-h-[44px] px-4 rounded-xl border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            Test pipeline
          </button>
        </div>

        {/* Simulator Result */}
        {simResult && (
          <div className="rounded-xl border border-[#CBE5D8] dark:border-[#254539] bg-[#F4FAF7] dark:bg-[#10211B] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                {simResult.response.relevancePassed ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
                )}
                <span>
                  {simResult.app} —{' '}
                  {simResult.response.relevancePassed
                    ? `${simResult.response.commitments.length} commitment(s) extracted (${simResult.response.modelIdentifier}, ${simResult.response.latencyMs} ms)`
                    : 'Blocked locally before AI call'}
                </span>
              </div>
            </div>

            <p className="text-xs text-[#445B53] dark:text-[#B4C6BE]">
              <strong>Filter decision:</strong> {simResult.response.relevanceReason}
            </p>

            {simResult.response.redactionSummary.length > 0 && (
              <p className="text-xs text-[#D97706] dark:text-amber-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Redacted locally: {simResult.response.redactionSummary.join(', ')}</span>
              </p>
            )}

            {simResult.response.commitments.length > 0 && (
              <div className="pt-2 space-y-2">
                {simResult.response.commitments.map((draft, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#243E35] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="text-xs">
                      <p className="font-bold text-[#172B24] dark:text-[#ECF3F0]">{draft.title}</p>
                      <p className="text-[#64748B] dark:text-[#94ACA3]">
                        Party: {draft.responsible_party} · Deadline: {draft.deadline ?? 'Rule-based'}{' '}
                        · Confidence: {Math.round(draft.confidence * 100)}%
                      </p>
                    </div>
                    <button
                      onClick={() => onSendToCapture(simResult.response.extractedText)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold whitespace-nowrap"
                    >
                      Review & save in Capture
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
