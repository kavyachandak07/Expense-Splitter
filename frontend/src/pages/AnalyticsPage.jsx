import { BarChart3, PieChart, TrendingUp } from 'lucide-react'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { formatCurrency } from '../utils/formatters'

export function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Category breakdowns, monthly group spend velocity, and member contribution insights."
        badge={<Badge variant="warning">Planned Backend Phase</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Monthly Spend"
          value={formatCurrency(0)}
          subtitle="Current billing period"
          icon={TrendingUp}
        />
        <StatCard
          title="Top Category"
          value="—"
          subtitle="Categories schema ready"
          icon={PieChart}
        />
        <StatCard
          title="Avg. Expense Size"
          value={formatCurrency(0)}
          subtitle="Per recorded split"
          icon={BarChart3}
        />
      </div>

      <EmptyState
        icon={BarChart3}
        title="Spending analytics placeholder"
        description="Category distributions and time-series spending charts will populate here once expense and category endpoints are connected."
        badge={<Badge variant="neutral">Placeholder View</Badge>}
      />
    </div>
  )
}
