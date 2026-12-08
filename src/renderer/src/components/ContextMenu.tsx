import { useEffect, useRef } from 'react'
import { ClipboardPaste, Copy, FolderOpen, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from '@/lib/bridge'
import { toast, useUi } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { APP_NAME, APP_VERSION } from '@shared/constants'

export function ContextMenu(): JSX.Element | null {
  const menu = useUi((state) => state.contextMenu)
  const close = useUi((state) => state.closeContextMenu)
  const navigate = useUi((state) => state.navigate)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menu) return
    const onDown = (event: MouseEvent): void => {
      if (ref.current && event.target instanceof Node && ref.current.contains(event.target)) return
      close()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', close)
    }
  }, [menu, close])

  if (!menu) return null

  const selection = window.getSelection()?.toString() ?? ''
  const editable = menu.editable
  const top = Math.min(menu.y, window.innerHeight - 230)
  const left = Math.min(menu.x, window.innerWidth - 250)

  const copy = async (): Promise<void> => {
    if (!selection) return
    try {
      await navigator.clipboard.writeText(selection)
      toast({ kind: 'success', message: 'Đã sao chép' })
    } catch {
      toast({ kind: 'warning', message: 'Không sao chép được' })
    }
  }

  const paste = async (): Promise<void> => {
    try {
      const text = await navigator.clipboard.readText()
      const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null
      if (active && typeof active.value === 'string') {
        const start = active.selectionStart ?? active.value.length
        const end = active.selectionEnd ?? active.value.length
        active.value = active.value.slice(0, start) + text + active.value.slice(end)
        active.dispatchEvent(new Event('input', { bubbles: true }))
      }
    } catch {
      toast({ kind: 'warning', message: 'Không dán được. Hãy dùng Ctrl V.' })
    }
  }

  return (
    <div
      ref={ref}
      className="popover-content fixed z-[140] w-[232px] overflow-hidden rounded-xl border border-border-strong bg-raised/98 p-1 shadow-float backdrop-blur"
      style={{ top, left }}
      role="menu"
    >
      <MenuItem icon={RefreshCw} label="Tải lại giao diện" hint="Ctrl R" onClick={() => void api.app.reload()} />
      <div className="my-1 h-px bg-border" />
      <MenuItem icon={Copy} label="Sao chép" disabled={!selection} onClick={() => void copy()} />
      <MenuItem icon={ClipboardPaste} label="Dán" disabled={!editable} onClick={() => void paste()} />
      <div className="my-1 h-px bg-border" />
      <MenuItem
        icon={FolderOpen}
        label="Mở thư mục dữ liệu"
        onClick={() => {
          void api.app.info().then((result) => {
            if (result.ok && result.data.dataRoot) void api.app.openPath(result.data.dataRoot)
          })
        }}
      />
      <MenuItem
        icon={ShieldCheck}
        label="Kiểm tra máy"
        onClick={() => navigate({ name: 'diagnostics' })}
      />
      <div className="my-1 h-px bg-border" />
      <div className="px-2.5 py-1 text-[9.5px] uppercase tracking-[0.12em] text-faint/70">
        {APP_NAME} · phiên bản {APP_VERSION}
      </div>
    </div>
  )
}

function MenuItem({
  icon: Icon,
  label,
  hint,
  disabled,
  onClick
}: {
  icon: typeof RefreshCw
  label: string
  hint?: string
  disabled?: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[12px] font-medium transition-colors',
        disabled ? 'cursor-not-allowed text-faint/60' : 'text-muted hover:bg-white/[0.07] hover:text-text'
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="flex-1 text-left">{label}</span>
      {hint && <span className="text-[10px] text-faint/80">{hint}</span>}
    </button>
  )
}
