import {
  Activity,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Cpu,
  Home,
  Settings,
  Sparkles,
  Users,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { useUi, type Route } from '@/stores/ui'
import { useTickStore } from '@/stores/tick'
import { useAttention } from '@/hooks/useData'
import { LogoLockup } from '@/components/brand/Logo'
import { Tooltip } from '@/components/ui/Tooltip'

interface NavEntry {
  key: string
  label: string
  icon: LucideIcon
  route: Route
  hint: string
}

const NAV_MAIN: NavEntry[] = [
  { key: 'home', label: 'Trang chủ', icon: Home, route: { name: 'home' }, hint: 'Dự án và tiến độ hôm nay' },
  { key: 'skills', label: 'Kỹ năng', icon: Sparkles, route: { name: 'skills' }, hint: 'Prompt ảnh, prompt video, giọng đọc' },
  { key: 'accounts', label: 'Tài khoản', icon: Users, route: { name: 'accounts' }, hint: 'Tài khoản cho từng dịch vụ' }
]

const NAV_SIDE: NavEntry[] = [
  { key: 'guide', label: 'Hướng dẫn', icon: BookOpen, route: { name: 'guide' }, hint: 'Cách chạy từng bước' },
  { key: 'settings', label: 'Cài đặt', icon: Settings, route: { name: 'settings' }, hint: 'Thư mục, Chrome, thời gian chờ' },
  { key: 'diagnostics', label: 'Chẩn đoán', icon: Activity, route: { name: 'diagnostics' }, hint: 'Kiểm tra máy và phiên trình duyệt' }
]

function itemActive(route: Route, entry: NavEntry): boolean {
  return route.name === entry.route.name
}

function NavItem({
  entry,
  collapsed,
  active
}: {
  entry: NavEntry
  collapsed: boolean
  active: boolean
}): JSX.Element {
  const navigate = useUi((state) => state.navigate)
  const Icon = entry.icon
  const button = (
    <button
      type="button"
      onClick={() => navigate(entry.route)}
      className={cn(
        'group relative flex h-9 w-full items-center gap-3 rounded-[9px] px-2.5 text-[12.5px] font-medium transition-colors duration-150',
        active ? 'bg-text/[0.07] text-text' : 'text-muted hover:bg-text/[0.045] hover:text-text',
        collapsed && 'justify-center px-0'
      )}
      aria-current={active ? 'page' : undefined}
    >
      {active && (
        <span className="absolute -left-2 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-accent-gradient" />
      )}
      <Icon className={cn('h-[17px] w-[17px] shrink-0', active ? 'text-accent' : 'text-faint group-hover:text-muted')} strokeWidth={2} />
      {!collapsed && <span className="truncate">{entry.label}</span>}
    </button>
  )
  if (!collapsed) return button
  return (
    <Tooltip content={entry.label} side="right">
      {button}
    </Tooltip>
  )
}

export function Sidebar(): JSX.Element {
  const collapsed = useUi((state) => state.collapsed)
  const toggleCollapsed = useUi((state) => state.toggleCollapsed)
  const route = useUi((state) => state.route)
  const tick = useTickStore((state) => state.tick)
  const attention = useAttention()
  const unread = (attention.data ?? []).filter((item) => !item.read).length

  return (
    <aside
      className={cn(
        'relative z-30 flex shrink-0 flex-col border-r border-border/70 bg-sidebar/80 transition-[width] duration-200 ease-smooth',
        collapsed ? 'w-[68px]' : 'w-[236px]'
      )}
    >
      <div className={cn('flex h-[58px] items-center border-b border-border/60', collapsed ? 'justify-center px-0' : 'px-4')}>
        <button
          type="button"
          onClick={() => useUi.getState().navigate({ name: 'home' })}
          className="rounded-lg outline-none"
          aria-label="Về trang chủ"
        >
          <LogoLockup collapsed={collapsed} />
        </button>
      </div>

      <nav className={cn('flex flex-1 flex-col gap-0.5 overflow-y-auto px-2 py-3', collapsed && 'items-stretch')}>
        <div className={cn('mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-[0.13em] text-faint/70', collapsed && 'sr-only')}>
          Làm việc
        </div>
        {NAV_MAIN.map((entry) => (
          <NavItem key={entry.key} entry={entry} collapsed={collapsed} active={itemActive(route, entry)} />
        ))}

        <div className={cn('mb-1.5 mt-4 px-2.5 text-[10px] font-medium uppercase tracking-[0.13em] text-faint/70', collapsed && 'sr-only')}>
          Khác
        </div>
        {NAV_SIDE.map((entry) => (
          <NavItem key={entry.key} entry={entry} collapsed={collapsed} active={itemActive(route, entry)} />
        ))}

        {!collapsed && (
          <div className="mt-5 rounded-xl border border-border/80 bg-text/[0.02] p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                <Cpu className="h-3.5 w-3.5 text-faint" />
                Máy đang chạy
              </span>
              <span className="flex items-center gap-1.5 text-[10.5px] text-faint">
                <span className="blink-dot h-1.5 w-1.5 rounded-full bg-success" />
                ổn định
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5">
              <Meter label="RAM" value={tick?.ramUsedPercent ?? 0} />
              <Meter label="CPU" value={tick?.cpuUsagePercent ?? 0} />
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-border/70 pt-2 text-[10.5px] text-faint">
              <span>{tick ? `${tick.running} việc đang chạy` : 'đang chờ số liệu'}</span>
              <span>{tick?.queued ? `${tick.queued} chờ` : 'trống'}</span>
            </div>
          </div>
        )}
      </nav>

      <div className={cn('flex items-center border-t border-border/60 p-2.5', collapsed ? 'justify-center' : 'justify-between')}>
        <Tooltip content="Trợ giúp nhanh" side="right">
          <button
            type="button"
            onClick={() => useUi.getState().navigate({ name: 'guide' })}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-faint transition-colors hover:bg-text/[0.05] hover:text-text"
            aria-label="Trợ giúp nhanh"
          >
            <CircleHelp className="h-[17px] w-[17px]" />
          </button>
        </Tooltip>
        {!collapsed && (
          <span className="text-[10px] text-faint/80">
            {unread > 0 ? `${unread} việc cần xem` : 'Không có việc gấp'}
          </span>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          className={cn(
            'flex h-8 items-center justify-center gap-1.5 rounded-lg text-faint transition-colors hover:bg-text/[0.05] hover:text-text',
            collapsed ? 'w-8 px-0' : 'w-auto px-2'
          )}
          aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronLeft className="h-4 w-4" />
              <span className="text-[11px] font-medium whitespace-nowrap">Thu gọn</span>
            </>
          )}
        </button>
      </div>
    </aside>
  )
}

function Meter({ label, value }: { label: string; value: number }): JSX.Element {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div className="flex items-center gap-2">
      <span className="w-7 text-[9.5px] font-medium uppercase tracking-wider text-faint">{label}</span>
      <span className="h-1 flex-1 overflow-hidden rounded-full bg-text/[0.08]">
        <span
          className={cn(
            'block h-full rounded-full transition-[width] duration-700 ease-smooth',
            clamped > 85 ? 'bg-danger' : clamped > 65 ? 'bg-warning' : 'bg-success/80'
          )}
          style={{ width: `${clamped}%` }}
        />
      </span>
      <span className="w-7 text-right text-[9.5px] tabular-nums text-faint">{clamped}%</span>
    </div>
  )
}
