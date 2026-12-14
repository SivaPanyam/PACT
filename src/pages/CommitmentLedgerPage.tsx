import React, {useMemo, useState} from 'react';
import {Plus, Search} from 'lucide-react';
import {CommitmentStatus, type Commitment} from '../types/pact';
import {
  formatCategoryLabel,
  formatCurrency,
  formatShortDate,
  formatStatusLabel,
  riskTextColor,
  statusTextColor,
} from '../utils/format';

type LedgerFilter =
  | 'all'
  | 'active'
  | 'at_risk'
  | 'overdue'
  | 'partial'
  | 'resolved'
  | 'disputed'
  | 'financial'
  | 'non_financial';

interface CommitmentLedgerPageProps {
  commitments: Array<Commitment & {evidenceCount?: number}>;
  onSelect: (id: string) => void;
  onNewCapture: () => void;
}

const FILTERS: Array<{id: LedgerFilter; label: string}> = [
  {id: 'all', label: 'All'},
  {id: 'active', label: 'Active'},
  {id: 'at_risk', label: 'At risk'},
  {id: 'overdue', label: 'Overdue'},
  {id: 'partial', label: 'Partially fulfilled'},
  {id: 'resolved', label: 'Resolved'},
  {id: 'disputed', label: 'Disputed'},
  {id: 'financial', label: 'Financial'},
  {id: 'non_financial', label: 'Non-financial'},
];

export const CommitmentLedgerPage: React.FC<CommitmentLedgerPageProps> = ({
  commitments,
  onSelect,
  onNewCapture,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LedgerFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return commitments.filter((c) => {
      if (q) {
        const hay = `${c.title} ${c.responsibleParty} ${c.expectedOutcome} ${c.category} ${c.evidenceExcerpt}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      switch (filter) {
        case 'active':
          return [
            CommitmentStatus.ACTIVE,
            CommitmentStatus.AT_RISK,
            CommitmentStatus.VERIFICATION_PENDING,
          ].includes(c.status);
        case 'at_risk':
          return c.status === CommitmentStatus.AT_RISK || c.riskScore >= 60;
        case 'overdue':
          return c.status === CommitmentStatus.OVERDUE;
        case 'partial':
          return c.status === CommitmentStatus.PARTIALLY_FULFILLED;
        case 'resolved':
          return c.status === CommitmentStatus.RESOLVED;
        case 'disputed':
          return c.status === CommitmentStatus.DISPUTED;
        case 'financial':
          return c.amount !== null && c.amount > 0;
        case 'non_financial':
          return c.amount === null || c.amount === 0;
        default:
          return c.status !== CommitmentStatus.ARCHIVED;
      }
    });
  }, [commitments, query, filter]);

  return (
    <div className="space-y-5">
      {/* Search + Quick Add */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, retailer, landlord, category, or excerpt..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] text-sm"
          />
        </div>
        <button
          onClick={onNewCapture}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#123D32] hover:bg-[#184E40] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New capture</span>
        </button>
      </div>

      {/* Interactive Filter Control Bar */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              filter === f.id
                ? 'bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714]'
                : 'bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] text-[#445B53] dark:text-[#A4B8B0] hover:text-[#172B24] dark:hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Ledger Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-10 text-center">
          <p className="font-display text-base font-bold">No matching commitments</p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
            Adjust your filter or capture a new commitment from a receipt, message, or voice note.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((c) => (
            <button
              key={c.id}
              onClick={() => onSelect(c.id)}
              className="text-left rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5 hover:border-[#123D32] dark:hover:border-[#79D8AE] transition-colors flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-base font-bold text-[#172B24] dark:text-[#ECF3F0]">
                    {c.title}
                  </h3>
                  <span className="font-mono text-sm font-bold text-[#172B24] dark:text-[#ECF3F0] tabular-nums whitespace-nowrap">
                    {formatCurrency(c.amount, c.currency)}
                  </span>
                </div>

                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
                  {c.responsibleParty} · {formatCategoryLabel(c.category)}
                  {c.isDemo ? ' · Demo' : ''}
                </p>

                <p className="mt-2.5 text-xs text-[#3D544C] dark:text-[#B9CCC4] line-clamp-2">
                  {c.expectedOutcome}
                </p>

                {c.status === CommitmentStatus.PARTIALLY_FULFILLED && c.amount && (
                  <div className="mt-3">
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#64748B]">
                      <span>Confirmed: {formatCurrency(c.fulfilledAmount, c.currency)}</span>
                      <span>Remaining: {formatCurrency(Math.max(0, c.amount - c.fulfilledAmount), c.currency)}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-[#E5ECE8] dark:bg-[#1E332C] overflow-hidden">
                      <div
                        className="h-full bg-[#15803D] dark:bg-[#79D8AE]"
                        style={{width: `${Math.min(100, Math.round((c.fulfilledAmount / c.amount) * 100))}%`}}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Unboxed Metadata Row */}
              <div className="pt-3 border-t border-[#EDF2EF] dark:border-[#1E332C] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#64748B] dark:text-[#94ACA3]">
                  <span>Due {formatShortDate(c.deadline)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{c.evidenceCount ?? 0} evidence</span>
                </div>
                <div className="flex items-center gap-2.5 font-semibold">
                  <span className={statusTextColor(c.status)}>{formatStatusLabel(c.status)}</span>
                  <span aria-hidden="true" className="text-[#CBD5D0]">/</span>
                  <span className={`font-mono tabular-nums ${riskTextColor(c.riskCategory)}`}>
                    {c.riskCategory} ({c.riskScore})
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
