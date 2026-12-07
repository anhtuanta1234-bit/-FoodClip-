import { useEffect, useState } from 'react'
import { Bell, Command, Pause, Play, Plus, Search } from 'lucide-react'
import { useUi } from '@/stores/ui'
import { useTickStore } from '@/stores/tick'
import { useAttention, useQueueState } from '@/hooks/useData'
import { Button, IconButton, Kbd } from '@/components/ui/primitives'
import { Tooltip } from '@/components/ui/Tooltip'
import { NewProjectDialog } from '@/components/NewProjectDialog'
import { api } from '@/lib/bridge'
import { cn } from '@/lib/cn'

const TITLES: Record<string, string> = {
  home: 'Trang chủ',
  skills: 'Kỹ năng',
  accounts: 'Tài khoản',
  guide: 'Hướng dẫn',
  settings: 'Cài đặt',
  diagnostics: 'Chẩn đoán',
  project: 'Dự án',
  onboarding: 'Bắt đầu'
}

export function TopBar(): JSX.Element {
  const route = useUi((state) => state.route)
  const setPaletteOpen = useUi((state) => state.setPaletteOpen)
  const navigate = useUi((state) => state.navigate)
  const tick = useTickStore((state) => state.tick)
  const attention = useAttention()
  const queue = useQueueState()
  const [newProjectOpen, setNewProjectOpen] = useState(false)

  useEffect(() => {
    const onNewProject = (): void => setNewProjectOpen(true)
    window.addEventListener('foodtool:new-project', onNewProject)
    return () => window.removeEventListener('foodtool:new-project', onNewProject)
  }, [])

  const unread = (attention.data ?? []).filter((item) => !item.read).length
  const running = tick?.running ?? queue.data?.running ?? 0
  const queued = tick?.queued ?? queue.data?.queued ?? 0
  const paused = queue.data?.paused ?? false

  const toggleQueue = async (): Promise<void> => {
    try {
      if (paused) await api.queue.resume()
      else await api.queue.pause()
      void queue.refetch()
    } catch {
      // The next tick will resync.
    }
  }

  return (
    <>
      <div className="relative z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-border/70 bg-app/60 px-5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[13px] font-semibold text-text">{TITLES[route.name] ?? 'Food Tool'}</span>
          {route.name === 'project' && (
            <span className="rounded-md border border-border bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-muted">
              bước {route.step}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="group ml-2 flex h-8 w-[280px] items-center gap-2 rounded-[9px] border border-border bg-input/70 px-2.5 text-[12px] text-faint transition-colors hover:border-border-strong hover:text-muted"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 text-left">Tìm việc, dự án, kỹ năng…</span>
          <span className="flex items-center gap-0.5">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </span>
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          <div className="mr-1 hidden items-center gap-2 rounded-lg border border-border/80 bg-white/[0.02] px-2.5 py-1.5 lg:flex">
            <span className={cn('h-1.5 w-1.5 rounded-full', paused ? 'bg-warning' : running > 0 ? 'bg-info blink-dot' : 'bg-success/70')} />
            <span className="text-[11px] font-medium text-muted">
              {paused ? 'Đang tạm dừng' : running > 0 ? `${running} việc đang chạy` : 'Sẵn sàng'}
            </span>
            {queued > 0 && <span className="text-[10.5px] text-faint">· {queued} chờ</span>}
            <Tooltip content={paused ? 'Chạy tiếp hàng đợi' : 'Tạm dừng hàng đợi'} side="bottom">
              <button
                type="button"
                onClick={() => void toggleQueue()}
                className="ml-0.5 flex h-5 w-5 items-center justify-center rounded text-faint transition-colors hover:bg-white/[0.07] hover:text-text"
                aria-label={paused ? 'Chạy tiếp hàng đợi' : 'Tạm dừng hàng đợi'}
              >
                {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              </button>
            </Tooltip>
          </div>

          <Tooltip content={unread > 0 ? `${unread} việc cần bạn xem` : 'Không có việc cần xem'} side="bottom">
            <button
              type="button"
              onClick={() => navigate({ name: 'home' })}
              className="relative flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-white/[0.06] hover:text-text"
              aria-label="Việc cần xem"
            >
              <Bell className="h-[17px] w-[17px]" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent-gradient px-0.5 text-[9px] font-bold text-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>
          </Tooltip>

          <IconButton
            icon={Command}
            label="Bảng lệnh nhanh (Ctrl K)"
            onClick={() => setPaletteOpen(true)}
            className="hidden sm:flex"
          />

          <Button variant="primary" size="sm" leftIcon={Plus} onClick={() => setNewProjectOpen(true)}>
            Tạo dự án
          </Button>
        </div>
      </div>
      <NewProjectDialog open={newProjectOpen} onOpenChange={setNewProjectOpen} />
    </>
  )
}
