import * as RadixDialog from '@radix-ui/react-dialog'
import { AlertCircle, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from './primitives'

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: ReactNode
  children?: ReactNode
  footer?: ReactNode
  width?: 'sm' | 'md' | 'lg' | 'xl'
}

const widthMap = {
  sm: 'max-w-[420px]',
  md: 'max-w-[540px]',
  lg: 'max-w-[680px]',
  xl: 'max-w-[860px]'
} as const

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 'md'
}: DialogProps): JSX.Element {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-[90] bg-black/60 backdrop-blur-[2px]" />
        <RadixDialog.Content
          className={cn(
            'dialog-content fixed left-1/2 top-1/2 z-[100] w-[calc(100vw-64px)] -translate-x-1/2 -translate-y-1/2 rounded-card border border-border-strong bg-card shadow-float',
            widthMap[width]
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 pb-4 pt-5">
            <div className="min-w-0">
              <RadixDialog.Title className="text-[15px] font-semibold text-text">{title}</RadixDialog.Title>
              {description && (
                <RadixDialog.Description className="mt-1 text-[12.5px] leading-relaxed text-muted">
                  {description}
                </RadixDialog.Description>
              )}
            </div>
            <RadixDialog.Close asChild>
              <button
                type="button"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-faint transition-colors hover:bg-white/[0.06] hover:text-text"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </RadixDialog.Close>
          </div>
          {children && <div className="px-6 pb-5">{children}</div>}
          {footer && (
            <div className="flex items-center justify-end gap-2 rounded-b-card border-t border-border bg-white/[0.015] px-6 py-3.5">
              {footer}
            </div>
          )}
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  body: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'accent'
  loading?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Để sau',
  tone = 'accent',
  loading = false,
  onConfirm
}: ConfirmDialogProps): JSX.Element {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      width="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex gap-3">
        <span
          className={cn(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border',
            tone === 'danger' ? 'border-danger/30 bg-danger/10 text-danger' : 'border-accent/30 bg-accent/10 text-accent'
          )}
        >
          <AlertCircle className="h-[18px] w-[18px]" />
        </span>
        <div className="text-[13px] leading-relaxed text-muted">{body}</div>
      </div>
    </Dialog>
  )
}
