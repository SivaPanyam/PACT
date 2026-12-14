export enum CommitmentStatus {
  CAPTURED = 'CAPTURED',
  NEEDS_REVIEW = 'NEEDS_REVIEW',
  ACTIVE = 'ACTIVE',
  AT_RISK = 'AT_RISK',
  OVERDUE = 'OVERDUE',
  PARTIALLY_FULFILLED = 'PARTIALLY_FULFILLED',
  VERIFICATION_PENDING = 'VERIFICATION_PENDING',
  RESOLVED = 'RESOLVED',
  DISPUTED = 'DISPUTED',
  CANCELLED = 'CANCELLED',
  ARCHIVED = 'ARCHIVED',
}

export type CommitmentCategory =
  | 'refund'
  | 'replacement'
  | 'warranty'
  | 'reimbursement'
  | 'freelance_payment'
  | 'security_deposit'
  | 'insurance'
  | 'scholarship'
  | 'service_appointment'
  | 'repair'
  | 'subscription'
  | 'delivery'
  | 'other';

export type SourceType =
  | 'camera'
  | 'voice'
  | 'screenshot'
  | 'document'
  | 'text'
  | 'email'
  | 'calendar'
  | 'whatsapp'
  | 'sms'
  | 'notification_sim'
  | 'payment_evidence';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical';

export type RiskCategory = 'Low' | 'Moderate' | 'High' | 'Critical';

export interface DeadlineRule {
  type: 'explicit' | 'relative' | 'conditional' | 'recurring';
  duration?: number | null;
  unit?: 'calendar_days' | 'business_days' | 'weeks' | 'months' | null;
  trigger?: string | null;
  triggerConfirmed?: boolean;
  triggerDate?: string | null;
  recurrenceInterval?: 'weekly' | 'monthly' | 'quarterly' | 'yearly' | null;
}

export interface RiskFactor {
  code: string;
  label: string;
  points: number;
  reason: string;
}

export interface RiskAssessment {
  commitmentId: string;
  score: number;
  category: RiskCategory;
  disclaimer: string;
  factors: RiskFactor[];
  downstreamCount: number;
  affectedActivities: string[];
  preventiveActions: string[];
  missingEvidence: boolean;
}

export interface Commitment {
  id: string;
  userId: string;
  title: string;
  category: CommitmentCategory;
  responsibleParty: string;
  beneficiary: string;
  expectedOutcome: string;
  amount: number | null;
  fulfilledAmount: number;
  currency: string;
  commitmentDate: string;
  deadline: string | null;
  deadlineRule: DeadlineRule | null;
  conditions: string[];
  status: CommitmentStatus;
  priority: PriorityLevel;
  riskScore: number;
  riskCategory: RiskCategory;
  riskFactors: RiskFactor[];
  extractionConfidence: number;
  extractionExplanation: string;
  evidenceExcerpt: string;
  sourceType: SourceType;
  missingInformation: string[];
  recommendedNextAction: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string | null;
}

export interface EvidenceItem {
  id: string;
  userId: string;
  commitmentId: string | null;
  sourceType: SourceType;
  sourceReference: string;
  fileName?: string | null;
  mimeType?: string | null;
  dataUrl?: string | null;
  blobId?: string | null;
  hasMedia?: boolean;
  byteLength?: number | null;
  extractedText: string;
  evidenceExcerpt: string;
  capturedAt: string;
  contentHash: string;
  pageReference?: string | null;
  transactionRef?: string | null;
  detectedAmount?: number | null;
  isDemo: boolean;
}

export type GraphNodeType =
  | 'Person'
  | 'Organization'
  | 'Commitment'
  | 'Deadline'
  | 'Financial outcome'
  | 'Calendar event'
  | 'Evidence'
  | 'Dependent activity';

export type GraphEdgeType =
  | 'Promised by'
  | 'Owed to'
  | 'Depends on'
  | 'Supported by'
  | 'Triggered by'
  | 'Fulfilled by'
  | 'Superseded by';

export interface CustomGraphNode {
  id: string;
  userId: string;
  type: GraphNodeType;
  label: string;
  subtitle?: string;
  date?: string | null;
  isDemo: boolean;
  createdAt: string;
}

export interface DependencyEdge {
  id: string;
  userId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationshipType: GraphEdgeType;
  confirmedByUser: boolean;
  isDemo: boolean;
  createdAt: string;
}

export interface GraphNodeView {
  id: string;
  type: GraphNodeType;
  label: string;
  subtitle: string;
  status?: string;
  riskScore?: number;
  riskCategory?: RiskCategory;
  amount?: number | null;
  date?: string | null;
  entityId?: string;
  isImpacted?: boolean;
  impactDepth?: number;
}

