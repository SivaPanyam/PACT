import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {AlertCircle, BarChart3, Clock, IndianRupee, TrendingUp} from 'lucide-react';
import type {AnalyticsSummary} from '../services/api';
import {formatCategoryLabel, formatCurrency} from '../utils/format';

interface AnalyticsPageProps {
  analytics: AnalyticsSummary | null;
  onLoadDemo: () => Promise<void>;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({analytics, onLoadDemo}) => {
  if (!analytics || analytics.totalCommitments === 0) {
    return (
      <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-8 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[#EDF5F1] dark:bg-[#1B332B] text-[#123D32] dark:text-[#79D8AE] flex items-center justify-center">
          <BarChart3 className="w-6 h-6" />
        </div>
        <h2 className="font-display text-lg font-bold">No analytics data yet</h2>
        <p className="text-sm text-[#64748B] dark:text-[#94ACA3] max-w-md mx-auto">
          Capture commitments or load the realistic demonstration dataset to calculate resolution
          rates, financial exposure, confirmed recoveries, and fulfillment delays.
        </p>
        <button
          onClick={() => void onLoadDemo()}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#123D32] text-white dark:bg-[#79D8AE] dark:text-[#0C1714] text-sm font-semibold"
        >
          Load demo dataset
        </button>
      </div>
    );
  }

  const categoryChartData = analytics.byCategory.map((item) => ({
    name: formatCategoryLabel(item.category),
    count: item.count,
    value: item.value,
  }));

  return (
    <div className="space-y-6">
      {analytics.containsDemoData && (
        <div className="rounded-2xl bg-[#FEF9EC] dark:bg-[#292213] border border-[#F5D08A] dark:border-[#5C4416] p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[#D97706] dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[#78350F] dark:text-amber-200">
            <p className="font-semibold">Demonstration data included in these metrics</p>
            <p className="mt-0.5 opacity-90">
              {analytics.demoRecordCount} of {analytics.totalCommitments} tracked records come from
              the sample dataset. Reset or delete demo data in Settings to view personal records
              only.
            </p>
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#94ACA3]">
            <span>Outstanding financial commitments</span>
            <IndianRupee className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#172B24] dark:text-[#ECF3F0]">
            {formatCurrency(analytics.outstandingFinancialValue)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
            Active, at-risk, overdue & partial balances (not yet recovered)
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#94ACA3]">
            <span>Confirmed recovered amount</span>
            <TrendingUp className="w-4 h-4 text-[#15803D] dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#15803D] dark:text-emerald-400">
            {formatCurrency(analytics.confirmedRecoveredAmount)}
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
            Strictly from user-confirmed resolved & partial receipts
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#94ACA3]">
            <span>Resolution rate</span>
            <BarChart3 className="w-4 h-4 text-[#123D32] dark:text-[#79D8AE]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#172B24] dark:text-[#ECF3F0]">
            {Math.round(analytics.resolutionRate)}%
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
            {analytics.resolvedCount} resolved · {analytics.overdueCount} overdue ·{' '}
            {analytics.totalCommitments} total
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#64748B] dark:text-[#94ACA3]">
            <span>Avg fulfillment delay</span>
            <Clock className="w-4 h-4 text-[#D97706] dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#172B24] dark:text-[#ECF3F0]">
            {analytics.averageFulfillmentDelayDays.toFixed(1)} days
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94ACA3]">
            Measured across overdue & past-deadline commitments
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <h3 className="font-display text-base font-bold">Commitments by category</h3>
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] mt-0.5">
            Record volume per promise type in your current workspace
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} margin={{top: 8, right: 8, left: -18, bottom: 24}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                <XAxis
                  dataKey="name"
                  tick={{fontSize: 11, fill: '#64748B'}}
                  interval={0}
                  angle={-20}
                  textAnchor="end"
                  height={52}
                />
                <YAxis allowDecimals={false} tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #DCE4DF',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" name="Commitments" fill="#123D32" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
          <h3 className="font-display text-base font-bold">Monthly commitment trend</h3>
          <p className="text-xs text-[#64748B] dark:text-[#94ACA3] mt-0.5">
            Tracked vs resolved vs overdue records by commitment month
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={analytics.monthlyTrends}
                margin={{top: 8, right: 12, left: -18, bottom: 8}}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                <XAxis dataKey="month" tick={{fontSize: 11, fill: '#64748B'}} />
                <YAxis allowDecimals={false} tick={{fontSize: 11, fill: '#64748B'}} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid #DCE4DF',
                    fontSize: 12,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="tracked"
                  name="Tracked"
                  stroke="#123D32"
                  fill="#79D8AE"
                  fillOpacity={0.3}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="resolved"
                  name="Resolved"
                  stroke="#15803D"
                  fill="#15803D"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="overdue"
                  name="Overdue"
                  stroke="#DC2626"
                  fill="#DC2626"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Frequently Delayed Parties */}
      <section className="rounded-2xl bg-white dark:bg-[#13231E] border border-[#DCE4DF] dark:border-[#1F352E] p-5">
        <h3 className="font-display text-base font-bold">Frequently delayed or at-risk parties</h3>
        <p className="text-xs text-[#64748B] dark:text-[#94ACA3] mt-0.5">
          Organizations and individuals with currently overdue or high-risk open commitments
        </p>

        {analytics.frequentlyDelayed.length === 0 ? (
          <p className="mt-4 text-sm text-[#64748B] dark:text-[#94ACA3]">
            No overdue or delayed counterparties in this workspace.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5ECE8] dark:border-[#1E332C] text-xs text-[#64748B] dark:text-[#94ACA3]">
                  <th className="py-2.5 pr-4 font-semibold">Responsible party</th>
                  <th className="py-2.5 px-4 font-semibold">Delayed / At-risk count</th>
                  <th className="py-2.5 pl-4 font-semibold text-right">Financial exposure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF2EF] dark:divide-[#1E332C]">
                {analytics.frequentlyDelayed.map((row) => (
                  <tr key={row.party}>
                    <td className="py-3 pr-4 font-medium text-[#172B24] dark:text-[#ECF3F0]">
                      {row.party}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-[#D97706] dark:text-amber-400">
                      {row.count}
                    </td>
                    <td className="py-3 pl-4 font-mono tabular-nums text-right">
                      {row.totalExposure > 0 ? formatCurrency(row.totalExposure) : 'Non-financial'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
