import { useEffect, useState } from 'react'
import { Minus, Square, X, Copy } from 'lucide-react'
import { api } from '@/lib/bridge'
import { LogoMark } from '@/components/brand/Logo'
import { Tooltip } from '@/components/ui/Tooltip'
import { APP_VERSION } from '@shared/constants'

export function TitleBar(): JSX.Element {
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    void api.app.isMaximized().then(setMaximized).catch(() => undefined)
  }, [])

  const toggleMaximize = async (): Promise<void> => {
    try {
      setMaximized(await api.app.toggleMaximize())
    } catch {
      setMaximized((value) => !value)
    }
  }

  return (
    <header className="drag-region relative z-40 flex h-10 shrink-0 items-center justify-between border-b border-border/70 bg-app/85 pl-3 pr-1">
      <div className="flex items-center gap-2.5">
        <LogoMark size={20} />
        <span className="text-[12px] font-semibold tracking-[-0.01em] text-text">
          food <span className="font-medium text-faint">tool</span>
        </span>
        <span className="hidden text-[10px] font-medium uppercase tracking-[0.14em] text-faint/80 sm:inline">
          xưởng video
        </span>
      </div>

      <div className="no-drag flex h-full items-center">
        <span className="mr-3 hidden text-[10.5px] text-faint/70 md:inline">Bản {APP_VERSION} · Bản thử</span>
        <button
          type="button"
          onClick={() => void api.app.minimize()}
          className="flex h-8 w-11 items-center justify-center text-muted transition-colors hover:bg-white/[0.06] hover:text-text"
          aria-label="Thu nhỏ"
          title="Thu nhỏ"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void toggleMaximize()}
          className="flex h-8 w-11 items-center justify-center text-muted transition-colors hover:bg-white/[0.06] hover:text-text"
          aria-label={maximized ? 'Thu về' : 'Phóng to'}
          title={maximized ? 'Thu về' : 'Phóng to'}
        >
          {maximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
        </button>
        <Tooltip content="Đóng" side="bottom" align="end">
          <button
            type="button"
            onClick={() => void api.app.close()}
            className="flex h-8 w-11 items-center justify-center text-muted transition-colors hover:bg-danger hover:text-white"
            aria-label="Đóng"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </Tooltip>
      </div>
    </header>
  )
}
