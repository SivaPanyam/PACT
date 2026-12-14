import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  GitFork,
  Mic,
  Plug,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {pactApi} from '../services/api';
import {
  CommitmentStatus,
  type CapturePipelineResponse,
  type Commitment,
} from '../types/pact';
import {formatCurrency, generateSampleReceiptPngDataUrl} from '../utils/format';

interface GuidedDemoModalProps {
  open: boolean;
  commitments: Commitment[];
  onClose: () => void;
  onLoadDemo: () => Promise<void>;
  onOpenGraphWithCascade: (commitmentId: string) => void;
  onOpenConnectors: () => void;
  onMutated: () => Promise<void>;
}

const SCENES = [
  {id: 1, title: 'Scene 1 · The Problem', duration: '0:00 – 0:25', icon: Sparkles},
  {id: 2, title: 'Scene 2 · Camera Intelligence', duration: '0:25 – 1:00', icon: Camera},
  {id: 3, title: 'Scene 3 · Voice Intelligence', duration: '1:00 – 1:30', icon: Mic},
  {id: 4, title: 'Scene 4 · Dependency Reasoning', duration: '1:30 – 2:05', icon: GitFork},
  {id: 5, title: 'Scene 5 · Evidence Verification', duration: '2:05 – 2:40', icon: ShieldCheck},
  {id: 6, title: 'Scene 6 · Future Vision', duration: '2:40 – 3:00', icon: Plug},
] as const;