export interface GraphEdgeView {
  id: string;
  source: string;
  target: string;
  relationshipType: GraphEdgeType;
  confirmedByUser: boolean;
  isCustom: boolean;
  isPropagated?: boolean;
}

export interface PropagationResult {
  originId: string;
  originTitle: string;
  affectedNodes: Array<{
    id: string;
    label: string;
    type: GraphNodeType;
    depth: number;
    path: string[];
  }>;
  explanation: string;
  suggestedAlternatives: string[];
}

export interface AuditEvent {
  id: string;
  userId: string;
  commitmentId: string;
  eventType: string;
  previousValue: string | null;
  newValue: string | null;
  note?: string;
  timestamp: string;
}

export type ConnectorState =
  | 'Not connected'
  | 'Connected'
  | 'Permission required'
  | 'Synchronizing'
  | 'Error'
  | 'Demo mode'
  | 'Native application required';

export interface ConnectorRecord {
  id: string;
  userId: string;
  provider:
    | 'camera'
    | 'voice'
    | 'gmail'
    | 'google_calendar'
    | 'whatsapp'
    | 'android_notifications'
    | 'sms'
    | 'documents'
    | 'payment_evidence'
    | 'app_notifications';
  name: string;
  purpose: string;
  status: ConnectorState;
  implementationTier: 'live' | 'requires_config' | 'demo_simulation' | 'native_android';
  permissionRequirements: string;
  authorizedScopes: string[];
  lastSync: string | null;
  syncCursor: string | null;
  errorMessage: string | null;
  privacyNote: string;
}

export type ActionType =
  | 'request_status_update'
  | 'ask_revised_deadline'
  | 'refund_followup'
  | 'payment_confirmation'
  | 'evidence_summary'
  | 'contingency_plan'
  | 'escalation_draft';

export interface ActionDraft {
  id: string;
  userId: string;
  commitmentId: string;
  actionType: ActionType;
  title: string;
  recipient: string;
  subject: string;
  generatedContent: string;
  approvalStatus: 'pending_approval' | 'approved' | 'rejected';
  executionStatus: 'draft' | 'ready_to_share' | 'copied_by_user';
  createdAt: string;
  approvedAt?: string | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  commitmentId: string | null;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical' | 'success';
  readStatus: boolean;
  createdAt: string;
}

export interface UserPreferences {
  language: 'en' | 'hi';
  timezone: string;
  theme: 'light' | 'dark';
  notificationFrequency: 'immediate' | 'daily_digest' | 'muted';
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  dataRetentionDays: number;
  aiProcessingConsent: boolean;
  demoMode: boolean;
}

export interface UserProfile {
  id: string;
  displayName: string;
  email: string | null;
  isGuest: boolean;
  preferences: UserPreferences;
  createdAt: string;
}

export interface ExtractedCommitmentDraft {
  title: string;
  responsible_party: string;
  beneficiary: string;
  category: CommitmentCategory;
  expected_outcome: string;
  amount: number | null;
  currency: string;
  commitment_date: string | null;
  deadline: string | null;
  deadline_rule: {
    type: 'explicit' | 'relative' | 'conditional' | 'recurring';
    duration: number | null;
    unit: 'calendar_days' | 'business_days' | 'weeks' | 'months' | null;
    trigger: string | null;
  } | null;
  conditions: string[];
  evidence_excerpt: string;
  source_type: SourceType;
  confidence: number;
  missing_information: string[];
  requires_user_review: boolean;
  extraction_explanation?: string;
}

export interface CapturePipelineResponse {
  contains_commitment: boolean;
  commitments: ExtractedCommitmentDraft[];
  extractedText: string;
  redactionSummary: string[];
  relevancePassed: boolean;
  relevanceReason: string;
  duplicateWarnings: Array<{
    draftIndex: number;
    existingCommitmentId: string;
    existingTitle: string;
    reason: string;
  }>;
  modelIdentifier: string;
  latencyMs: number;
  evidenceHash: string;
}

export interface EvaluationRunRecord {
  id: string;
  mode: 'deterministic_suite' | 'live_gemini_sample';
  totalCases: number;
  passedCases: number;
  precision: number;
  recall: number;
  f1Score: number;
  responsiblePartyAccuracy: number;
  amountAccuracy: number;
  deadlineAccuracy: number;
  evidenceAttributionAccuracy: number;
  falsePositiveRate: number;
  duplicateDetectionAccuracy: number;
  promptInjectionBlockedRate: number;
  avgLatencyMs: number;
  modelFailures: number;
  modelIdentifier: string;
  promptVersion: string;
  timestamp: string;
  caseResults: Array<{
    caseId: string;
    category: string;
    passed: boolean;
    expectedContains: boolean;
    actualContains: boolean;
    notes: string;
    latencyMs: number;
  }>;
}
