import React, {useEffect, useState} from 'react';
import {Check, CheckCircle2, Copy, Send, Share2, Sparkles} from 'lucide-react';
import {pactApi} from '../services/api';
import type {ActionDraft, ActionType, Commitment} from '../types/pact';
import {formatShortDate} from '../utils/format';

interface ActionCenterPageProps {
  commitments: Commitment[];
  initialCommitmentId?: string | null;
}

const ACTION_TYPES: Array<{id: ActionType; label: string}> = [
  {id: 'request_status_update', label: 'Request status update'},
  {id: 'refund_followup', label: 'Prepare refund follow-up'},
  {id: 'ask_revised_deadline', label: 'Ask for revised deadline'},
  {id: 'payment_confirmation', label: 'Request payment confirmation'},
  {id: 'evidence_summary', label: 'Generate evidence summary'},
  {id: 'contingency_plan', label: 'Prepare contingency plan'},
  {id: 'escalation_draft', label: 'Draft escalation message'},
];

export const ActionCenterPage: React.FC<ActionCenterPageProps> = ({
  commitments,
  initialCommitmentId = null,
}) => {
  const [selectedCommitmentId, setSelectedCommitmentId] = useState(
    initialCommitmentId || commitments[0]?.id || '',
  );
  const [actionType, setActionType] = useState<ActionType>('refund_followup');
  const [tone, setTone] = useState<'polite' | 'firm' | 'formal'>('polite');
  const [actions, setActions] = useState<ActionDraft[]>([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editedContent, setEditedContent] = useState<Record<string, string>>({});

  const loadActions = async () => {
    const res = await pactApi.getActions();
    setActions(res.actions);
  };

  useEffect(() => {
    void loadActions();
  }, []);

  useEffect(() => {
    if (initialCommitmentId) setSelectedCommitmentId(initialCommitmentId);
    else if (!selectedCommitmentId && commitments[0]) setSelectedCommitmentId(commitments[0].id);
  }, [initialCommitmentId, commitments]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCommitmentId) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await pactApi.generateAction(selectedCommitmentId, actionType, tone);
      setActions((prev) => [res.action, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to draft message.');
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = async (action: ActionDraft) => {
    const content = editedContent[action.id] ?? action.generatedContent;
    const res = await pactApi.approveAction(action.id, content, false);
    setActions((prev) => prev.map((a) => (a.id === action.id ? res.action : a)));
  };

  const handleCopy = async (action: ActionDraft) => {
    const text = `Subject: ${action.subject}\n\n${editedContent[action.id] ?? action.generatedContent}`;
    await navigator.clipboard.writeText(text);
    setCopiedId(action.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleShare = async (action: ActionDraft) => {
    const text = `${action.subject}\n\n${editedContent[action.id] ?? action.generatedContent}`;
    if (navigator.share) {
      try {
        await navigator.share({title: action.subject, text});
        return;
      } catch {
        // User cancelled share
      }
    }
    await handleCopy(action);
  };

  return (
    <div className="space-y-6">
      {/* Draft Generator Card */}
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 sm:p-6 space-y-4"
      >
        <div>
          <h2 className="font-display text-base font-bold">Prepare evidence-backed follow-up</h2>
          <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3]">
            All external communication requires your explicit review and approval. PACT never sends messages automatically.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
              Commitment
            </label>
            <select
              value={selectedCommitmentId}
              onChange={(e) => setSelectedCommitmentId(e.target.value)}
              required
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs font-medium"
            >
              {commitments.length === 0 && <option value="">No commitments available</option>}
              {commitments.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.responsibleParty})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
              Action type
            </label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as ActionType)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] text-xs font-medium"
            >
              {ACTION_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#445B53] dark:text-[#A4B8B0] mb-1">
              Tone
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['polite', 'firm', 'formal'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTone(t)}
                  className={`min-h-[44px] rounded-xl text-xs font-semibold capitalize border transition-colors ${
                    tone === t
                      ? 'bg-[#123D32] text-white border-[#123D32] dark:bg-[#79D8AE] dark:text-[#0C1714]'
                      : 'border-[#DCE4DF] dark:border-[#243E35] text-[#445B53] dark:text-[#A4B8B0]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && <p className="text-xs text-[#DC2626]">{error}</p>}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={generating || !selectedCommitmentId}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            <span>{generating ? 'Drafting with Gemini...' : 'Generate follow-up draft'}</span>
          </button>
        </div>
      </form>

      {/* Draft Review & Approval Queue */}
      <section className="space-y-4">
        <h3 className="font-display text-sm font-bold text-[#445B53] dark:text-[#A4B8B0]">
          Drafts &amp; approved communications ({actions.length})
        </h3>
        {actions.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-8 text-center text-xs text-[#64748B]">
            <Send className="w-6 h-6 mx-auto mb-2 opacity-50" />
            Generate your first follow-up draft above. Every draft cites real stored evidence and awaits your approval.
          </div>
        ) : (
          actions.map((action) => {
            const approved = action.approvalStatus === 'approved';
            const bodyValue = editedContent[action.id] ?? action.generatedContent;
            return (
              <article
                key={action.id}
                className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-bold">{action.subject}</h4>
                    <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                      To: {action.recipient} · Created {formatShortDate(action.createdAt)} ·{' '}
                      <span
                        className={
                          approved
                            ? 'text-[#15803D] dark:text-emerald-400 font-semibold'
                            : 'text-[#D97706] dark:text-amber-400 font-semibold'
                        }
                      >
                        {approved ? 'Approved by user' : 'Awaiting user approval'}
                      </span>
                    </p>
                  </div>
                </div>

                <textarea
                  rows={6}
                  value={bodyValue}
                  onChange={(e) =>
                    setEditedContent((prev) => ({...prev, [action.id]: e.target.value}))
                  }
                  className="w-full rounded-xl border border-[#CBD5D0] dark:border-[#2A463C] bg-[#F8FAF8] dark:bg-[#0F1D18] p-3.5 text-xs sm:text-sm leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#64748B]">
                    {approved
                      ? 'Ready to copy or share manually via your email/messaging app.'
                      : 'Review and edit wording above, then approve before copying or sharing.'}
                  </span>

                  <div className="flex items-center gap-2">
                    {!approved ? (
                      <button
                        onClick={() => void handleApprove(action)}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve draft</span>
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => void handleCopy(action)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-1.5"
                        >
                          {copiedId === action.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === action.id ? 'Copied' : 'Copy text'}</span>
                        </button>
                        <button
                          onClick={() => void handleShare(action)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Share</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
};
