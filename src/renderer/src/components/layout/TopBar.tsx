import { Bell, Download, Moon, Pause, Play, Sun } from 'lucide-react'
import { useUi } from '@/stores/ui'
import { useTickStore } from '@/stores/tick'
import { useUpdateStore } from '@/stores/update'
import { useAttention, useQueueState } from '@/hooks/useData'
import { Tooltip } from '@/components/ui/Tooltip'
import { api } from '@/lib/bridge'
import { cn } from '@/lib/cn'

const TITLES: Record<string, string> = {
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
  const navigate = useUi((state) => state.navigate)
  const tick = useTickStore((state) => state.tick)
  const attention = useAttention()
  const queue = useQueueState()
  const theme = useUi((state) => state.theme)
  const toggleTheme = useUi((state) => state.toggleTheme)
  const update = useUpdateStore((state) => state.info)
  const updating = useUpdateStore((state) => state.updating)
  const updateNow = useUpdateStore((state) => state.updateNow)

  const unread = (attention.data ?? []).filter((item) => !item.read).length
  const running = tick?.running ?? queue.data?.running ?? 0
  const queued = tick?.queued ?? queue.data?.queued ?? 0
  const paused = queue.data?.paused ?? false
  const title = TITLES[route.name]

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
    <div className="relative z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-border/70 bg-app/60 px-5 backdrop-blur">
      <div className="flex min-w-0 items-center gap-2">
        {title && <span className="text-[13px] font-medium text-text">{title}</span>}
        {route.name === 'project' && (
          <span className="rounded-md border border-border bg-text/[0.03] px-1.5 py-0.5 text-[10.5px] text-muted">
            bước {route.step}
          </span>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {update && update.state === 'co_ban_moi' && (
          <div className="mr-1 flex items-center gap-1.5">
            <span
              className="hidden items-center gap-1 rounded-lg border border-accent/25 bg-accent/[0.08] px-2 py-1.5 text-[10.5px] font-medium text-accent sm:flex"
              title={update.messageVi}
            >
              Phiên bản mới
              {update.latestVersion ? ` ${update.latestVersion}` : ''}
            </span>
            <button
              type="button"
              onClick={() => void updateNow()}
              disabled={updating}
              className="flex items-center gap-1.5 rounded-lg border border-accent/30 bg-accent/[0.12] px-2.5 py-1.5 text-[11px] font-medium text-accent transition-colors hover:bg-accent/[0.18] disabled:opacity-60"
              title="Tải bản mới, tự đóng FoodClip sau 3 giây rồi mở lại bằng phiên bản mới."
            >
              <Download className={cn('h-3.5 w-3.5', updating && 'animate-bounce')} />
              <span>Cập nhật ngay</span>
            </button>
          </div>
        )}
        {update && update.state === 'dang_tai' && (
          <span className="mr-1 flex items-center gap-1.5 rounded-lg border border-border bg-text/[0.02] px-2.5 py-1.5 text-[11px] font-medium text-muted">
            <Download className="h-3.5 w-3.5 animate-pulse text-accent" />
            Đang tải {update.percent ?? 0}%
          </span>
        )}
        <div className="mr-1 hidden items-center gap-2 rounded-lg border border-border/80 bg-text/[0.02] px-2.5 py-1.5 lg:flex">
          <span className={cn('h-1.5 w-1.5 rounded-full', paused ? 'bg-warning' : running > 0 ? 'bg-info blink-dot' : 'bg-success/70')} />
          <span className="text-[11px] font-medium text-muted">
            {paused ? 'Đang tạm dừng' : running > 0 ? `${running} việc đang chạy` : 'Sẵn sàng'}
          </span>
          {queued > 0 && <span className="text-[10.5px] text-faint">+ {queued} chờ</span>}
          <Tooltip content={paused ? 'Chạy tiếp hàng đợi' : 'Tạm dừng hàng đợi'} side="bottom">
            <button
              type="button"
              onClick={() => void toggleQueue()}
              className="ml-0.5 flex h-5 w-5 items-center justify-center rounded text-faint transition-colors hover:bg-text/[0.07] hover:text-text"
              aria-label={paused ? 'Chạy tiếp hàng đợi' : 'Tạm dừng hàng đợi'}
            >
              {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            </button>
          </Tooltip>
        </div>

        <Tooltip content={theme === 'light' ? 'Chuyển giao diện tối' : 'Chuyển giao diện sáng'} side="bottom">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-text/[0.06] hover:text-text"
            aria-label={theme === 'light' ? 'Chuyển giao diện tối' : 'Chuyển giao diện sáng'}
          >
            {theme === 'light' ? <Moon className="h-[17px] w-[17px]" /> : <Sun className="h-[17px] w-[17px]" />}
          </button>
        </Tooltip>

        <Tooltip content={unread > 0 ? `${unread} việc cần bạn xem` : 'Không có việc cần xem'} side="bottom">
          <button
            type="button"
            onClick={() => navigate({ name: 'home' })}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-text/[0.06] hover:text-text"
            aria-label="Việc cần xem"
          >
            <Bell className="h-[17px] w-[17px]" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-accent-gradient px-0.5 text-[9px] font-medium text-white">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>
        </Tooltip>
      </div>
    </div>
  )
}
