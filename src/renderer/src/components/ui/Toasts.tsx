import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useUi, type ToastItem } from '@/stores/ui'

const toneMap = {
  success: { icon: CheckCircle2, accent: 'text-success', border: 'border-success/25' },
  warning: { icon: AlertTriangle, accent: 'text-warning', border: 'border-warning/25' },
  error: { icon: XCircle, accent: 'text-danger', border: 'border-danger/30' },
  info: { icon: Info, accent: 'text-info', border: 'border-info/25' }
} as const

function ToastCard({ item }: { item: ToastItem }): JSX.Element {
  const tone = toneMap[item.kind]
  const Icon = tone.icon
  const remove = useUi((state) => state.removeToast)
  return (
    <div
      className={cn(
        'toast-item pointer-events-auto flex w-[380px] items-start gap-3 rounded-xl border bg-raised/95 px-4 py-3 shadow-float backdrop-blur',
        tone.border
      )}
      role="status"
    >
      <Icon className={cn('mt-0.5 h-[18px] w-[18px] shrink-0', tone.accent)} />
      <div className="min-w-0 flex-1">
        <div className="text-[12.5px] font-medium leading-snug text-text">{item.message}</div>
        {item.detail && <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.detail}</div>}
        {item.action && (
          <button
            type="button"
            className="mt-1.5 text-[11.5px] font-semibold text-accent hover:underline"
            onClick={() => {
              item.action?.onClick()
              remove(item.id)
            }}
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-faint transition-colors hover:bg-white/[0.06] hover:text-text"
        onClick={() => remove(item.id)}
        aria-label="Đóng thông báo"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export function Toasts(): JSX.Element {
  const toasts = useUi((state) => state.toasts)
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[130] flex flex-col items-end gap-2.5">
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  )
}
