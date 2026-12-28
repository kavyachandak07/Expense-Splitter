const VARIANT_CLASSES = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  brand: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  info: 'bg-sky-50 text-sky-700 ring-sky-200',
  warning: 'bg-amber-50 text-amber-700 ring-amber-200',
  danger: 'bg-rose-50 text-rose-700 ring-rose-200',
}

export function Badge({ children, variant = 'neutral', className = '' }) {
  const variantStyles = VARIANT_CLASSES[variant] || VARIANT_CLASSES.neutral
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${variantStyles} ${className}`}
    >
      {children}
    </span>
  )
}
