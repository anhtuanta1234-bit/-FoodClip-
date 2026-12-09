import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function Page({ children, className }: { children: ReactNode; className?: string }): JSX.Element {
  return (
    <div className={cn('app-glow h-full overflow-y-auto scroll-area', className)}>
      <div className="mx-auto w-full max-w-[1440px] px-6 py-6 xl:px-8">{children}</div>
    </div>
  )
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  className?: string
}): JSX.Element {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-accent/85">{eyebrow}</div>
        )}
        <h1 className="text-[21px] font-medium leading-tight tracking-[-0.01em] text-text">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[12.5px] font-light leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function SectionTitle({
  title,
  hint,
  action,
  className
}: {
  title: string
  hint?: string
  action?: ReactNode
  className?: string
}): JSX.Element {
  return (
    <div className={cn('mb-3 flex items-end justify-between gap-4', className)}>
      <div>
        <h2 className="text-[13.5px] font-medium text-text">{title}</h2>
        {hint && <p className="mt-0.5 text-[11.5px] text-faint">{hint}</p>}
      </div>
      {action}
    </div>
  )
}

export function StatCard({
  label,
  value,
  detail,
  icon,
  tone = 'neutral'
}: {
  label: string
  value: ReactNode
  detail?: ReactNode
  icon: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning'
}): JSX.Element {
  const toneClass = {
    neutral: 'text-muted bg-text/[0.04] border-border',
    accent: 'text-accent bg-accent/[0.08] border-accent/20',
    success: 'text-success bg-success/[0.08] border-success/20',
    warning: 'text-warning bg-warning/[0.08] border-warning/20'
  }[tone]
  return (
    <div className="card flex items-center gap-3.5 px-4 py-3.5">
      <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border', toneClass)}>{icon}</div>
      <div className="min-w-0">
        <div className="text-[10.5px] font-medium uppercase tracking-[0.1em] text-faint">{label}</div>
        <div className="mt-0.5 truncate text-[16px] font-medium leading-tight text-text">{value}</div>
        {detail && <div className="mt-0.5 truncate text-[10.5px] text-faint">{detail}</div>}
      </div>
    </div>
  )
}
