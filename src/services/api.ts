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

const CACHE_KEY = 'pact_offline_cache_v1';

// Security: verified server-issued Bearer token is held ONLY in JS memory (never localStorage/sessionStorage).
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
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

export function clearOfflineCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}, cacheKey?: string): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'PACT-SPA',
    ...(inMemoryToken ? {Authorization: `Bearer ${inMemoryToken}`} : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  try {
    const res = await fetch(path, {...init, headers, credentials: 'include'});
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

export interface AuthSessionResponse {
  token: string;
  expiresAt?: number;
  user: UserProfile;
  isGuest: boolean;
}

export const pactApi = {
  // --- AUTHENTICATION (Server-Signed Sessions) ---
  authMe: async (): Promise<AuthSessionResponse | null> => {
    try {
      const res = await apiRequest<AuthSessionResponse & {authenticated: boolean}>('/api/auth/me');
      if (res.token) setAuthToken(res.token);
      return res;
    } catch {
      return null;
    }
  },
  authGuest: async (loadDemo = true): Promise<AuthSessionResponse> => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/guest', {
      method: 'POST',
      body: JSON.stringify({loadDemo}),
    });
    setAuthToken(res.token);
    return res;
  },
  authRegister: async (payload: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<AuthSessionResponse> => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    return res;
  },
  authLogin: async (payload: {email: string; password: string}): Promise<AuthSessionResponse> => {
    const res = await apiRequest<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    return res;
  },
  authLogout: async (): Promise<void> => {
    try {
      await apiRequest<{loggedOut: boolean}>('/api/auth/logout', {method: 'POST'});
    } finally {
      setAuthToken(null);
      clearOfflineCache();
    }
  },

  getHealth: () =>
    fetch('/api/health').then((r) => r.json()) as Promise<{
      status: string;
      capabilities: {
        geminiApiConfigured: boolean;
        localPersistence: boolean;
        encryptedBlobStorage: boolean;
        signedSessions: boolean;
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
  captureImage: (
    dataUrl: string,
    mimeType: string,
    sourceType: SourceType = 'screenshot',
    contextHint?: string,
    cloudMediaConsent = true,
  ) =>
    apiRequest<CapturePipelineResponse>('/api/capture/image', {
      method: 'POST',
      body: JSON.stringify({dataUrl, mimeType, sourceType, contextHint, cloudMediaConsent}),
    }),
  captureDocument: (payload: {
    dataUrl?: string;
    mimeType: string;
    textContent?: string;
    fileName?: string;
    cloudMediaConsent?: boolean;
  }) =>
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
  recordPartialFulfillment: (
    id: string,
    amountReceived: number,
    note?: string,
    transactionRef?: string,
  ) =>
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
  fetchEvidenceMediaUrl: async (id: string): Promise<string | null> => {
    const res = await fetch(`/api/evidence/${encodeURIComponent(id)}/media`, {
      credentials: 'include',
      headers: {
        'X-Requested-With': 'PACT-SPA',
        ...(inMemoryToken ? {Authorization: `Bearer ${inMemoryToken}`} : {}),
      },
    });
    if (!res.ok) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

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
  generateAction: (
    commitmentId: string,
    actionType: ActionType,
    tone: 'polite' | 'firm' | 'formal' = 'polite',
  ) =>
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
