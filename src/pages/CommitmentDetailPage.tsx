import React, {useEffect, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  CreditCard,
  Edit3,
  FilePlus,
  GitFork,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {pactApi} from '../services/api';
import {
  CommitmentStatus,
  type ActionDraft,
  type AuditEvent,
  type Commitment,
  type EvidenceItem,
} from '../types/pact';
import {
  formatCategoryLabel,
  formatCurrency,
  formatShortDate,
  formatStatusLabel,
  riskTextColor,
  statusTextColor,
} from '../utils/format';

interface CommitmentDetailPageProps {
  commitmentId: string;
  onBack: () => void;
  onPrepareFollowUp: (commitmentId: string) => void;
  onOpenGraph: (commitmentId: string) => void;
  onMutated: () => Promise<void>;
}

export const CommitmentDetailPage: React.FC<CommitmentDetailPageProps> = ({
  commitmentId,
  onBack,
  onPrepareFollowUp,
  onOpenGraph,
  onMutated,
}) => {
  const [loading, setLoading] = useState(true);
  const [commitment, setCommitment] = useState<Commitment | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [timeline, setTimeline] = useState<AuditEvent[]>([]);
  const [downstream, setDownstream] = useState<string[]>([]);
  const [actions, setActions] = useState<ActionDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Action drawers
  const [activePanel, setActivePanel] = useState<
    null | 'edit' | 'deadline' | 'partial' | 'verify' | 'evidence'
  >(null);

  // Edit form
  const [editTitle, setEditTitle] = useState('');
  const [editParty, setEditParty] = useState('');
  const [editOutcome, setEditOutcome] = useState('');
  const [editAmount, setEditAmount] = useState('');

  // Deadline revision
  const [newDeadline, setNewDeadline] = useState('');
  const [deadlineNote, setDeadlineNote] = useState('');

  // Partial fulfillment
  const [partialAmount, setPartialAmount] = useState('');
  const [partialRef, setPartialRef] = useState('');

  // Payment / completion verification
  const [verifyText, setVerifyText] = useState('');
  const [verifyRef, setVerifyRef] = useState('');
  const [verifyMatchResult, setVerifyMatchResult] = useState<{
    matchScore: number;
    reasons: string[];
    warnings: string[];
  } | null>(null);

  // Add Evidence
  const [evRef, setEvRef] = useState('');
  const [evText, setEvText] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await pactApi.getCommitmentDetail(commitmentId);
      setCommitment(res.commitment);
      setEvidence(res.evidence);
      setTimeline(res.timeline);
      setDownstream(res.downstreamActivities);
      setActions(res.actions);
      setEditTitle(res.commitment.title);
      setEditParty(res.commitment.responsibleParty);
      setEditOutcome(res.commitment.expectedOutcome);
      setEditAmount(res.commitment.amount !== null ? String(res.commitment.amount) : '');
      setNewDeadline(res.commitment.deadline ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load commitment.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [commitmentId]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await pactApi.updateCommitment(commitmentId, {
        title: editTitle,
        responsibleParty: editParty,
        expectedOutcome: editOutcome,
        amount: editAmount === '' ? null : Number(editAmount),
        note: 'Edited commitment details',
      });
      setActivePanel(null);
      setFeedback('Commitment updated.');
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleUpdateDeadline = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await pactApi.updateCommitment(commitmentId, {
        deadline: newDeadline || null,
        note: deadlineNote || 'Revised deadline recorded',
      });
      setActivePanel(null);
      setDeadlineNote('');
      setFeedback('Deadline updated; previous deadline preserved in audit timeline.');
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deadline update failed.');
    }
  };

  const handlePartial = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(partialAmount);
    if (!Number.isFinite(val) || val <= 0) return;
    try {
      await pactApi.recordPartialFulfillment(commitmentId, val, undefined, partialRef || undefined);
      setActivePanel(null);
      setPartialAmount('');
      setPartialRef('');
      setFeedback(`Recorded partial fulfillment of ₹${val.toLocaleString('en-IN')}.`);
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Partial fulfillment failed.');
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await pactApi.verifyCommitment(commitmentId, {
        evidenceText: verifyText,
        transactionRef: verifyRef || undefined,
        sourceReference: 'Imported Payment / Completion Proof',
        confirmResolution: false,
      });
      setVerifyMatchResult(res.match);
      setFeedback(
        'Evidence matched and moved to Verification Pending. Review warnings below and click "Confirm Fulfillment" to resolve.',
      );
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const handleConfirmFulfillment = async () => {
    try {
      await pactApi.confirmFulfillment(commitmentId, 'Explicitly confirmed by user after evidence verification.');
      setActivePanel(null);
      setVerifyMatchResult(null);
      setFeedback('Commitment marked RESOLVED and dashboard recovery metrics updated.');
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm fulfillment.');
    }
  };

  const handleStatusChange = async (next: CommitmentStatus, note: string) => {
    try {
      await pactApi.updateCommitment(commitmentId, {status: next, note});
      setFeedback(`Status updated to ${formatStatusLabel(next)}.`);
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status change failed.');
    }
  };

  const handleAddEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await pactApi.createEvidence({
        commitmentId,
        sourceType: 'text',
        sourceReference: evRef || 'Additional supporting proof',
        extractedText: evText,
        evidenceExcerpt: evText.slice(0, 260),
      });
      setActivePanel(null);
      setEvRef('');
      setEvText('');
      setFeedback('Evidence saved and linked to this commitment.');
      await load();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add evidence.');
    }
  };

  const handleDelete = async () => {
    await pactApi.deleteCommitment(commitmentId);
    await onMutated();
    onBack();
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-40 rounded-lg bg-[#E5ECE8] dark:bg-[#1E332C]" />
        <div className="h-44 rounded-2xl bg-[#E5ECE8] dark:bg-[#1E332C]" />
      </div>
    );
  }

  if (!commitment) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#13231E] p-8 text-center">
        <p className="font-semibold">Commitment not found.</p>
        <button onClick={onBack} className="mt-4 text-sm text-[#123D32] dark:text-[#79D8AE] underline">
          Back to ledger
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] hover:bg-white dark:hover:bg-[#13231E] flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to ledger</span>
        </button>

        <button
          onClick={() => onOpenGraph(commitment.id)}
          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-1.5"
        >
          <GitFork className="w-3.5 h-3.5" />
          <span>View in commitment graph</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 p-3.5 text-xs text-[#DC2626] dark:text-red-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl bg-[#E4F7EE] dark:bg-[#1A352C] border border-[#79D8AE]/40 p-3.5 text-xs text-[#123D32] dark:text-[#A3E5C8]">
          {feedback}
        </div>
      )}

      {/* Primary Header Card */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
              {formatCategoryLabel(commitment.category)} · Captured via {commitment.sourceType} · Confidence indicator{' '}
              <span className="font-mono tabular-nums">{Math.round(commitment.extractionConfidence * 100)}%</span>
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-[#172B24] dark:text-[#ECF3F0]">
              {commitment.title}
            </h2>
            <p className="mt-1 text-sm text-[#445B53] dark:text-[#A4B8B0]">
              Responsible party: <strong className="text-[#172B24] dark:text-white">{commitment.responsibleParty}</strong> ·
              Beneficiary: {commitment.beneficiary}
            </p>
          </div>

          <div className="text-left md:text-right shrink-0">
            <p className="font-mono text-2xl font-bold tabular-nums text-[#172B24] dark:text-[#ECF3F0]">
              {formatCurrency(commitment.amount, commitment.currency)}
            </p>
            <p className="mt-1 text-xs font-semibold">
              <span className={statusTextColor(commitment.status)}>{formatStatusLabel(commitment.status)}</span>
              <span className="mx-2 text-[#CBD5D0]">·</span>
              <span className={`font-mono tabular-nums ${riskTextColor(commitment.riskCategory)}`}>
                {commitment.riskCategory} risk ({commitment.riskScore}/100)
              </span>
            </p>
            {commitment.fulfilledAmount > 0 && commitment.amount !== null && (
              <p className="mt-1 text-xs font-mono text-[#15803D] dark:text-emerald-400 tabular-nums">
                Confirmed received: {formatCurrency(commitment.fulfilledAmount, commitment.currency)}
              </p>
            )}
          </div>
        </div>

        {/* All 8 Action Buttons */}
        <div className="pt-4 border-t border-[#E5ECE8] dark:border-[#1E332C] flex flex-wrap gap-2">
          {commitment.status !== CommitmentStatus.RESOLVED && (
            <button
              onClick={() => void handleConfirmFulfillment()}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm fulfillment</span>
            </button>
          )}
          <button
            onClick={() => onPrepareFollowUp(commitment.id)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Prepare follow-up</span>
          </button>
          <button
            onClick={() => setActivePanel(activePanel === 'verify' ? null : 'verify')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
          >
            <CreditCard className="w-3.5 h-3.5" />
            <span>Verify payment proof</span>
          </button>
          <button
            onClick={() => setActivePanel(activePanel === 'partial' ? null : 'partial')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
          >
            Record partial fulfillment
          </button>
          <button
            onClick={() => setActivePanel(activePanel === 'deadline' ? null : 'deadline')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Update deadline</span>
          </button>
          <button
            onClick={() => setActivePanel(activePanel === 'evidence' ? null : 'evidence')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>Add evidence</span>
          </button>
          <button
            onClick={() => setActivePanel(activePanel === 'edit' ? null : 'edit')}
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 hover:bg-[#F5F7F5] dark:hover:bg-[#1A2F28]"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>
          {commitment.status !== CommitmentStatus.DISPUTED && (
            <button
              onClick={() =>
                void handleStatusChange(CommitmentStatus.DISPUTED, 'Marked disputed by user.')
              }
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-red-200 dark:border-red-900 text-[#DC2626] dark:text-red-400 text-xs font-semibold flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Dispute</span>
            </button>
          )}
          <button
            onClick={() =>
              void handleStatusChange(CommitmentStatus.ARCHIVED, 'Archived by user.')
            }
            className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold text-[#64748B] flex items-center gap-1.5"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Archive</span>
          </button>
          <button
            onClick={() => void handleDelete()}
            className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold text-[#DC2626] hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      </section>

      {/* Contextual Action Drawer */}
      {activePanel === 'verify' && (
        <form
          onSubmit={handleSubmitVerification}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#123D32] dark:border-[#79D8AE] p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold">Verify payment / completion evidence</h3>
            <button
              type="button"
              onClick={() => {
                setVerifyText(
                  `UPI Credit Alert: INR ${commitment.amount ?? 2499} credited from ${commitment.responsibleParty}. UTR 712940081234.`,
                );
                setVerifyRef('712940081234');
              }}
              className="text-xs font-semibold text-[#123D32] dark:text-[#79D8AE] underline"
            >
              Load sample UPI confirmation
            </button>
          </div>
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
            Matching amounts alone never auto-resolve a record. PACT evaluates the proof, sets status to Verification Pending, and waits for your explicit confirmation.
          </p>
          <textarea
            rows={3}
            required
            value={verifyText}
            onChange={(e) => setVerifyText(e.target.value)}
            placeholder="Paste bank SMS, UPI credit text, or completion note..."
            className="w-full rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] p-3 text-sm"
          />
          <input
            type="text"
            value={verifyRef}
            onChange={(e) => setVerifyRef(e.target.value)}
            placeholder="Optional UTR / Transaction reference number"
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
          />
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold"
            >
              Match evidence &amp; stage verification
            </button>
            {verifyMatchResult && (
              <button
                type="button"
                onClick={() => void handleConfirmFulfillment()}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] text-white text-xs font-semibold"
              >
                Confirm fulfillment now
              </button>
            )}
          </div>
          {verifyMatchResult && (
            <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] p-3.5 text-xs space-y-1">
              <p className="font-semibold font-mono">Evidence match score: {verifyMatchResult.matchScore}/100</p>
              {verifyMatchResult.reasons.map((r, i) => (
                <p key={i} className="text-[#15803D] dark:text-emerald-400">✓ {r}</p>
              ))}
              {verifyMatchResult.warnings.map((w, i) => (
                <p key={i} className="text-[#D97706] dark:text-amber-400">! {w}</p>
              ))}
            </div>
          )}
        </form>
      )}

      {activePanel === 'partial' && (
        <form
          onSubmit={handlePartial}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold">Record partial fulfillment</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="number"
              required
              min="1"
              value={partialAmount}
              onChange={(e) => setPartialAmount(e.target.value)}
              placeholder="Amount received (₹)"
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
            />
            <input
              type="text"
              value={partialRef}
              onChange={(e) => setPartialRef(e.target.value)}
              placeholder="Transaction reference (optional)"
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
            />
          </div>
          <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold">
            Save partial fulfillment
          </button>
        </form>
      )}

      {activePanel === 'deadline' && (
        <form
          onSubmit={handleUpdateDeadline}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold">Revise deadline (previous deadline preserved in audit log)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="date"
              value={newDeadline}
              onChange={(e) => setNewDeadline(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
            />
            <input
              type="text"
              value={deadlineNote}
              onChange={(e) => setDeadlineNote(e.target.value)}
              placeholder="Reason for deadline revision"
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
            />
          </div>
          <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold">
            Update deadline
          </button>
        </form>
      )}

      {activePanel === 'evidence' && (
        <form
          onSubmit={handleAddEvidence}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold">Attach supporting evidence</h3>
          <input
            type="text"
            required
            value={evRef}
            onChange={(e) => setEvRef(e.target.value)}
            placeholder="Source reference (e.g., Support Ticket #9921 email)"
            className="w-full min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
          />
          <textarea
            rows={3}
            required
            value={evText}
            onChange={(e) => setEvText(e.target.value)}
            placeholder="Paste verbatim quote or confirmation details..."
            className="w-full rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] p-3 text-sm"
          />
          <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold">
            Save to Evidence Vault
          </button>
        </form>
      )}

      {activePanel === 'edit' && (
        <form
          onSubmit={handleSaveEdit}
          className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold">Edit commitment details</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
            />
            <input
              type="text"
              required
              value={editParty}
              onChange={(e) => setEditParty(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
            />
            <input
              type="text"
              required
              value={editOutcome}
              onChange={(e) => setEditOutcome(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm"
            />
            <input
              type="number"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
              placeholder="Amount (optional)"
              className="min-h-[42px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-sm font-mono"
            />
          </div>
          <button type="submit" className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white text-xs font-semibold">
            Save changes
          </button>
        </form>
      )}

      {/* Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          {/* Expected Outcome, Deadline & Conditions */}
          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">Outcome, deadline &amp; extraction notes</h3>
            <p className="text-sm text-[#2C423B] dark:text-[#C5D6CF]">{commitment.expectedOutcome}</p>
            <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
              <div>
                <span className="text-[#64748B] block">Expected deadline</span>
                <span className="font-mono font-semibold">{formatShortDate(commitment.deadline)}</span>
              </div>
              <div>
                <span className="text-[#64748B] block">Commitment date</span>
                <span className="font-mono font-semibold">{formatShortDate(commitment.commitmentDate)}</span>
              </div>
            </div>
            {commitment.conditions.length > 0 && (
              <div className="pt-2">
                <p className="text-xs font-semibold text-[#64748B]">Conditions</p>
                <ul className="mt-1 space-y-1 text-xs text-[#445B53] dark:text-[#A4B8B0]">
                  {commitment.conditions.map((cond, i) => (
                    <li key={i}>• {cond}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="pt-2 border-t border-[#EDF2EF] dark:border-[#1E332C] text-xs text-[#64748B] dark:text-[#94ACA3]">
              <strong>AI extraction explanation:</strong> {commitment.extractionExplanation}
            </div>
          </section>

          {/* Original Evidence */}
          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">Linked evidence ({evidence.length})</h3>
            {commitment.evidenceExcerpt && (
              <blockquote className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1D18] p-3.5 text-xs text-[#2C423B] dark:text-[#C5D6CF]">
                &ldquo;{commitment.evidenceExcerpt}&rdquo;
              </blockquote>
            )}
            <div className="divide-y divide-[#EDF2EF] dark:divide-[#1E332C]">
              {evidence.map((ev) => (
                <div key={ev.id} className="py-3 text-xs space-y-1">
                  <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                    {ev.sourceReference} · {ev.sourceType}
                  </p>
                  <p className="text-[#64748B] dark:text-[#94ACA3]">{ev.evidenceExcerpt}</p>
                  <p className="font-mono text-[11px] text-[#849991]">
                    Captured {formatShortDate(ev.capturedAt)} · SHA-256 {ev.contentHash.slice(0, 12)}
                    {ev.transactionRef ? ` · Ref ${ev.transactionRef}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Column: Risk Factors, Dependencies, Audit Timeline */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold">Risk intelligence</h3>
              <span className={`font-mono text-xs font-bold tabular-nums ${riskTextColor(commitment.riskCategory)}`}>
                {commitment.riskScore}/100 ({commitment.riskCategory})
              </span>
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-[#94ACA3]">
              Heuristic priority score based on deadline, evidence, exposure, and dependencies.
            </p>
            <ul className="space-y-2 text-xs">
              {commitment.riskFactors.map((f) => (
                <li key={f.code} className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">{f.label}</p>
                    <p className="text-[#64748B] dark:text-[#94ACA3]">{f.reason}</p>
                  </div>
                  <span className="font-mono text-xs text-[#64748B] shrink-0">+{f.points}</span>
                </li>
              ))}
            </ul>
            {downstream.length > 0 && (
              <div className="pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C]">
                <p className="text-xs font-semibold text-[#DC2626] dark:text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Dependent activities exposed</span>
                </p>
                <p className="mt-1 text-xs text-[#445B53] dark:text-[#A4B8B0]">
                  {downstream.join(' → ')}
                </p>
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
            <h3 className="font-display text-sm font-bold">Audit history ({timeline.length})</h3>
            <div className="space-y-3">
              {timeline.map((evt) => (
                <div key={evt.id} className="text-xs border-b border-[#EDF2EF] dark:border-[#1E332C] pb-2.5 last:border-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">
                      {evt.eventType.replace(/_/g, ' ')}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B]">
                      {formatShortDate(evt.timestamp)}
                    </span>
                  </div>
                  {evt.previousValue && evt.newValue && (
                    <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                      {evt.previousValue} → {evt.newValue}
                    </p>
                  )}
                  {evt.note && <p className="mt-0.5 text-[#445B53] dark:text-[#A4B8B0]">{evt.note}</p>}
                </div>
              ))}
            </div>
          </section>

          {actions.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-2">
              <h3 className="font-display text-sm font-bold">Drafted actions ({actions.length})</h3>
              {actions.map((a) => (
                <div key={a.id} className="text-xs text-[#445B53] dark:text-[#A4B8B0]">
                  <span className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">{a.subject}</span> ·{' '}
                  {a.approvalStatus.replace(/_/g, ' ')}
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
