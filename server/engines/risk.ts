import {
  CommitmentStatus,
  type Commitment,
  type EvidenceItem,
  type RiskAssessment,
  type RiskCategory,
  type RiskFactor,
} from '../../src/types/pact.ts';
import {daysUntilDeadline} from './temporal.ts';

export const HEURISTIC_RISK_DISCLAIMER =
  'Heuristic priority indicator (0–100) derived from deterministic deadline, evidence, financial, and dependency rules — not a statistically calibrated failure probability.';

export function categorizeRiskScore(score: number): RiskCategory {
  if (score >= 80) return 'Critical';
  if (score >= 60) return 'High';
  if (score >= 30) return 'Moderate';
  return 'Low';
}

export function assessCommitmentRisk(params: {
  commitment: Commitment;
  evidenceList: EvidenceItem[];
  downstreamActivities: string[];
  contradictoryUpdatesCount?: number;
  timezone?: string;
  referenceDate?: Date;
}): RiskAssessment {
  const {commitment, evidenceList, downstreamActivities} = params;
  const factors: RiskFactor[] = [];
  const preventiveActions: string[] = [];

  // Resolved, Cancelled, or Archived records carry zero active risk
  if (
    commitment.status === CommitmentStatus.RESOLVED ||
    commitment.status === CommitmentStatus.CANCELLED ||
    commitment.status === CommitmentStatus.ARCHIVED
  ) {
    return {
      commitmentId: commitment.id,
      score: 0,
      category: 'Low',
      disclaimer: HEURISTIC_RISK_DISCLAIMER,
      factors: [
        {
          code: 'TERMINAL_STATE',
          label: 'Commitment closed',
          points: 0,
          reason: `Status is ${commitment.status}; no active follow-up required.`,
        },
      ],
      downstreamCount: downstreamActivities.length,
      affectedActivities: downstreamActivities,
      preventiveActions: [],
      missingEvidence: false,
    };
  }

  const daysRemaining = daysUntilDeadline(
    commitment.deadline,
    params.timezone ?? 'Asia/Kolkata',
    params.referenceDate,
  );

  // 1. Deadline exceeded or approaching
  if (daysRemaining !== null && daysRemaining < 0) {
    const overdueDays = Math.abs(daysRemaining);
    const pts = Math.min(45, 32 + overdueDays * 3);
    factors.push({
      code: 'DEADLINE_EXCEEDED',
      label: `Overdue by ${overdueDays} day${overdueDays === 1 ? '' : 's'}`,
      points: pts,
      reason: `Expected deadline (${commitment.deadline}) has passed without confirmed fulfillment.`,
    });
    preventiveActions.push(`Send an overdue follow-up to ${commitment.responsibleParty} citing original evidence.`);
  } else if (daysRemaining !== null && daysRemaining <= 1) {
    factors.push({
      code: 'DEADLINE_IMMINENT',
      label: daysRemaining === 0 ? 'Due today' : 'Due tomorrow',
      points: 30,
      reason: `Deadline (${commitment.deadline}) leaves less than 24 hours of contingency buffer.`,
    });
    preventiveActions.push(`Request an immediate status update from ${commitment.responsibleParty}.`);
  } else if (daysRemaining !== null && daysRemaining <= 3) {
    factors.push({
      code: 'DEADLINE_APPROACHING',
      label: `Due in ${daysRemaining} days`,
      points: 18,
      reason: `Deadline (${commitment.deadline}) is within 72 hours.`,
    });
    preventiveActions.push(`Confirm on-track delivery with ${commitment.responsibleParty} before ${commitment.deadline}.`);
  }

  // 2. Disputed or verification pending
  if (commitment.status === CommitmentStatus.DISPUTED) {
    factors.push({
      code: 'DISPUTED',
      label: 'Active dispute',
      points: 25,
      reason: 'Commitment has been flagged as disputed and requires escalation or formal evidence review.',
    });
    preventiveActions.push('Compile an evidence summary and prepare a formal escalation notice.');
  } else if (commitment.status === CommitmentStatus.VERIFICATION_PENDING) {
    factors.push({
      code: 'VERIFICATION_PENDING',
      label: 'Awaiting user verification',
      points: 14,
      reason: 'Potential fulfillment evidence was recorded, but explicit user confirmation is still required.',
    });
    preventiveActions.push('Review attached payment/completion evidence and confirm resolution if accurate.');
  }

  // 3. Unconfirmed triggering event
  if (
    commitment.deadlineRule &&
    commitment.deadlineRule.trigger &&
    !commitment.deadlineRule.triggerConfirmed
  ) {
    factors.push({
      code: 'UNCONFIRMED_TRIGGER',
      label: 'Unconfirmed trigger condition',
      points: 15,
      reason: `Countdown cannot start until "${commitment.deadlineRule.trigger}" is confirmed.`,
    });
    preventiveActions.push(`Verify and log confirmation of: ${commitment.deadlineRule.trigger}.`);
  }

  // 4. Missing evidence
  const linkedEvidence = evidenceList.filter((e) => e.commitmentId === commitment.id);
  const missingEvidence = linkedEvidence.length === 0 && !commitment.evidenceExcerpt?.trim();
  if (missingEvidence) {
    factors.push({
      code: 'MISSING_EVIDENCE',
      label: 'No supporting evidence attached',
      points: 16,
      reason: 'Without a receipt, email, screenshot, or transcript, follow-ups and disputes are harder to verify.',
    });
    preventiveActions.push('Attach a receipt, confirmation message, or document to the Evidence Vault.');
  }

  // 5. Financial exposure
  const outstandingAmount =
    commitment.amount !== null
      ? Math.max(0, commitment.amount - (commitment.fulfilledAmount || 0))
      : 0;
  if (outstandingAmount >= 15000) {
    factors.push({
      code: 'HIGH_FINANCIAL_EXPOSURE',
      label: `High financial value (₹${outstandingAmount.toLocaleString('en-IN')})`,
      points: 15,
      reason: 'Outstanding financial amount is ₹15,000 or higher.',
    });
  } else if (outstandingAmount >= 2000) {
    factors.push({
      code: 'MODERATE_FINANCIAL_EXPOSURE',
      label: `Financial value (₹${outstandingAmount.toLocaleString('en-IN')})`,
      points: 8,
      reason: 'Outstanding financial commitment requires timely tracking.',
    });
  }

  // 6. Dependent activities & insufficient contingency time
  if (downstreamActivities.length > 0) {
    const depPoints = Math.min(28, downstreamActivities.length * 14);
    factors.push({
      code: 'DOWNSTREAM_DEPENDENCIES',
      label: `${downstreamActivities.length} dependent activit${downstreamActivities.length === 1 ? 'y' : 'ies'} exposed`,
      points: depPoints,
      reason: `A delay directly threatens: ${downstreamActivities.join(', ')}.`,
    });
    preventiveActions.push(
      `Prepare a contingency plan for ${downstreamActivities[0]} in case ${commitment.responsibleParty} misses the deadline.`,
    );
  }

  // 7. User-defined priority
  if (commitment.priority === 'critical') {
    factors.push({
      code: 'PRIORITY_CRITICAL',
      label: 'Marked critical priority',
      points: 14,
      reason: 'User marked this commitment as critical priority.',
    });
  } else if (commitment.priority === 'high') {
    factors.push({
      code: 'PRIORITY_HIGH',
      label: 'Marked high priority',
      points: 8,
      reason: 'User marked this commitment as high priority.',
    });
  }

  // 8. Contradictory updates
  if ((params.contradictoryUpdatesCount ?? 0) > 0) {
    factors.push({
      code: 'CONTRADICTORY_UPDATES',
      label: 'Revised or conflicting updates',
      points: 12,
      reason: 'Multiple deadline revisions or conflicting evidence entries were recorded.',
    });
  }

  const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));
  const category = categorizeRiskScore(score);

  if (preventiveActions.length === 0) {
    preventiveActions.push('Keep monitoring until fulfillment is confirmed with supporting evidence.');
  }

  return {
    commitmentId: commitment.id,
    score,
    category,
    disclaimer: HEURISTIC_RISK_DISCLAIMER,
    factors,
    downstreamCount: downstreamActivities.length,
    affectedActivities: downstreamActivities,
    preventiveActions: Array.from(new Set(preventiveActions)),
    missingEvidence,
  };
}
