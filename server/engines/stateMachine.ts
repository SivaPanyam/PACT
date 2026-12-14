import {CommitmentStatus} from '../../src/types/pact.ts';

const ALLOWED_TRANSITIONS: Record<CommitmentStatus, CommitmentStatus[]> = {
  [CommitmentStatus.CAPTURED]: [
    CommitmentStatus.NEEDS_REVIEW,
    CommitmentStatus.ACTIVE,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.NEEDS_REVIEW]: [
    CommitmentStatus.ACTIVE,
    CommitmentStatus.AT_RISK,
    CommitmentStatus.OVERDUE,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.ACTIVE]: [
    CommitmentStatus.AT_RISK,
    CommitmentStatus.OVERDUE,
    CommitmentStatus.PARTIALLY_FULFILLED,
    CommitmentStatus.VERIFICATION_PENDING,
    CommitmentStatus.RESOLVED,
    CommitmentStatus.DISPUTED,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.AT_RISK]: [
    CommitmentStatus.ACTIVE,
    CommitmentStatus.OVERDUE,
    CommitmentStatus.PARTIALLY_FULFILLED,
    CommitmentStatus.VERIFICATION_PENDING,
    CommitmentStatus.RESOLVED,
    CommitmentStatus.DISPUTED,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.OVERDUE]: [
    CommitmentStatus.ACTIVE,
    CommitmentStatus.AT_RISK,
    CommitmentStatus.PARTIALLY_FULFILLED,
    CommitmentStatus.VERIFICATION_PENDING,
    CommitmentStatus.RESOLVED,
    CommitmentStatus.DISPUTED,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.PARTIALLY_FULFILLED]: [
    CommitmentStatus.ACTIVE,
    CommitmentStatus.AT_RISK,
    CommitmentStatus.OVERDUE,
    CommitmentStatus.VERIFICATION_PENDING,
    CommitmentStatus.RESOLVED,
    CommitmentStatus.DISPUTED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.VERIFICATION_PENDING]: [
    CommitmentStatus.RESOLVED,
    CommitmentStatus.ACTIVE,
    CommitmentStatus.PARTIALLY_FULFILLED,
    CommitmentStatus.DISPUTED,
    CommitmentStatus.OVERDUE,
  ],
  [CommitmentStatus.RESOLVED]: [
    CommitmentStatus.ARCHIVED,
    CommitmentStatus.DISPUTED,
  ],
  [CommitmentStatus.DISPUTED]: [
    CommitmentStatus.ACTIVE,
    CommitmentStatus.VERIFICATION_PENDING,
    CommitmentStatus.RESOLVED,
    CommitmentStatus.CANCELLED,
    CommitmentStatus.ARCHIVED,
  ],
  [CommitmentStatus.CANCELLED]: [CommitmentStatus.ARCHIVED, CommitmentStatus.ACTIVE],
  [CommitmentStatus.ARCHIVED]: [CommitmentStatus.ACTIVE],
};

export function canTransitionStatus(
  from: CommitmentStatus,
  to: CommitmentStatus,
): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertValidStatusTransition(
  from: CommitmentStatus,
  to: CommitmentStatus,
): void {
  if (!canTransitionStatus(from, to)) {
    throw new Error(`Invalid commitment state transition from ${from} to ${to}.`);
  }
}
