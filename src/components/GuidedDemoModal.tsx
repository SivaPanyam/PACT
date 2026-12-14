import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  GitFork,
  Plug,
  ShieldCheck,
  X,
} from 'lucide-react';
import {pactApi} from '../services/api';
import type {CapturePipelineResponse, Commitment} from '../types/pact';
import {formatCurrency, formatShortDate, generateSampleReceiptPngDataUrl} from '../utils/format';
import {ImageRedactionEditor} from './ImageRedactionEditor';

interface GuidedDemoModalProps {
  open: boolean;
  commitments: Commitment[];
  onClose: () => void;
  onLoadDemo: () => Promise<void>;
  onOpenGraphWithCascade: (commitmentId: string) => void;
  onOpenConnectors: () => void;
  onMutated: () => Promise<void>;
}

const STEPS = [
  {id: 1, label: '1. Capture Receipt', icon: Camera},
  {id: 2, label: '2. Deadline & Rules', icon: CalendarClock},
  {id: 3, label: '3. Reveal Consequences', icon: GitFork},
  {id: 4, label: '4. Verify & Close', icon: ShieldCheck},
] as const;

export const GuidedDemoModal: React.FC<GuidedDemoModalProps> = ({
  open,
  commitments,
  onClose,
  onOpenGraphWithCascade,
  onOpenConnectors,
  onMutated,
}) => {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Single uninterrupted commitment journey state
  const rawReceiptUrl = useMemo(() => (open ? generateSampleReceiptPngDataUrl() : ''), [open]);
  const [redactedReceiptUrl, setRedactedReceiptUrl] = useState<string>('');
  const [redactionCount, setRedactionCount] = useState(0);
  const [visionResult, setVisionResult] = useState<CapturePipelineResponse | null>(null);
  const [trackedCommitment, setTrackedCommitment] = useState<Commitment | null>(null);
  const [dependencyLinked, setDependencyLinked] = useState(false);
  const [verifyState, setVerifyState] = useState<{
    matched: boolean;
    score: number;
    reasons: string[];
    confirmed: boolean;
  } | null>(null);

  if (!open) return null;

  const activeCommitment = trackedCommitment ?? commitments[0] ?? null;

  const runCaptureAndSave = async () => {
    setBusy(true);
    setError(null);
    try {
      const uploadUrl = redactedReceiptUrl || rawReceiptUrl;
      const res = await pactApi.captureImage(
        uploadUrl,
        'image/png',
        'camera',
        redactionCount > 0
          ? `Return refund slip (${redactionCount} area(s) redacted locally before upload)`
          : 'Return refund slip captured in guided end-to-end journey',
        true,
      );
      setVisionResult(res);

      const draft = res.commitments[0];
      if (draft) {
        const created = await pactApi.createCommitment({
          title: draft.title,
          category: draft.category,
          responsibleParty: draft.responsible_party,
          beneficiary: draft.beneficiary || 'Self',
          expectedOutcome: draft.expected_outcome,
          amount: draft.amount,
          currency: draft.currency || 'INR',
          commitmentDate: draft.commitment_date || new Date().toISOString().slice(0, 10),
          deadline: draft.deadline,
          deadlineRule: draft.deadline_rule,
          conditions: draft.conditions,
          evidenceExcerpt: draft.evidence_excerpt,
          sourceType: 'camera',
          extractionConfidence: draft.confidence,
          extractionExplanation: draft.extraction_explanation || 'Extracted from MetroTech receipt',
          missingInformation: draft.missing_information,
          evidencePayload: {
            sourceType: 'camera',
            sourceReference: 'MetroTech Refund Receipt (Redacted & Encrypted)',
            fileName: 'metrotech-refund-receipt.png',
            mimeType: 'image/png',
            dataUrl: uploadUrl,
            extractedText: res.extractedText,
            evidenceExcerpt: draft.evidence_excerpt,
          },
        });
        setTrackedCommitment(created.commitment);
        await onMutated();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt capture failed.');
    } finally {
      setBusy(false);
    }
  };

  const linkDownstreamConsequence = async () => {
    if (!activeCommitment) return;
    setBusy(true);
    setError(null);
    try {
      await pactApi.createDependency({
        sourceNodeId: `commitment:${activeCommitment.id}`,
        targetNodeId: `demo-event-${Date.now()}`,
        relationshipType: 'Depends on',
        confirmedByUser: true,
        newTargetNode: {
          type: 'Calendar event',
          label: 'Semester Fee & Hostel Renewal Payment',
          subtitle: 'Time-sensitive payment depending on refund liquidity',
          date: activeCommitment.deadline || new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10),
        },
      });
      setDependencyLinked(true);
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link downstream activity.');
    } finally {
      setBusy(false);
    }
  };

  const runPaymentMatch = async () => {
    if (!activeCommitment) return;
    setBusy(true);
    setError(null);
    try {
      const amount = activeCommitment.amount ?? 3499;
      const res = await pactApi.verifyCommitment(activeCommitment.id, {
        evidenceText: `UPI Credit Alert: INR ${amount.toLocaleString('en-IN')} credited from ${activeCommitment.responsibleParty}. UTR Ref 634918220144.`,
        transactionRef: 'UTR634918220144',
        detectedAmount: amount,
        sourceReference: 'Bank UPI Credit Confirmation',
        confirmResolution: false,
      });
      setTrackedCommitment(res.commitment);
      setVerifyState({
        matched: res.match.matched,
        score: res.match.matchScore,
        reasons: res.match.reasons,
        confirmed: false,
      });
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment match failed.');
    } finally {
      setBusy(false);
    }
  };

  const runExplicitConfirm = async () => {
    if (!activeCommitment || !verifyState) return;
    setBusy(true);
    setError(null);
    try {
      const res = await pactApi.confirmFulfillment(
        activeCommitment.id,
        'User reviewed UPI credit UTR634918220144 and explicitly confirmed fulfillment.',
      );
      setTrackedCommitment(res.commitment);
      setVerifyState({...verifyState, confirmed: true});
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Confirmation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-[#11201B] border border-[#DCE4DF] dark:border-[#243E35] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-[#123D32] text-white flex items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-mono text-[#79D8AE]">END-TO-END LIVE JOURNEY</p>
            <h2 className="font-display text-base sm:text-lg font-bold">
              From Physical Receipt to Verified Recovery
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close guided demo"
            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-white/10 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4-Step Uninterrupted Stepper */}
        <div className="px-5 py-3 border-b border-[#E5ECE8] dark:border-[#1E332C] grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {STEPS.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setError(null);
                setStep(s.id);
              }}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                step === s.id
                  ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                  : 'bg-[#F5F7F5] dark:bg-[#172B24] text-[#445B53] dark:text-[#A4B8B0]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-[#DC2626] dark:text-red-300">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                <strong>Step 1 — Capture &amp; redact on-device:</strong> Optionally drag a black
                privacy mask across any sensitive region on this receipt, then extract the ₹3,499
                refund promise via live Gemini Vision and store the proof encrypted at rest
                (AES-256-GCM).
              </p>

              <ImageRedactionEditor
                sourceDataUrl={rawReceiptUrl}
                fileName="metrotech-return-refund-slip.png"
                onRedactedChange={(url, count) => {
                  setRedactedReceiptUrl(url);
                  setRedactionCount(count);
                }}
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  disabled={busy}
                  onClick={() => void runCaptureAndSave()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold disabled:opacity-50"
                >
                  {busy
                    ? 'Extracting & encrypting...'
                    : trackedCommitment
                      ? 'Re-run live extraction'
                      : 'Extract with Gemini & save commitment'}
                </button>
                {trackedCommitment && (
                  <span className="text-xs font-semibold text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Saved: {trackedCommitment.title} ({formatCurrency(trackedCommitment.amount)})
                  </span>
                )}
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                <strong>Step 2 — Deterministic deadline &amp; rule inspection:</strong> PACT never
                lets an LLM guess business days. Weekends, regional public holidays, leap years, and
                unconfirmed conditional triggers are resolved by our deterministic temporal engine.
              </p>

              {activeCommitment ? (
                <div className="rounded-xl bg-[#F4FAF7] dark:bg-[#0F1C18] border border-[#CBE5D8] dark:border-[#254539] p-4 space-y-2 text-xs">
                  <p className="font-display text-sm font-bold text-[#123D32] dark:text-[#79D8AE]">
                    {activeCommitment.title}
                  </p>
                  <p>
                    <strong>Responsible party:</strong> {activeCommitment.responsibleParty} ·{' '}
                    <strong>Value:</strong> {formatCurrency(activeCommitment.amount)}
                  </p>
                  <p>
                    <strong>Resolved deadline:</strong>{' '}
                    <span className="font-mono font-semibold">
                      {formatShortDate(activeCommitment.deadline)}
                    </span>
                  </p>
                  <p>
                    <strong>Evidence excerpt:</strong> &ldquo;{activeCommitment.evidenceExcerpt}&rdquo;
                  </p>
                  {visionResult && (
                    <p className="text-[11px] text-[#64748B]">
                      Extracted by <span className="font-mono">{visionResult.modelIdentifier}</span>{' '}
                      in {visionResult.latencyMs} ms · Evidence SHA-256{' '}
                      <span className="font-mono">{visionResult.evidenceHash.slice(0, 12)}</span>
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  Run Step 1 first to capture a real receipt commitment.
                </p>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                <strong>Step 3 — Reveal real-life consequences:</strong> Link this commitment to a
                time-sensitive downstream milestone, then open the Personal Commitment Graph with
                live delay cascade propagation active.
              </p>

              {activeCommitment ? (
                <div className="space-y-3">
                  {!dependencyLinked ? (
                    <button
                      disabled={busy}
                      onClick={() => void linkDownstreamConsequence()}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E4F7EE] dark:bg-[#1B382E] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold"
                    >
                      {busy
                        ? 'Linking milestone...'
                        : `Link "${activeCommitment.title}" to Semester Fee Renewal`}
                    </button>
                  ) : (
                    <p className="text-xs font-semibold text-[#15803D] dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> Downstream dependency added to graph.
                    </p>
                  )}

                  <div>
                    <button
                      onClick={() => {
                        onOpenGraphWithCascade(activeCommitment.id);
                        onClose();
                      }}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-2"
                    >
                      <GitFork className="w-4 h-4" />
                      <span>Open Graph with delay cascade</span>
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  Capture a commitment in Step 1 or load demo records to inspect consequences.
                </p>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                <strong>Step 4 — Evidence verification &amp; explicit closure:</strong> Match an
                incoming UPI credit proof against this commitment. Notice PACT transitions to{' '}
                <code className="font-mono text-xs">VERIFICATION_PENDING</code> and refuses to
                auto-close until you explicitly confirm fulfillment.
              </p>

              {activeCommitment ? (
                <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] border border-[#E5ECE8] dark:border-[#1E332C] p-4 space-y-3 text-xs">
                  <p className="font-bold">
                    Commitment: {activeCommitment.title} ({formatCurrency(activeCommitment.amount)})
                    · Status: <span className="font-mono">{activeCommitment.status}</span>
                  </p>

                  {!verifyState ? (
                    <button
                      disabled={busy}
                      onClick={() => void runPaymentMatch()}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] font-semibold"
                    >
                      {busy ? 'Matching UPI proof...' : 'Import & match UPI credit proof'}
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="font-semibold text-[#D97706] dark:text-amber-400">
                        Match score: {Math.round(verifyState.score)}% — Status moved to
                        VERIFICATION_PENDING (auto-resolve disabled)
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#445B53] dark:text-[#B4C6BE]">
                        {verifyState.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                      {!verifyState.confirmed ? (
                        <button
                          disabled={busy}
                          onClick={() => void runExplicitConfirm()}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] text-white font-semibold"
                        >
                          {busy ? 'Confirming...' : 'Explicitly Confirm Fulfillment -> RESOLVED'}
                        </button>
                      ) : (
                        <p className="text-[#15803D] dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" /> Confirmed RESOLVED — Confirmed
                          Recovered Amount &amp; audit trail updated!
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  Capture a commitment in Step 1 to run verification.
                </p>
              )}

              <div className="pt-2 border-t border-[#E5ECE8] dark:border-[#1E332C] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#64748B]">Want to explore connectors &amp; OTP blocking?</span>
                <button
                  onClick={() => {
                    onOpenConnectors();
                    onClose();
                  }}
                  className="min-h-[38px] px-3.5 rounded-lg border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] font-semibold flex items-center gap-1.5"
                >
                  <Plug className="w-3.5 h-3.5" />
                  <span>Open Connectors &amp; Android Simulator</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-[#E5ECE8] dark:border-[#1E332C] flex items-center justify-between gap-3">
          <button
            disabled={step === 1}
            onClick={() => {
              setError(null);
              setStep((s) => Math.max(1, s - 1));
            }}
            className="min-h-[42px] px-4 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <span className="text-xs font-mono text-[#64748B]">
            Step {step} / {STEPS.length}
          </span>

          {step < STEPS.length ? (
            <button
              onClick={() => {
                setError(null);
                setStep((s) => Math.min(STEPS.length, s + 1));
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Next step</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold"
            >
              Finish journey
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
