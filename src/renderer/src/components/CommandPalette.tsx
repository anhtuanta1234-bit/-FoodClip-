import * as RadixDialog from '@radix-ui/react-dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  BookOpen,
  FolderKanban,
  FolderOpen,
  Home,
  Plus,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { api } from '@/lib/bridge'
import { toast, useUi } from '@/stores/ui'
import { useProjects } from '@/hooks/useData'

interface PaletteItem {
  id: string
  label: string
  detail?: string
  icon: LucideIcon
  group: string
  run: () => void
}

export function CommandPalette(): JSX.Element {
  const open = useUi((state) => state.paletteOpen)
  const setOpen = useUi((state) => state.setPaletteOpen)
  const navigate = useUi((state) => state.navigate)
  const projects = useProjects()
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      window.setTimeout(() => inputRef.current?.focus(), 30)
    }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const base: PaletteItem[] = [
      {
        id: 'home',
        label: 'Về trang chủ',
        icon: Home,
        group: 'Đi tới',
        run: () => navigate({ name: 'home' })
      },
      {
        id: 'skills',
        label: 'Mở Kỹ năng',
        detail: 'Prompt ảnh, prompt video, giọng đọc',
        icon: Sparkles,
        group: 'Đi tới',
        run: () => navigate({ name: 'skills' })
      },
      {
        id: 'accounts',
        label: 'Mở Tài khoản',
        detail: 'Gemini, Flow, Muse, Firefly',
        icon: Users,
        group: 'Đi tới',
        run: () => navigate({ name: 'accounts' })
      },
      {
        id: 'guide',
        label: 'Mở Hướng dẫn',
        icon: BookOpen,
        group: 'Đi tới',
        run: () => navigate({ name: 'guide' })
      },
      {
        id: 'settings',
        label: 'Mở Cài đặt',
        icon: Settings,
        group: 'Đi tới',
        run: () => navigate({ name: 'settings' })
      },
      {
        id: 'diagnostics',
        label: 'Mở Chẩn đoán',
        icon: Activity,
        group: 'Đi tới',
        run: () => navigate({ name: 'diagnostics' })
      },
      {
        id: 'new-project',
        label: 'Tạo dự án mới',
        detail: 'Bắt đầu một video sản phẩm',
        icon: Plus,
        group: 'Thao tác',
        run: () => {
          setOpen(false)
          window.dispatchEvent(new CustomEvent('foodtool:new-project'))
        }
      },
      {
        id: 'open-folder',
        label: 'Mở thư mục dữ liệu',
        icon: FolderOpen,
        group: 'Thao tác',
        run: () => {
          void api.app.info().then((result) => {
            if (result.ok && result.data.dataRoot) {
              void api.app.openPath(result.data.dataRoot)
            } else {
              toast({ kind: 'warning', message: 'Chưa có thư mục dữ liệu' })
            }
          })
        }
      },
      {
        id: 'reload',
        label: 'Tải lại giao diện',
        detail: 'Ctrl R',
        icon: RefreshCw,
        group: 'Thao tác',
        run: () => void api.app.reload()
      }
    ]

    const projectItems: PaletteItem[] = (projects.data ?? []).slice(0, 8).map((project) => ({
      id: `project-${project.id}`,
      label: project.name,
      detail: `Bước ${project.stepCurrent} · ${project.sceneCount} cảnh`,
      icon: FolderKanban,
      group: 'Dự án gần đây',
      run: () => navigate({ name: 'project', projectId: project.id, step: project.stepCurrent })
    }))

    return [...base, ...projectItems]
  }, [navigate, projects.data, setOpen])

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    if (!keyword) return items
    return items.filter((item) =>
      `${item.label} ${item.detail ?? ''} ${item.group}`.toLowerCase().includes(keyword)
    )
  }, [items, query])

  useEffect(() => {
    setIndex(0)
  }, [query])

  const groups = useMemo(() => {
    const map = new Map<string, PaletteItem[]>()
    for (const item of filtered) {
      const list = map.get(item.group) ?? []
      list.push(item)
      map.set(item.group, list)
    }
    return Array.from(map.entries())
  }, [filtered])

  const flat = groups.flatMap(([, list]) => list)

  const activate = (item: PaletteItem | undefined): void => {
    if (!item) return
    setOpen(false)
    item.run()
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={setOpen}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="dialog-overlay fixed inset-0 z-[110] bg-black/55 backdrop-blur-[2px]" />
        <RadixDialog.Content
          className="dialog-content fixed left-1/2 top-[14vh] z-[120] w-[600px] max-w-[calc(100vw-80px)] overflow-hidden rounded-card border border-border-strong bg-card shadow-float"
          aria-describedby={undefined}
        >
          <RadixDialog.Title className="sr-only">Bảng lệnh nhanh</RadixDialog.Title>
          <div className="flex items-center gap-2.5 border-b border-border px-4">
            <span className="text-faint">
              <SearchGlyph />
            </span>
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  setIndex((value) => (flat.length ? (value + 1) % flat.length : 0))
                }
                if (event.key === 'ArrowUp') {
                  event.preventDefault()
                  setIndex((value) => (flat.length ? (value - 1 + flat.length) % flat.length : 0))
                }
                if (event.key === 'Enter') {
                  event.preventDefault()
                  activate(flat[index])
                }
              }}
              placeholder="Bạn muốn làm gì?"
              className="h-12 flex-1 bg-transparent text-[13.5px] text-text outline-none placeholder:text-faint"
            />
            <span className="rounded border border-border bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold text-faint">
              ESC
            </span>
          </div>

          <div className="max-h-[420px] overflow-y-auto p-2">
            {flat.length === 0 && (
              <div className="px-3 py-10 text-center text-[12.5px] text-muted">
                Không tìm thấy mục nào phù hợp. Thử từ khoá khác.
              </div>
            )}
            {groups.map(([group, list]) => (
              <div key={group} className="mb-1">
                <div className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-faint/80">
                  {group}
                </div>
                {list.map((item) => {
                  const position = flat.indexOf(item)
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setIndex(position)}
                      onClick={() => activate(item)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-[9px] px-2.5 py-2 text-left transition-colors',
                        position === index ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'
                      )}
                    >
                      <Icon className={cn('h-4 w-4 shrink-0', position === index ? 'text-accent' : 'text-faint')} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium text-text">{item.label}</span>
                        {item.detail && <span className="block truncate text-[11px] text-faint">{item.detail}</span>}
                      </span>
                      {position === index && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-faint" />}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  )
}

function SearchGlyph(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  )
}
