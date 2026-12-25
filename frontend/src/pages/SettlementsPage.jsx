import { ArrowLeftRight, CheckCircle2, Clock } from 'lucide-react'
import { Badge } from '../components/common/Badge'
import { EmptyState } from '../components/common/EmptyState'
import { PageHeader } from '../components/common/PageHeader'
import { StatCard } from '../components/common/StatCard'
import { formatCurrency } from '../utils/formatters'

export function SettlementsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Settlements"
        description="Record reimbursements and verify completed transfers between group members."
        badge={<Badge variant="warning">Planned Backend Phase</Badge>}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Pending Settlements"
          value="0"
          subtitle="Suggested transfers"
          icon={Clock}
        />
        <StatCard
          title="Settled Volume"
          value={formatCurrency(0)}
          subtitle="Completed payments"
          icon={CheckCircle2}
        />
        <StatCard
          title="Outstanding Total"
          value={formatCurrency(0)}
          subtitle="Remaining to clear"
          icon={ArrowLeftRight}
        />
      </div>

      <EmptyState
        icon={ArrowLeftRight}
        title="Settlement ledger placeholder"
        description="The settlements table schema is already migrated in MySQL. Settlement recording and history views will connect once settlement APIs are implemented."
        badge={<Badge variant="neutral">Placeholder View</Badge>}
      />
    </div>
  )
}