export const GuidedDemoModal: React.FC<GuidedDemoModalProps> = ({
  open,
  commitments,
  onClose,
  onLoadDemo,
  onOpenGraphWithCascade,
  onOpenConnectors,
  onMutated,
}) => {
  const [scene, setScene] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Scene 2 state
  const receiptDataUrl = useMemo(
    () => (open ? generateSampleReceiptPngDataUrl() : ''),
    [open],
  );
  const [visionResult, setVisionResult] = useState<CapturePipelineResponse | null>(null);
  const [visionSaved, setVisionSaved] = useState(false);

  // Scene 3 state
  const [voiceTranscript] = useState(
    'My landlord Rajesh Sharma promised to return my ₹15,000 security deposit within 7 days after key handover, provided electricity dues are cleared.',
  );
  const [voiceResult, setVoiceResult] = useState<CapturePipelineResponse | null>(null);
  const [voiceSaved, setVoiceSaved] = useState(false);

  // Scene 5 state
  const [verifyOutput, setVerifyOutput] = useState<{
    commitmentId: string;
    matched: boolean;
    score: number;
    reasons: string[];
    confirmed: boolean;
  } | null>(null);

  if (!open) return null;

  const laptopCommitment =
    commitments.find((c) => c.title.toLowerCase().includes('laptop')) ?? commitments[0];
  const refundCommitment =
    commitments.find(
      (c) =>
        c.status !== CommitmentStatus.RESOLVED &&
        (c.title.toLowerCase().includes('refund') || c.amount === 2499),
    ) ?? commitments.find((c) => c.status !== CommitmentStatus.RESOLVED);

  const runScene2Vision = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await pactApi.captureImage(
        receiptDataUrl,
        'image/png',
        'camera',
        'Return refund receipt captured via mobile camera',
      );
      setVisionResult(res);
      setVisionSaved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision capture failed.');
    } finally {
      setBusy(false);
    }
  };

  const saveDraftFromResult = async (
    result: CapturePipelineResponse,
    sourceReference: string,
    markSaved: () => void,
    imageUrl?: string,
  ) => {
    const draft = result.commitments[0];
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      await pactApi.createCommitment({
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
        sourceType: draft.source_type,
        extractionConfidence: draft.confidence,
        extractionExplanation: draft.extraction_explanation || 'Extracted during guided demo',
        missingInformation: draft.missing_information,
        evidencePayload: {
          sourceReference,
          extractedText: result.extractedText,
          evidenceExcerpt: draft.evidence_excerpt,
          dataUrl: imageUrl ?? null,
          mimeType: imageUrl ? 'image/png' : 'text/plain',
        },
      });
      markSaved();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save commitment.');
    } finally {
      setBusy(false);
    }
  };

  const runScene3Voice = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await pactApi.captureAudio({transcript: voiceTranscript});
      setVoiceResult(res);
      setVoiceSaved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice extraction failed.');
    } finally {
      setBusy(false);
    }
  };

  const runScene5Verify = async () => {
    if (!refundCommitment) return;
    setBusy(true);
    setError(null);
    try {
      const amt = refundCommitment.amount ?? 2499;
      const res = await pactApi.verifyCommitment(refundCommitment.id, {
        evidenceText: `UPI Credit Alert: INR ${amt.toLocaleString('en-IN')} credited from ${refundCommitment.responsibleParty}. UTR Ref 634918220144.`,
        transactionRef: 'UTR634918220144',
        detectedAmount: amt,
        sourceReference: 'Bank UPI Credit SMS (Demo)',
        confirmResolution: false,
      });
      setVerifyOutput({
        commitmentId: refundCommitment.id,
        matched: res.match.matched,
        score: res.match.matchScore,
        reasons: res.match.reasons,
        confirmed: false,
      });
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification check failed.');
    } finally {
      setBusy(false);
    }
  };

  const runScene5Confirm = async () => {
    if (!verifyOutput) return;
    setBusy(true);
    setError(null);
    try {
      await pactApi.confirmFulfillment(
        verifyOutput.commitmentId,
        'User confirmed UPI credit receipt during Scene 5 walkthrough.',
      );
      setVerifyOutput({...verifyOutput, confirmed: true});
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
            <p className="text-[11px] font-mono text-[#79D8AE]">3-MINUTE GUIDED DEMO</p>
            <h2 className="font-display text-base sm:text-lg font-bold">
              {SCENES[scene - 1].title} ({SCENES[scene - 1].duration})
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

        {/* Scene Stepper */}
        <div className="px-5 py-3 border-b border-[#E5ECE8] dark:border-[#1E332C] flex gap-1.5 overflow-x-auto">
          {SCENES.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setError(null);
                setScene(s.id);
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                scene === s.id
                  ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                  : 'bg-[#F5F7F5] dark:bg-[#172B24] text-[#445B53] dark:text-[#A4B8B0]'
              }`}
            >
              {s.id}. {s.title.split('·')[1]?.trim()}
            </button>
          ))}
        </div>

        {/* Scene Body */}
        <div className="p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-[#DC2626] dark:text-red-300">
              {error}
            </div>
          )}

          {scene === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-[#172B24] dark:text-[#ECF3F0] leading-relaxed">
                Everyday commitments—e-commerce refunds, warranty replacements, freelance invoices,
                security deposits, and insurance reimbursements—get buried across WhatsApp chats,
                paper receipts, emails, and phone calls.
              </p>
              <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] border border-[#E5ECE8] dark:border-[#1E332C] p-4 space-y-2 text-xs">
                <p className="font-semibold text-[#123D32] dark:text-[#79D8AE]">
                  Current workspace status: {commitments.length} commitments tracked
                </p>
                <p className="text-[#445B53] dark:text-[#B4C6BE]">
                  PACT converts scattered proof into structured records, maps downstream personal
                  impact in a Commitment Graph, and verifies outcomes with human-in-the-loop safety.
                </p>
              </div>
              {commitments.length === 0 && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onLoadDemo();
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold"
                >
                  {busy ? 'Loading...' : 'Load 8 realistic demo commitments first'}
                </button>
              )}
            </div>
          )}

          {scene === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                Run real server-side <strong>Gemini multimodal vision</strong> on this return refund
                receipt image to extract the responsible party, ₹3,499 amount, 5-business-day
                deadline, and verbatim evidence excerpt.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <img
                  src={receiptDataUrl}
                  alt="Sample MetroTech return refund slip"
                  className="w-full max-h-64 object-contain rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-white"
                />
                <div className="space-y-3">
                  <button
                    disabled={busy}
                    onClick={() => void runScene2Vision()}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold"
                  >
                    {busy ? 'Extracting with Gemini Vision...' : 'Run live Gemini Vision capture'}
                  </button>

                  {visionResult && visionResult.commitments[0] && (
                    <div className="rounded-xl bg-[#F4FAF7] dark:bg-[#0F1C18] border border-[#CBE5D8] dark:border-[#254539] p-3.5 text-xs space-y-1.5">
                      <p className="font-bold text-[#123D32] dark:text-[#79D8AE]">
                        {visionResult.commitments[0].title}
                      </p>
                      <p>Party: {visionResult.commitments[0].responsible_party}</p>
                      <p>Amount: {formatCurrency(visionResult.commitments[0].amount)}</p>
                      <p>Deadline: {visionResult.commitments[0].deadline ?? '5 business days'}</p>
                      <p className="text-[11px] text-[#64748B]">
                        Model: {visionResult.modelIdentifier} · {visionResult.latencyMs} ms
                      </p>
                      {!visionSaved ? (
                        <button
                          disabled={busy}
                          onClick={() =>
                            void saveDraftFromResult(
                              visionResult,
                              'MetroTech Refund Receipt (Demo Camera)',
                              () => setVisionSaved(true),
                              receiptDataUrl,
                            )
                          }
                          className="mt-2 w-full min-h-[40px] rounded-lg bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] font-semibold"
                        >
                          Save to Commitment Ledger
                        </button>
                      ) : (
                        <p className="text-[#15803D] dark:text-emerald-400 font-semibold flex items-center gap-1 pt-1">
                          <CheckCircle2 className="w-4 h-4" /> Saved with linked receipt evidence
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {scene === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                Voice notes capture verbal promises instantly. Watch Gemini extract a{' '}
                <strong>conditional deadline</strong> ("7 days after key handover") so the
                countdown pauses until handover is confirmed.
              </p>
              <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] border border-[#E5ECE8] dark:border-[#1E332C] p-4 text-xs italic text-[#172B24] dark:text-[#ECF3F0]">
                "{voiceTranscript}"
              </div>
              <button
                disabled={busy}
                onClick={() => void runScene3Voice()}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold"
              >
                {busy ? 'Running Gemini extraction...' : 'Extract conditional promise with Gemini'}
              </button>

              {voiceResult && voiceResult.commitments[0] && (
                <div className="rounded-xl bg-[#F4FAF7] dark:bg-[#0F1C18] border border-[#CBE5D8] dark:border-[#254539] p-4 text-xs space-y-1.5">
                  <p className="font-bold text-[#123D32] dark:text-[#79D8AE]">
                    {voiceResult.commitments[0].title}
                  </p>
                  <p>
                    Party: {voiceResult.commitments[0].responsible_party} · Amount:{' '}
                    {formatCurrency(voiceResult.commitments[0].amount)}
                  </p>
                  <p>
                    Rule: {voiceResult.commitments[0].deadline_rule?.type ?? 'conditional'} (
                    {voiceResult.commitments[0].deadline_rule?.trigger ?? 'key handover'})
                  </p>
                  <p className="text-[#64748B]">
                    Model: {voiceResult.modelIdentifier} · {voiceResult.latencyMs} ms
                  </p>
                  {!voiceSaved ? (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void saveDraftFromResult(
                          voiceResult,
                          'Voice Note — Landlord Security Deposit',
                          () => setVoiceSaved(true),
                        )
                      }
                      className="mt-2 min-h-[40px] px-4 rounded-lg bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] font-semibold"
                    >
                      Save conditional commitment
                    </button>
                  ) : (
                    <p className="text-[#15803D] dark:text-emerald-400 font-semibold flex items-center gap-1 pt-1">
                      <CheckCircle2 className="w-4 h-4" /> Saved to ledger
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {scene === 4 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                PACT's <strong>Personal Commitment Graph</strong> connects vendor delays to your
                real-life milestones. Simulate a delay on the laptop replacement to trace downstream
                impact across{' '}
                <em>
                  Laptop availability → College project presentation → Academic submission &
                  Upcoming online interview
                </em>
                .
              </p>
              <button
                onClick={() => {
                  if (laptopCommitment) {
                    onOpenGraphWithCascade(laptopCommitment.id);
                    onClose();
                  }
                }}
                disabled={!laptopCommitment}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                <GitFork className="w-4 h-4" />
                <span>Open Graph with live delay cascade</span>
              </button>
            </div>
          )}

          {scene === 5 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                When a bank credit arrives, PACT matches the amount & counterparty to flag a
                candidate match—but <strong>never auto-closes</strong> the record without your
                explicit confirmation.
              </p>
              {refundCommitment ? (
                <div className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] border border-[#E5ECE8] dark:border-[#1E332C] p-4 space-y-3 text-xs">
                  <p className="font-bold text-[#172B24] dark:text-[#ECF3F0]">
                    Target commitment: {refundCommitment.title} (
                    {formatCurrency(refundCommitment.amount)})
                  </p>
                  {!verifyOutput ? (
                    <button
                      disabled={busy}
                      onClick={() => void runScene5Verify()}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] font-semibold"
                    >
                      {busy ? 'Matching payment evidence...' : 'Match sample UPI credit proof'}
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <p className="font-semibold text-[#D97706] dark:text-amber-400">
                        Candidate match score: {Math.round(verifyOutput.score)}% — Status
                        moved to VERIFICATION_PENDING (auto-resolve disabled)
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#445B53] dark:text-[#B4C6BE]">
                        {verifyOutput.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                      {!verifyOutput.confirmed ? (
                        <button
                          disabled={busy}
                          onClick={() => void runScene5Confirm()}
                          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] text-white font-semibold"
                        >
                          {busy ? 'Confirming...' : 'Explicitly Confirm Fulfillment -> RESOLVED'}
                        </button>
                      ) : (
                        <p className="text-[#15803D] dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" /> Confirmed RESOLVED — Analytics
                          Confirmed Recovered Amount updated!
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  All commitments are already resolved! Reset demo data in Settings to replay Scene
                  5.
                </p>
              )}
            </div>
          )}

          {scene === 6 && (
            <div className="space-y-4">
              <p className="text-sm text-[#445B53] dark:text-[#B4C6BE]">
                Explore all 10 capture connectors—including transparent Gmail/Calendar Demo Sync,
                the local OTP-blocking Android Notification Simulator, and the native Kotlin/Jetpack
                Compose companion architecture.
              </p>
              <button
                onClick={() => {
                  onOpenConnectors();
                  onClose();
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-2"
              >
                <Plug className="w-4 h-4" />
                <span>Open Connectors & Android Companion Simulator</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3.5 border-t border-[#E5ECE8] dark:border-[#1E332C] flex items-center justify-between gap-3">
          <button
            disabled={scene === 1}
            onClick={() => {
              setError(null);
              setScene((s) => Math.max(1, s - 1));
            }}
            className="min-h-[42px] px-4 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Previous</span>
          </button>

          <span className="text-xs font-mono text-[#64748B]">
            Scene {scene} / {SCENES.length}
          </span>

          {scene < SCENES.length ? (
            <button
              onClick={() => {
                setError(null);
                setScene((s) => Math.min(SCENES.length, s + 1));
              }}
              className="min-h-[42px] px-4 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5"
            >
              <span>Next scene</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold"
            >
              Finish demo
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
