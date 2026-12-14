import {z} from 'zod';
import {CommitmentStatus} from '../types/pact.ts';

export const CommitmentCategorySchema = z.enum([
  'refund',
  'replacement',
  'warranty',
  'reimbursement',
  'freelance_payment',
  'security_deposit',
  'insurance',
  'scholarship',
  'service_appointment',
  'repair',
  'subscription',
  'delivery',
  'other',
]);

export const SourceTypeSchema = z.enum([
  'camera',
  'voice',
  'screenshot',
  'document',
  'text',
  'email',
  'calendar',
  'whatsapp',
  'sms',
  'notification_sim',
  'payment_evidence',
]);

export const DeadlineRuleSchema = z
  .object({
    type: z.enum(['explicit', 'relative', 'conditional', 'recurring']),
    duration: z.number().nullable().optional(),
    unit: z.enum(['calendar_days', 'business_days', 'weeks', 'months']).nullable().optional(),
    trigger: z.string().nullable().optional(),
    triggerConfirmed: z.boolean().optional(),
    triggerDate: z.string().nullable().optional(),
    recurrenceInterval: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).nullable().optional(),
  })
  .nullable();

export const ExtractedCommitmentSchema = z.object({
  title: z.string().min(2).max(160),
  responsible_party: z.string().min(1).max(120),
  beneficiary: z.string().min(1).max(120).default('User'),
  category: CommitmentCategorySchema.catch('other'),
  expected_outcome: z.string().min(2).max(260),
  amount: z.number().nonnegative().nullable().optional().default(null),
  currency: z.string().min(1).max(10).default('INR'),
  commitment_date: z.string().nullable().optional().default(null),
  deadline: z.string().nullable().optional().default(null),
  deadline_rule: DeadlineRuleSchema.optional().default(null),
  conditions: z.array(z.string().max(240)).default([]),
  evidence_excerpt: z.string().max(600).default(''),
  source_type: SourceTypeSchema.catch('text'),
  confidence: z.number().min(0).max(1).default(0.75),
  missing_information: z.array(z.string().max(200)).default([]),
  requires_user_review: z.boolean().default(true),
  extraction_explanation: z.string().max(400).optional(),
});

export const GeminiExtractionOutputSchema = z.object({
  contains_commitment: z.boolean(),
  commitments: z.array(ExtractedCommitmentSchema).default([]),
});

export const CreateCommitmentSchema = z.object({
  title: z.string().min(2).max(160),
  category: CommitmentCategorySchema.default('other'),
  responsibleParty: z.string().min(1).max(120),
  beneficiary: z.string().min(1).max(120).default('User'),
  expectedOutcome: z.string().min(2).max(260),
  amount: z.number().nonnegative().nullable().optional().default(null),
  currency: z.string().min(1).max(10).default('INR'),
  commitmentDate: z.string().optional(),
  deadline: z.string().nullable().optional().default(null),
  deadlineRule: DeadlineRuleSchema.optional().default(null),
  conditions: z.array(z.string().max(240)).optional().default([]),
  status: z.nativeEnum(CommitmentStatus).optional().default(CommitmentStatus.ACTIVE),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional().default('medium'),
  extractionConfidence: z.number().min(0).max(1).optional().default(1),
  extractionExplanation: z.string().max(500).optional().default('User confirmed record.'),
  evidenceExcerpt: z.string().max(600).optional().default(''),
  sourceType: SourceTypeSchema.optional().default('text'),
  missingInformation: z.array(z.string().max(200)).optional().default([]),
  recommendedNextAction: z.string().max(240).optional().default('Monitor commitment deadline'),
  evidencePayload: z
    .object({
      sourceType: SourceTypeSchema,
      sourceReference: z.string().max(240),
      fileName: z.string().max(180).nullable().optional(),
      mimeType: z.string().max(120).nullable().optional(),
      dataUrl: z.string().max(12_000_000).nullable().optional(),
      extractedText: z.string().max(30_000),
      evidenceExcerpt: z.string().max(600),
      pageReference: z.string().max(60).nullable().optional(),
    })
    .optional(),
});

export const UpdateCommitmentSchema = z.object({
  title: z.string().min(2).max(160).optional(),
  category: CommitmentCategorySchema.optional(),
  responsibleParty: z.string().min(1).max(120).optional(),
  beneficiary: z.string().min(1).max(120).optional(),
  expectedOutcome: z.string().min(2).max(260).optional(),
  amount: z.number().nonnegative().nullable().optional(),
  currency: z.string().min(1).max(10).optional(),
  deadline: z.string().nullable().optional(),
  deadlineRule: DeadlineRuleSchema.optional(),
  conditions: z.array(z.string().max(240)).optional(),
  status: z.nativeEnum(CommitmentStatus).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  recommendedNextAction: z.string().max(240).optional(),
  note: z.string().max(300).optional(),
});

export const PartialFulfillmentSchema = z.object({
  amountReceived: z.number().positive(),
  note: z.string().max(300).optional(),
  transactionRef: z.string().max(120).optional(),
});

export const VerifyCommitmentSchema = z.object({
  evidenceId: z.string().optional(),
  evidenceText: z.string().max(10_000).optional(),
  transactionRef: z.string().max(120).optional(),
  detectedAmount: z.number().nonnegative().nullable().optional(),
  sourceReference: z.string().max(240).optional(),
  confirmResolution: z.boolean().optional().default(false),
});

export const CreateDependencySchema = z.object({
  sourceNodeId: z.string().min(1).max(128),
  targetNodeId: z.string().min(1).max(128),
  relationshipType: z.enum([
    'Promised by',
    'Owed to',
    'Depends on',
    'Supported by',
    'Triggered by',
    'Fulfilled by',
    'Superseded by',
  ]),
  confirmedByUser: z.boolean().optional().default(true),
  newTargetNode: z
    .object({
      type: z.enum([
        'Person',
        'Organization',
        'Commitment',
        'Deadline',
        'Financial outcome',
        'Calendar event',
        'Evidence',
        'Dependent activity',
      ]),
      label: z.string().min(2).max(120),
      subtitle: z.string().max(180).optional(),
      date: z.string().nullable().optional(),
    })
    .optional(),
});

export const GenerateActionSchema = z.object({
  commitmentId: z.string().min(1),
  actionType: z.enum([
    'request_status_update',
    'ask_revised_deadline',
    'refund_followup',
    'payment_confirmation',
    'evidence_summary',
    'contingency_plan',
    'escalation_draft',
  ]),
  tone: z.enum(['polite', 'firm', 'formal']).optional().default('polite'),
});

export const AssistantChatSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});
