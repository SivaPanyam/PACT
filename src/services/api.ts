import type {
  ActionDraft,
  ActionType,
  AppNotification,
  AuditEvent,
  CapturePipelineResponse,
  Commitment,
  ConnectorRecord,
  EvaluationRunRecord,
  EvidenceItem,
  GraphEdgeType,
  GraphEdgeView,
  GraphNodeType,
  GraphNodeView,
  PropagationResult,
  RiskAssessment,
  SourceType,
  UserProfile,
} from '../types/pact';

const SESSION_KEY = 'pact_workspace_session_v1';
const CACHE_KEY = 'pact_offline_cache_v1';

export function getOrCreateSessionId(preferGuest = true): string {
  const existing = localStorage.getItem(SESSION_KEY);
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
    return existing;
  }
  const random =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18);
  const id = preferGuest ? `guest-${random}` : `user-${random}`;
  localStorage.setItem(SESSION_KEY, id);
  return id;
}

export function setWorkspaceSessionId(id: string): void {
  localStorage.setItem(SESSION_KEY, id);
}

export function hasOnboarded(): boolean {
  return localStorage.getItem('pact_onboarded_v1') === 'true';
}

export function markOnboarded(): void {
  localStorage.setItem('pact_onboarded_v1', 'true');
}

function saveOfflineCache(key: string, value: unknown): void {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const cache = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    cache[key] = value;
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

function readOfflineCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cache = JSON.parse(raw) as Record<string, unknown>;
    return (cache[key] as T) ?? null;
  } catch {
    return null;
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}, cacheKey?: string): Promise<T> {
  const sessionId = getOrCreateSessionId(true);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sessionId}`,
    'X-Pact-Session': sessionId,
    ...(init.headers as Record<string, string> | undefined),
  };

  try {
    const res = await fetch(path, {...init, headers});
    const text = await res.text();
    const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    if (!res.ok) {
      throw new Error(typeof json.error === 'string' ? json.error : `Request failed (${res.status})`);
    }
    if (cacheKey) {
      saveOfflineCache(cacheKey, json);
    }
    return json as T;
  } catch (err) {
    if (!navigator.onLine && cacheKey) {
      const cached = readOfflineCache<T>(cacheKey);
      if (cached) return cached;
    }
    throw err;
  }
}

export interface AnalyticsSummary {
  containsDemoData: boolean;
  demoRecordCount: number;
  totalCommitments: number;
  activeCount: number;
  resolvedCount: number;
  overdueCount: number;
  atRiskCount: number;
  resolutionRate: number;
  outstandingFinancialValue: number;
  confirmedRecoveredAmount: number;
  averageFulfillmentDelayDays: number;
  byCategory: Array<{category: string; count: number; value: number}>;
  monthlyTrends: Array<{month: string; tracked: number; resolved: number; overdue: number}>;
  frequentlyDelayed: Array<{party: string; count: number; totalExposure: number}>;
}

export const pactApi = {
  getHealth: () =>
    fetch('/api/health').then((r) => r.json()) as Promise<{
      status: string;
      capabilities: {
        geminiApiConfigured: boolean;
        localPersistence: boolean;
        gmailOAuthConfigured: boolean;
        calendarOAuthConfigured: boolean;
      };
    }>,

  getProfile: () => apiRequest<{user: UserProfile}>('/api/user/profile', {}, 'profile'),
  updateProfile: (patch: Partial<UserProfile['preferences']> & {displayName?: string}) =>
    apiRequest<{user: UserProfile}>('/api/user/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  exportUserData: () => apiRequest<Record<string, unknown>>('/api/user/export'),
  deleteUserData: (deleteProfile = false) =>
    apiRequest<{deleted: boolean}>(`/api/user/data?deleteProfile=${deleteProfile}`, {
      method: 'DELETE',
    }),

  loadDemoData: (replaceExisting = false) =>
    apiRequest<{loaded: boolean; commitments: Commitment[]}>('/api/demo/load', {
      method: 'POST',
      body: JSON.stringify({replaceExisting}),
    }),
  resetDemoData: () => apiRequest<{reset: boolean}>('/api/demo/reset', {method: 'POST'}),

  // Capture endpoints
  captureText: (text: string, sourceType: SourceType = 'text') =>
    apiRequest<CapturePipelineResponse>('/api/capture/text', {
      method: 'POST',
      body: JSON.stringify({text, sourceType}),
    }),
  captureImage: (dataUrl: string, mimeType: string, sourceType: SourceType = 'screenshot', contextHint?: string) =>
    apiRequest<CapturePipelineResponse>('/api/capture/image', {
      method: 'POST',
      body: JSON.stringify({dataUrl, mimeType, sourceType, contextHint}),
    }),
  captureDocument: (payload: {dataUrl?: string; mimeType: string; textContent?: string; fileName?: string}) =>
    apiRequest<CapturePipelineResponse>('/api/capture/document', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  captureAudio: (payload: {dataUrl?: string; mimeType?: string; transcript?: string}) =>
    apiRequest<CapturePipelineResponse>('/api/capture/audio', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Commitments
  getCommitments: () =>
    apiRequest<{commitments: Array<Commitment & {evidenceCount: number}>}>(
      '/api/commitments',
      {},
      'commitments',
    ),
  createCommitment: (payload: Record<string, unknown>) =>
    apiRequest<{commitment: Commitment}>('/api/commitments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getCommitmentDetail: (id: string) =>
    apiRequest<{
      commitment: Commitment;
      evidence: EvidenceItem[];
      timeline: AuditEvent[];
      downstreamActivities: string[];
      actions: ActionDraft[];
    }>(`/api/commitments/${encodeURIComponent(id)}`),
  updateCommitment: (id: string, patch: Record<string, unknown>) =>
    apiRequest<{commitment: Commitment}>(`/api/commitments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteCommitment: (id: string) =>
    apiRequest<{deleted: boolean}>(`/api/commitments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  confirmFulfillment: (id: string, note?: string) =>
    apiRequest<{commitment: Commitment}>(`/api/commitments/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
      body: JSON.stringify({note}),
    }),
  verifyCommitment: (
    id: string,
    payload: {
      evidenceText: string;
      transactionRef?: string;
      detectedAmount?: number | null;
      sourceReference?: string;
      confirmResolution?: boolean;
    },
  ) =>
    apiRequest<{
      commitment: Commitment;
      match: {
        matched: boolean;
        matchScore: number;
        reasons: string[];
        warnings: string[];
        extractedAmount: number | null;
        extractedRef: string | null;
      };
      evidence: EvidenceItem | null;
    }>(`/api/commitments/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  recordPartialFulfillment: (id: string, amountReceived: number, note?: string, transactionRef?: string) =>
    apiRequest<{commitment: Commitment}>(
      `/api/commitments/${encodeURIComponent(id)}/partial-fulfillment`,
      {
        method: 'POST',
        body: JSON.stringify({amountReceived, note, transactionRef}),
      },
    ),

  // Evidence
  getEvidence: () => apiRequest<{evidence: EvidenceItem[]}>('/api/evidence', {}, 'evidence'),
  createEvidence: (payload: Record<string, unknown>) =>
    apiRequest<{evidence: EvidenceItem}>('/api/evidence', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  linkEvidence: (id: string, commitmentId: string | null) =>
    apiRequest<{evidence: EvidenceItem}>(`/api/evidence/${encodeURIComponent(id)}/link`, {
      method: 'PATCH',
      body: JSON.stringify({commitmentId}),
    }),
  deleteEvidence: (id: string) =>
    apiRequest<{deleted: boolean}>(`/api/evidence/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Graph
  getGraph: (simulateDelayId?: string | null) =>
    apiRequest<{
      nodes: GraphNodeView[];
      edges: GraphEdgeView[];
      propagation: PropagationResult | null;
    }>(
      `/api/graph${simulateDelayId ? `?simulateDelayId=${encodeURIComponent(simulateDelayId)}` : ''}`,
      {},
      'graph',
    ),
  createDependency: (payload: {
    sourceNodeId: string;
    targetNodeId: string;
    relationshipType: GraphEdgeType;
    confirmedByUser?: boolean;
    newTargetNode?: {
      type: GraphNodeType;
      label: string;
      subtitle?: string;
      date?: string | null;
    };
  }) =>
    apiRequest<{dependency: unknown}>('/api/graph/dependencies', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteDependency: (id: string) =>
    apiRequest<{deleted: boolean}>(`/api/graph/dependencies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Risks
  getRisks: () =>
    apiRequest<{
      disclaimer: string;
      totalFinancialExposure: number;
      assessments: Array<{commitment: Commitment; assessment: RiskAssessment}>;
    }>('/api/risks', {}, 'risks'),
  recalculateRisks: () => apiRequest<{recalculated: boolean}>('/api/risks/recalculate', {method: 'POST'}),

  // Actions
  getActions: () => apiRequest<{actions: ActionDraft[]}>('/api/actions'),
  generateAction: (commitmentId: string, actionType: ActionType, tone: 'polite' | 'firm' | 'formal' = 'polite') =>
    apiRequest<{action: ActionDraft}>('/api/actions/generate', {
      method: 'POST',
      body: JSON.stringify({commitmentId, actionType, tone}),
    }),
  approveAction: (id: string, generatedContent?: string, copied = false) =>
    apiRequest<{action: ActionDraft}>(`/api/actions/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify({generatedContent, copied}),
    }),

  // Connectors
  getConnectors: () => apiRequest<{connectors: ConnectorRecord[]}>('/api/connectors'),
  connectConnector: (provider: string) =>
    apiRequest<{connector: ConnectorRecord; demoMode?: boolean}>(`/api/connectors/${provider}/connect`, {
      method: 'POST',
    }),
  syncConnector: (provider: string) =>
    apiRequest<{
      connector: ConnectorRecord;
      isDemoSync?: boolean;
      discoveredSamples?: Array<{sourceReference: string; text: string}>;
      discoveredEvents?: Array<{label: string; date: string; suggestedDependencyReason: string}>;
    }>(`/api/connectors/${provider}/sync`, {method: 'POST'}),
  disconnectConnector: (provider: string) =>
    apiRequest<{connector: ConnectorRecord}>(`/api/connectors/${provider}/disconnect`, {
      method: 'POST',
    }),

  // Assistant & Briefing
  chatAssistant: (message: string, history: Array<{role: 'user' | 'assistant'; content: string}>) =>
    apiRequest<{
      reply: string;
      referencedCommitmentIds: string[];
      modelIdentifier: string;
      latencyMs: number;
    }>('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({message, history}),
    }),
  getDailySummary: () =>
    apiRequest<{summary: string; modelIdentifier: string; latencyMs: number}>(
      '/api/dashboard/summary',
      {method: 'POST'},
    ),

  // Analytics & Notifications
  getAnalytics: () => apiRequest<AnalyticsSummary>('/api/analytics', {}, 'analytics'),
  getNotifications: () => apiRequest<{notifications: AppNotification[]}>('/api/notifications'),
  markNotificationRead: (id: string, readStatus = true) =>
    apiRequest<{notification: AppNotification}>(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({readStatus}),
    }),

  // Evaluations
  getEvaluations: () =>
    apiRequest<{
      datasetSize: number;
      categoryCounts: Record<string, number>;
      sampleCases: Array<{id: string; category: string; input: string; expectedContainsCommitment: boolean}>;
      history: EvaluationRunRecord[];
    }>('/api/evaluations'),
  runEvaluation: (mode: 'deterministic_suite' | 'live_gemini_sample') =>
    apiRequest<{run: EvaluationRunRecord}>('/api/evaluations/run', {
      method: 'POST',
      body: JSON.stringify({mode}),
    }),
};
