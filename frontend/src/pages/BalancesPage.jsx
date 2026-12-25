import { ArrowDownLeft, ArrowUpRight, Scale } from 'lucide-react'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { formatCurrency } from '../utils/formatters'

export function BalancesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Balances"
        description="Inspect net peer-to-peer positions and simplified group debt graphs."
        badge={<Badge variant="warning">Planned Backend Phase</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Net Position"
          value={formatCurrency(0)}
          subtitle="Across all groups"
          icon={Scale}
        />
        <StatCard
          title="Total Receivable"
          value={formatCurrency(0)}
          subtitle="Owed to you"
          icon={ArrowDownLeft}
        />
        <StatCard
          title="Total Payable"
          value={formatCurrency(0)}
          subtitle="Owed by you"
          icon={ArrowUpRight}
        />
      </div>

      <EmptyState
        icon={Scale}
        title="Net balance calculation pending"
        description="Once expense payers and split endpoints are added, this page will compute simplified per-member balances across each group."
        badge={<Badge variant="neutral">Placeholder View</Badge>}
      />
    </div>
  )
}
