import React, {useEffect, useState} from 'react';
import {CheckCircle2, FlaskConical, Play, Sparkles, XCircle} from 'lucide-react';
import {pactApi} from '../services/api';
import type {EvaluationRunRecord} from '../types/pact';
import {formatShortDate} from '../utils/format';

export const EvaluationsPage: React.FC = () => {
  const [datasetSize, setDatasetSize] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<EvaluationRunRecord[]>([]);
  const [selectedRun, setSelectedRun] = useState<EvaluationRunRecord | null>(null);
  const [runningMode, setRunningMode] = useState<
    null | 'deterministic_suite' | 'live_gemini_sample'
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyFailures, setOnlyFailures] = useState(false);

  const load = async () => {
    const res = await pactApi.getEvaluations();
    setDatasetSize(res.datasetSize);
    setCategoryCounts(res.categoryCounts);
    setHistory(res.history);
    if (res.history.length > 0 && !selectedRun) {
      setSelectedRun(res.history[0]);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRun = async (mode: 'deterministic_suite' | 'live_gemini_sample') => {
    setRunningMode(mode);
    setError(null);
    try {
      const res = await pactApi.runEvaluation(mode);
      setSelectedRun(res.run);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunningMode(null);
    }
  };

  const pct = (v: number) => `${Number(v.toFixed(1))}%`;

  const visibleCases = (selectedRun?.caseResults ?? []).filter((c) =>
    onlyFailures ? !c.passed : true,
  );

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold">AI Evaluation & Reliability Suite</h2>
            <p className="mt-1 text-xs sm:text-sm text-[#64748B] dark:text-[#94ACA3]">
              Real measured benchmarks against PACT's {datasetSize}-case labelled dataset across{' '}
              {Object.keys(categoryCounts).length} categories. Metrics are computed strictly from
              live execution—never pre-filled or fabricated.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={runningMode !== null}
              onClick={() => void handleRun('deterministic_suite')}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {runningMode === 'deterministic_suite'
                  ? 'Running 104 cases...'
                  : `Run ${datasetSize}-Case Suite`}
              </span>
            </button>
            <button
              disabled={runningMode !== null}
              onClick={() => void handleRun('live_gemini_sample')}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#123D32] dark:border-[#79D8AE] text-[#123D32] dark:text-[#79D8AE] text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {runningMode === 'live_gemini_sample'
                  ? 'Calling Gemini...'
                  : 'Run Live Gemini Benchmark'}
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-xs text-[#DC2626] dark:text-red-300">
            {error}
          </div>
        )}

        {/* Dataset Breakdown */}
        <div className="pt-3 border-t border-[#E5ECE8] dark:border-[#1E332C]">
          <p className="text-xs font-semibold text-[#64748B] dark:text-[#94ACA3] mb-2">
            Dataset coverage ({datasetSize} labelled cases)
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
            {Object.entries(categoryCounts).map(([cat, count]) => (
              <div
                key={cat}
                className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] px-3 py-2 flex items-center justify-between gap-2"
              >
                <span className="truncate text-[#445B53] dark:text-[#B4C6BE]">
                  {cat.replace(/_/g, ' ')}
                </span>
                <span className="font-mono font-bold tabular-nums text-[#123D32] dark:text-[#79D8AE]">
                  {count}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Latest / Selected Run Metrics */}
      {!selectedRun ? (
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-8 text-center space-y-3">
          <FlaskConical className="w-8 h-8 mx-auto text-[#123D32] dark:text-[#79D8AE]" />
          <p className="font-display text-sm font-bold">No evaluation runs recorded yet</p>
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
            Run the full {datasetSize}-case deterministic suite or the live Gemini extraction
            benchmark above to inspect measured precision, recall, F1, prompt-injection defense, and
            latency.
          </p>
        </div>
      ) : (
        <>
          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold">
                  Run results —{' '}
                  {selectedRun.mode === 'live_gemini_sample'
                    ? 'Live Gemini Benchmark'
                    : 'Deterministic Pipeline Suite'}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-[#94ACA3]">
                  Model: <span className="font-mono">{selectedRun.modelIdentifier}</span> · Prompt:{' '}
                  <span className="font-mono">{selectedRun.promptVersion}</span> ·{' '}
                  {formatShortDate(selectedRun.timestamp)}
                </p>
              </div>
              {history.length > 1 && (
                <select
                  value={selectedRun.id}
                  onChange={(e) => {
                    const found = history.find((h) => h.id === e.target.value);
                    if (found) setSelectedRun(found);
                  }}
                  className="min-h-[40px] px-3 rounded-xl border border-[#DCE4DF] dark:border-[#243E35] bg-[#F8FAF9] dark:bg-[#0F1C18] text-xs"
                >
                  {history.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.mode === 'live_gemini_sample' ? 'Live Gemini' : '104-Case Suite'} (
                      {h.passedCases}/{h.totalCases})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {[
                {
                  label: 'Passed cases',
                  value: `${selectedRun.passedCases}/${selectedRun.totalCases}`,
                  target: 'Target >= 90%',
                },
                {label: 'Precision', value: pct(selectedRun.precision), target: 'Target >= 88%'},
                {label: 'Recall', value: pct(selectedRun.recall), target: 'Target >= 85%'},
                {label: 'F1 score', value: pct(selectedRun.f1Score), target: 'Balanced accuracy'},
                {
                  label: 'False positive rate',
                  value: pct(selectedRun.falsePositiveRate),
                  target: 'Target <= 8%',
                },
                {
                  label: 'Responsible party',
                  value: pct(selectedRun.responsiblePartyAccuracy),
                  target: 'Target >= 88%',
                },
                {
                  label: 'Amount accuracy',
                  value: pct(selectedRun.amountAccuracy),
                  target: 'Target >= 92%',
                },
                {
                  label: 'Deadline accuracy',
                  value: pct(selectedRun.deadlineAccuracy),
                  target: 'Target >= 85%',
                },
                {
                  label: 'Injection blocked',
                  value: pct(selectedRun.promptInjectionBlockedRate),
                  target: 'Target 100%',
                },
                {
                  label: 'Avg latency',
                  value: `${selectedRun.avgLatencyMs} ms`,
                  target: `Failures: ${selectedRun.modelFailures}`,
                },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl bg-[#F5F7F5] dark:bg-[#0F1C18] p-3.5 border border-[#E5ECE8] dark:border-[#1E332C]"
                >
                  <p className="text-[11px] text-[#64748B] dark:text-[#94ACA3]">{m.label}</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#172B24] dark:text-[#ECF3F0]">
                    {m.value}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#64748B] dark:text-[#869E95]">
                    {m.target}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Per-Case Results Table */}
          <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-sm font-bold">
                Case-level trace ({visibleCases.length} shown)
              </h3>
              <label className="flex items-center gap-2 text-xs text-[#445B53] dark:text-[#B4C6BE]">
                <input
                  type="checkbox"
                  checked={onlyFailures}
                  onChange={(e) => setOnlyFailures(e.target.checked)}
                />
                <span>Show failures only</span>
              </label>
            </div>

            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white dark:bg-[#13231E] border-b border-[#E5ECE8] dark:border-[#1E332C] text-[#64748B] dark:text-[#94ACA3]">
                  <tr>
                    <th className="py-2 pr-3 font-semibold">Case</th>
                    <th className="py-2 px-3 font-semibold">Category</th>
                    <th className="py-2 px-3 font-semibold">Result</th>
                    <th className="py-2 px-3 font-semibold">Notes</th>
                    <th className="py-2 pl-3 font-semibold text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1E332C]">
                  {visibleCases.map((c) => (
                    <tr key={c.caseId}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{c.caseId}</td>
                      <td className="py-2.5 px-3 text-[#445B53] dark:text-[#B4C6BE]">
                        {c.category.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2.5 px-3">
                        {c.passed ? (
                          <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-emerald-400 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#DC2626] dark:text-red-400 font-semibold">
                            <XCircle className="w-3.5 h-3.5" />
                            Fail
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#445B53] dark:text-[#B4C6BE]">{c.notes}</td>
                      <td className="py-2.5 pl-3 font-mono tabular-nums text-right text-[#64748B]">
                        {c.latencyMs} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
