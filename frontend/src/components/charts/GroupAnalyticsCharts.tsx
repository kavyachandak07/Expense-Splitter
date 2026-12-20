import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../ui';
import type { CategoryTotalDto, MemberBalanceDto } from '../../lib/api';
import { getExpenseCategoryMeta } from '../../lib/expenseCategories';
import { formatINR } from '../../lib/format';

interface GroupAnalyticsChartsProps {
  categoryTotals: CategoryTotalDto[];
  memberBalances: MemberBalanceDto[];
}

export function GroupAnalyticsCharts({
  categoryTotals,
  memberBalances,
}: GroupAnalyticsChartsProps) {
  const categoryData = categoryTotals.map((row) => ({
    name: getExpenseCategoryMeta(row.category).label,
    rupees: Number((row.amount_paise / 100).toFixed(2)),
    paise: row.amount_paise,
  }));

  const balanceData = memberBalances.map((m) => ({
    name: m.full_name.split(' ')[0] ?? m.full_name,
    fullName: m.full_name,
    rupees: Number((m.net_paise / 100).toFixed(2)),
    paise: m.net_paise,
  }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card padding="lg" className="min-w-0 space-y-3">
        <div className="space-y-0.5">
          <h3 className="font-display text-base font-bold">Category spend chart</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Visual breakdown of expenses across categories in ₹
          </p>
        </div>

        {categoryData.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            Record expenses to render category analytics.
          </p>
        ) : (
          <div
            role="img"
            className="h-[220px] w-full min-w-0"
            aria-label="Category spend chart"
          >
            <ResponsiveContainer
              width="100%"
              height={220}
              initialDimension={{ width: 320, height: 220 }}
            >
              <BarChart
                data={categoryData}
                margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--border-subtle)' }}
                  tickLine={false}
                />
                <YAxis
                  width={52}
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `₹${v}`}
                />
                <Tooltip
                  cursor={{ fill: 'var(--bg-raised)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '12px',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                  formatter={(_val, _name, item) => [
                    formatINR(Number((item.payload as { paise: number }).paise)),
                    'Spend',
                  ]}
                />
                <Bar
                  dataKey="rupees"
                  radius={[6, 6, 0, 0]}
                  fill="var(--accent-bg)"
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>

      <Card padding="lg" className="min-w-0 space-y-3">
        <div className="space-y-0.5">
          <h3 className="font-display text-base font-bold">Member net positions</h3>
          <p className="text-xs text-[var(--text-muted)]">
            Green bars are owed back; coral bars represent amount owed
          </p>
        </div>

        {balanceData.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--text-muted)]">
            No member balances available.
          </p>
        ) : (
          <div
            role="img"
            className="h-[220px] w-full min-w-0"
            aria-label="Member net balances chart"
          >
            <ResponsiveContainer
              width="100%"
              height={220}
              initialDimension={{ width: 320, height: 220 }}
            >
              <BarChart
                data={balanceData}
                margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
              >
                <CartesianGrid
                  stroke="var(--border-subtle)"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="name"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--border-subtle)' }}
                  tickLine={false}
                />
                <YAxis
                  width={56}
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `₹${v}`}
                />
                <ReferenceLine y={0} stroke="var(--border-strong)" />
                <Tooltip
                  cursor={{ fill: 'var(--bg-raised)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '12px',
                    color: 'var(--text-primary)',
                    fontSize: '12px',
                  }}
                  labelFormatter={(_label, payload) =>
                    String(
                      (payload?.[0]?.payload as { fullName?: string } | undefined)
                        ?.fullName ?? ''
                    )
                  }
                  formatter={(_val, _name, item) => [
                    formatINR(Number((item.payload as { paise: number }).paise)),
                    'Net',
                  ]}
                />
                <Bar dataKey="rupees" radius={[6, 6, 6, 6]} isAnimationActive={false}>
                  {balanceData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.paise >= 0 ? 'var(--accent-bg)' : 'var(--negative-fg)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
}

export default GroupAnalyticsCharts;
