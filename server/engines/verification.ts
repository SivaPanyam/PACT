import type {Commitment, EvidenceItem} from '../../src/types/pact.ts';

export interface PaymentMatchResult {
  matched: boolean;
  matchScore: number;
  reasons: string[];
  warnings: string[];
  extractedAmount: number | null;
  extractedRef: string | null;
  canAutoResolve: false; // Strictly false per spec: matching amounts alone never auto-resolve
}

export function extractAmountFromText(text: string): number | null {
  const match = text.match(/(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!match) return null;
  const parsed = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

export function extractTransactionRef(text: string): string | null {
  const match = text.match(
    /\b(?:utr|upi|ref(?:erence)?|txn|txnid|rrn|order)\s*(?:no\.?|id|#|:|-)?\s*([A-Z0-9]{6,24})\b/i,
  );
  return match ? match[1] : null;
}

/**
 * Matches payment evidence against a commitment.
 * Enforces PACT safety invariant: matching amounts alone are NEVER definitive proof of fulfillment;
 * explicit user confirmation is always required to transition to RESOLVED.
 */
export function matchPaymentEvidence(
  commitment: Commitment,
  evidenceText: string,
  explicitAmount?: number | null,
  explicitRef?: string | null,
): PaymentMatchResult {
  const extractedAmount = explicitAmount ?? extractAmountFromText(evidenceText);
  const extractedRef = explicitRef ?? extractTransactionRef(evidenceText);
  const lower = evidenceText.toLowerCase();
  const reasons: string[] = [];
  const warnings: string[] = [];
  let score = 0;

  const expectedRemaining =
    commitment.amount !== null
      ? Math.max(0, commitment.amount - (commitment.fulfilledAmount || 0))
      : null;

  if (extractedAmount !== null && expectedRemaining !== null) {
    if (Math.abs(extractedAmount - expectedRemaining) < 0.01) {
      score += 45;
      reasons.push(`Detected amount ₹${extractedAmount.toLocaleString('en-IN')} matches expected remaining balance.`);
    } else if (commitment.amount !== null && Math.abs(extractedAmount - commitment.amount) < 0.01) {
      score += 45;
      reasons.push(`Detected amount ₹${extractedAmount.toLocaleString('en-IN')} matches full commitment value.`);
    } else if (extractedAmount < expectedRemaining) {
      score += 25;
      reasons.push(`Detected amount ₹${extractedAmount.toLocaleString('en-IN')} appears to be a partial payment.`);
    } else {
      warnings.push(
        `Detected amount ₹${extractedAmount.toLocaleString('en-IN')} differs from expected ₹${expectedRemaining.toLocaleString('en-IN')}.`,
      );
    }
  } else if (expectedRemaining !== null) {
    warnings.push('No explicit currency amount detected in the provided payment evidence.');
  }

  // Party / merchant keyword overlap
  const partyTokens = commitment.responsibleParty
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  const matchedTokens = partyTokens.filter((tok) => lower.includes(tok));
  if (matchedTokens.length > 0) {
    score += 30;
    reasons.push(`Responsible party reference matched (${matchedTokens.join(', ')}).`);
  } else {
    warnings.push(
      `Responsible party "${commitment.responsibleParty}" was not explicitly named in the payment text — please verify sender manually.`,
    );
  }

  // Credit / refund confirmation language
  if (/\b(credited|refunded|received|settled|paid|transferred|upi credit|neft|imps)\b/i.test(lower)) {
    score += 15;
    reasons.push('Credit/settlement confirmation wording detected.');
  }

  // Transaction reference
  if (extractedRef) {
    score += 10;
    reasons.push(`Transaction reference recorded: ${extractedRef}.`);
  }

  warnings.push(
    'Amount or text match alone is never treated as automatic proof. Review the evidence and confirm fulfillment explicitly.',
  );

  return {
    matched: score >= 45,
    matchScore: Math.min(100, score),
    reasons,
    warnings,
    extractedAmount,
    extractedRef,
    canAutoResolve: false,
  };
}

export function findDuplicateEvidence(
  existingEvidence: EvidenceItem[],
  contentHash: string,
): EvidenceItem | undefined {
  return existingEvidence.find((e) => e.contentHash === contentHash);
}

export function findPotentialDuplicateCommitments(
  existingCommitments: Commitment[],
  draft: {title: string; responsible_party: string; amount: number | null; evidence_excerpt: string},
): Array<{existingCommitmentId: string; existingTitle: string; reason: string}> {
  const warnings: Array<{existingCommitmentId: string; existingTitle: string; reason: string}> = [];
  const draftTitleWords = new Set(
    draft.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3),
  );

  for (const existing of existingCommitments) {
    if (existing.status === 'ARCHIVED' || existing.status === 'CANCELLED') continue;
    const partyMatch =
      existing.responsibleParty.toLowerCase().includes(draft.responsible_party.toLowerCase()) ||
      draft.responsible_party.toLowerCase().includes(existing.responsibleParty.toLowerCase());
    const amountMatch =
      draft.amount !== null && existing.amount !== null && Math.abs(draft.amount - existing.amount) < 1;

    const existingWords = existing.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    const overlap = existingWords.filter((w) => draftTitleWords.has(w)).length;
    const titleSimilar = overlap >= 2 || existing.title.toLowerCase() === draft.title.toLowerCase();

    if (partyMatch && amountMatch) {
      warnings.push({
        existingCommitmentId: existing.id,
        existingTitle: existing.title,
        reason: `Matches existing responsible party (${existing.responsibleParty}) and amount (₹${existing.amount?.toLocaleString('en-IN')}).`,
      });
    } else if (titleSimilar && (partyMatch || amountMatch)) {
      warnings.push({
        existingCommitmentId: existing.id,
        existingTitle: existing.title,
        reason: `Similar commitment "${existing.title}" already tracked in your ledger.`,
      });
    }
  }
  return warnings;
}
