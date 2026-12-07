import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet'

const tones: Record<Tone, string> = {
  neutral: 'border-border-strong bg-white/[0.05] text-muted',
  accent: 'border-accent/30 bg-accent/[0.11] text-[#FFA365]',
  success: 'border-success/30 bg-success/[0.12] text-[#56D98A]',
  warning: 'border-warning/30 bg-warning/[0.12] text-[#F7C948]',
  danger: 'border-danger/30 bg-danger/[0.12] text-[#F98C8C]',
  info: 'border-info/30 bg-info/[0.12] text-[#7DD8FA]',
  violet: 'border-[#A78BFA]/30 bg-[#A78BFA]/[0.12] text-[#C9B8FF]'
}

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot = false
}: {
  children: ReactNode
  tone?: Tone
  className?: string
  dot?: boolean
}): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-medium leading-4',
        tones[tone],
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}
