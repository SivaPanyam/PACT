import React, {useEffect, useState} from 'react';
import {AlertTriangle, FileWarning, GitFork, RefreshCw, ShieldAlert} from 'lucide-react';
import {pactApi} from '../services/api';
import type {Commitment, RiskAssessment} from '../types/pact';
import {formatCurrency, formatShortDate, formatStatusLabel, riskTextColor} from '../utils/format';

interface RiskIntelligencePageProps {
  onSelectCommitment: (id: string) => void;
  onOpenGraph: (id: string) => void;
}

export const RiskIntelligencePage: React.FC<RiskIntelligencePageProps> = ({
  onSelectCommitment,
  onOpenGraph,
}) => {
  const [loading, setLoading] = useState(true);
  const [disclaimer, setDisclaimer] = useState('');
  const [exposure, setExposure] = useState(0);
  const [items, setItems] = useState<Array<{commitment: Commitment; assessment: RiskAssessment}>>([]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await pactApi.getRisks();
      setDisclaimer(res.disclaimer);
      setExposure(res.totalFinancialExposure);
      setItems(res.assessments);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRecalculate = async () => {
    await pactApi.recalculateRisks();
    await load();
  };

  const immediate = items.filter((i) => i.assessment.score >= 60);
  const cascading = items.filter((i) => i.assessment.downstreamCount > 0 && i.assessment.score > 0);
  const missingEvidence = items.filter((i) => i.assessment.missingEvidence);

  return (
    <div className="space-y-6">
      {/* Header & Heuristic Disclaimer */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#123D32] dark:text-[#79D8AE]" />
            <span>Explainable risk intelligence</span>
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] max-w-2xl">
            {disclaimer ||
              'Scores (0–100) represent deterministic heuristic priority indicators, not statistically validated failure probabilities.'}
          </p>
        </div>
        <button
          onClick={() => void handleRecalculate()}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Recalculate rules</span>
        </button>
      </section>

      {/* Exposure Summary Metrics */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B]">Immediate attention (High / Critical)</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#DC2626] dark:text-red-400 tabular-nums">
            {immediate.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B]">Potential cascading disruptions</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#D97706] dark:text-amber-400 tabular-nums">
            {cascading.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B]">Total open financial exposure</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#172B24] dark:text-[#ECF3F0] tabular-nums">
            {formatCurrency(exposure)}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <p className="text-xs text-[#64748B]">Commitments missing evidence</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#172B24] dark:text-[#ECF3F0] tabular-nums">
            {missingEvidence.length}
          </p>
        </div>
      </section>

      {/* Itemized Risk Assessments */}
      <section className="space-y-4">
        {items.map(({commitment, assessment}) => (
          <article
            key={commitment.id}
            className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <button
                  onClick={() => onSelectCommitment(commitment.id)}
                  className="font-display text-base font-bold text-left hover:text-[#123D32] dark:hover:text-[#79D8AE]"
                >
                  {commitment.title}
                </button>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94ACA3]">
                  {commitment.responsibleParty} · {formatStatusLabel(commitment.status)} · Due{' '}
                  {formatShortDate(commitment.deadline)}
                  {commitment.amount ? ` · ${formatCurrency(commitment.amount, commitment.currency)}` : ''}
                </p>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <p className={`font-mono text-lg font-bold tabular-nums ${riskTextColor(assessment.category)}`}>
                  {assessment.score}/100 · {assessment.category}
                </p>
              </div>
            </div>

            {/* Contributing Factors */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C] text-xs">
              <div className="space-y-1.5">
                <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">Contributing factors</p>
                {assessment.factors.map((f) => (
                  <p key={f.code} className="text-[#445B53] dark:text-[#A4B8B0]">
                    <span className="font-mono font-semibold text-[#172B24] dark:text-white">+{f.points}</span>{' '}
                    <strong>{f.label}:</strong> {f.reason}
                  </p>
                ))}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#172B24] dark:text-[#ECF3F0]">Suggested preventive actions</p>
                <ul className="space-y-1 text-[#445B53] dark:text-[#A4B8B0]">
                  {assessment.preventiveActions.map((act, idx) => (
                    <li key={idx}>• {act}</li>
                  ))}
                </ul>

                {assessment.affectedActivities.length > 0 && (
                  <div className="pt-1 flex items-center justify-between gap-2">
                    <span className="text-[#DC2626] dark:text-red-400 font-semibold flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Affects: {assessment.affectedActivities.join(' → ')}
                    </span>
                    <button
                      onClick={() => onOpenGraph(commitment.id)}
                      className="text-[#123D32] dark:text-[#79D8AE] font-semibold flex items-center gap-1 hover:underline shrink-0"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      <span>Simulate cascade</span>
                    </button>
                  </div>
                )}

                {assessment.missingEvidence && (
                  <p className="text-[#D97706] dark:text-amber-400 flex items-center gap-1">
                    <FileWarning className="w-3.5 h-3.5" />
                    <span>No original evidence attached yet.</span>
                  </p>
                )}
              </div>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
};
