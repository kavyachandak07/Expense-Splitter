export function StatCard({ title, value, subtitle, icon: Icon, badge }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">{title}</p>
          <p className="tabular-nums text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
        </div>
        {Icon && (
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-slate-50 text-slate-600">
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
      {(subtitle || badge) && (
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          {subtitle && <span className="text-xs text-slate-500">{subtitle}</span>}
          {badge}
        </div>
      )}
    </div>
  )
}
