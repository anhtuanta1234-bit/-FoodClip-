import { useEffect, useMemo, useState } from 'react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Copy,
  FolderKanban,
  FolderOpen,
  HardDrive,
  Images,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react'
import { Page, PageHeader, SectionTitle, StatCard } from '@/components/layout/Page'
import { Button, EmptyState, ProgressBar, Skeleton } from '@/components/ui/primitives'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { FieldLabel, Input } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { errorText, api } from '@/lib/bridge'
import { formatBytes, formatRelative, greeting } from '@/lib/format'
import {
  useAttention,
  useDeleteProject,
  useDuplicateProject,
  useProjects,
  useRenameProject,
  useSettings,
  useSystemStatus
} from '@/hooks/useData'
import { toast, useUi } from '@/stores/ui'
import { useTickStore } from '@/stores/tick'
import { getSteps } from '@shared/constants'
import type { ProjectSummary } from '@shared/types'
import { NewProjectDialog } from '@/components/NewProjectDialog'

export function HomePage(): JSX.Element {
  const projects = useProjects()
  const attention = useAttention()
  const status = useSystemStatus()
  const settings = useSettings()
  const totalSteps = getSteps(settings.data?.removeLogo ?? false).length
  const tick = useTickStore((state) => state.tick)
  const navigate = useUi((state) => state.navigate)
  const [newOpen, setNewOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null)

  const list = projects.data ?? []
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date()),
    []
  )

  const sceneTotal = list.reduce((sum, project) => sum + project.sceneCount, 0)
  const exported = list.filter((project) => project.exportedAt).length
  const unread = (attention.data ?? []).filter((item) => !item.read)
  const disk = status.data?.disk
  const chromeMissing = status.data ? !status.data.chrome.ok : false

  return (
    <Page>
      <PageHeader
        eyebrow={today}
        title={`${greeting()}! Hôm nay mình làm video gì?`}
        description="Mọi thứ nằm trong ổ dữ liệu của bạn. Chọn một dự án để làm tiếp, hoặc tạo dự án mới cho sản phẩm hôm nay."
        actions={
          <Button variant="primary" leftIcon={Plus} onClick={() => setNewOpen(true)}>
            Tạo dự án mới
          </Button>
        }
      />

      {(chromeMissing || disk?.low) && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warning/25 bg-warning/[0.07] px-4 py-3">
          <AlertCircle className="h-[18px] w-[18px] shrink-0 text-warning" />
          <div className="min-w-0 flex-1 text-[12px] leading-relaxed text-warning">
            {chromeMissing && <span>Chưa thấy Google Chrome. Bạn cần cài Chrome để chạy các bước tự động. </span>}
            {disk?.low && <span>Ổ dữ liệu chỉ còn {formatBytes(disk.freeBytes)}. Hãy dọn bớt trước khi làm video dài.</span>}
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate({ name: 'diagnostics' })}>
            Kiểm tra ngay
          </Button>
        </div>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard
          label="Dự án"
          value={projects.isLoading ? '…' : list.length}
          detail={list.length === 0 ? 'chưa có dự án nào' : `${list.filter((p) => p.stepCurrent > 1).length} dự án đang làm`}
          icon={<FolderKanban className="h-[18px] w-[18px]" />}
          tone="accent"
        />
        <StatCard
          label="Cảnh đã tách"
          value={projects.isLoading ? '…' : sceneTotal}
          detail="từ video nguồn"
          icon={<Images className="h-[18px] w-[18px]" />}
        />
        <StatCard
          label="Video đã xuất"
          value={projects.isLoading ? '…' : exported}
          detail="sẵn sàng đăng"
          icon={<Clapperboard className="h-[18px] w-[18px]" />}
          tone="success"
        />
        <StatCard
          label="Ổ dữ liệu còn"
          value={disk ? formatBytes(disk.freeBytes) : tick?.diskFreeGb ? `${tick.diskFreeGb.toFixed(1)} GB` : '…'}
          detail={disk ? `trên ${formatBytes(disk.totalBytes)}` : 'đang kiểm tra'}
          icon={<HardDrive className="h-[18px] w-[18px]" />}
          tone={disk?.low ? 'warning' : 'neutral'}
        />
      </div>

      {unread.length > 0 && (
        <div className="mb-6">
          <SectionTitle
            title={`Việc cần bạn xem (${unread.length})`}
            hint="Những việc máy không tự quyết được sẽ dừng ở đây."
          />
          <div className="space-y-2">
            {unread.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-3 rounded-xl border border-warning/20 bg-warning/[0.045] px-4 py-3"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium text-text">{item.title}</div>
                  <div className="mt-0.5 text-[11.5px] leading-relaxed text-muted">{item.detail}</div>
                </div>
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    void api.attention.markRead(item.id)
                    void attention.refetch()
                    if (item.projectId) {
                      navigate({ name: 'project', projectId: item.projectId, step: 1 })
                    } else {
                      navigate({ name: 'diagnostics' })
                    }
                  }}
                >
                  {item.actionLabel ?? 'Xem'}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <SectionTitle
        title="Dự án của bạn"
        hint={
          list.length > 0
            ? `${list.length} dự án · bấm vào thẻ để mở đúng bước đang làm`
            : 'Mỗi sản phẩm là một dự án riêng, dữ liệu nằm trong ổ E:'
        }
        action={
          list.length > 0 ? (
            <Button size="sm" variant="ghost" leftIcon={Sparkles} onClick={() => navigate({ name: 'guide' })}>
              Xem quy trình
            </Button>
          ) : undefined
        }
      />

      {projects.isLoading ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-[184px] rounded-card" />
          ))}
        </div>
      ) : projects.error ? (
        <div className="card px-5 py-8 text-center text-[12.5px] text-danger">{errorText(projects.error)}</div>
      ) : list.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Clapperboard}
            title="Chưa có dự án nào"
            body="Tạo dự án đầu tiên, dán link video TikTok, rồi để FoodClip tách cảnh và viết prompt cho bạn."
            action={
              <div className="flex items-center gap-2">
                <Button variant="primary" leftIcon={Plus} onClick={() => setNewOpen(true)}>
                  Tạo dự án đầu tiên
                </Button>
                <Button variant="ghost" leftIcon={Wand2} onClick={() => navigate({ name: 'guide' })}>
                  Xem cách làm
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {list.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              totalSteps={totalSteps}
              onRename={() => setRenameTarget(project)}
              onDelete={() => setDeleteTarget(project)}
            />
          ))}
        </div>
      )}

      <NewProjectDialog open={newOpen} onOpenChange={setNewOpen} />
      <RenameDialog project={renameTarget} onClose={() => setRenameTarget(null)} />
      <DeleteDialog project={deleteTarget} onClose={() => setDeleteTarget(null)} />
    </Page>
  )
}

function ProjectCard({
  project,
  totalSteps,
  onRename,
  onDelete
}: {
  project: ProjectSummary
  totalSteps: number
  onRename: () => void
  onDelete: () => void
}): JSX.Element {
  const navigate = useUi((state) => state.navigate)
  const duplicate = useDuplicateProject()
  const completed = project.stepStatus.filter((status) => status === 2).length
  const progress = Math.round((completed / totalSteps) * 100)
  const open = (): void => navigate({ name: 'project', projectId: project.id, step: project.stepCurrent })

  return (
    <div
      className="group card relative flex cursor-pointer flex-col overflow-hidden transition-all duration-150 hover:-translate-y-0.5 hover:border-border-strong"
      onClick={open}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') open()
      }}
    >
      <div className="relative h-[92px] overflow-hidden bg-[#10141B]">
        {project.coverUrl ? (
          <img src={project.coverUrl} alt="" className="h-full w-full object-cover opacity-90" draggable={false} />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(120%_120%_at_20%_0%,rgba(255,122,26,.16),transparent_55%),radial-gradient(120%_120%_at_100%_100%,rgba(255,61,110,.14),transparent_55%)]">
            <Clapperboard className="h-7 w-7 text-white/25" strokeWidth={1.5} />
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-card to-transparent" />
        <div className="absolute left-3 top-2.5">
          <span className="rounded-md border border-white/10 bg-black/35 px-1.5 py-0.5 text-[10px] font-medium text-white/85 backdrop-blur">
            Bước {project.stepCurrent}/{totalSteps}
          </span>
        </div>
        <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100" onClick={(event) => event.stopPropagation()}>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-black/40 text-white/85 backdrop-blur transition-colors hover:bg-black/60"
                aria-label="Tuỳ chọn dự án"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={5}
                className="popover-content z-[95] w-[190px] rounded-xl border border-border-strong bg-raised p-1 shadow-float"
              >
                <MenuAction icon={FolderOpen} label="Mở dự án" onSelect={open} />
                <MenuAction icon={FolderOpen} label="Mở thư mục" onSelect={() => void api.app.openPath(project.folderPath)} />
                <MenuAction icon={Pencil} label="Đổi tên" onSelect={onRename} />
                <MenuAction
                  icon={Copy}
                  label="Nhân bản"
                  onSelect={() => {
                    duplicate.mutate(project.id, {
                      onSuccess: (copy) => toast({ kind: 'success', message: `Đã nhân bản thành “${copy.name}”` }),
                      onError: (error) => toast({ kind: 'error', message: errorText(error) })
                    })
                  }}
                />
                <DropdownMenu.Separator className="my-1 h-px bg-border" />
                <MenuAction icon={Trash2} label="Xoá dự án" danger onSelect={onDelete} />
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-2.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 text-[12.5px] font-medium leading-snug text-text">{project.name}</h3>
          {project.exportedAt && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />}
        </div>
        <div className="mt-auto pt-3">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-faint">
            <span>{project.sceneCount} cảnh · {completed}/{totalSteps} bước</span>
            <span>{formatRelative(project.updatedAt)}</span>
          </div>
          <ProgressBar value={progress} className="h-1.5" />
        </div>
      </div>
    </div>
  )
}

function MenuAction({
  icon: Icon,
  label,
  onSelect,
  danger
}: {
  icon: typeof FolderOpen
  label: string
  onSelect: () => void
  danger?: boolean
}): JSX.Element {
  return (
    <DropdownMenu.Item
      onSelect={() => {
        onSelect()
      }}
      className={cn(
        'flex h-8 cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 text-[12px] font-medium outline-none transition-colors',
        danger ? 'text-danger focus:bg-danger/10' : 'text-muted focus:bg-text/[0.07] focus:text-text'
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </DropdownMenu.Item>
  )
}

function RenameDialog({ project, onClose }: { project: ProjectSummary | null; onClose: () => void }): JSX.Element {
  const rename = useRenameProject()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setValue(project?.name ?? '')
    setError(null)
  }, [project?.id, project?.name])

  const submit = async (): Promise<void> => {
    if (!project) return
    try {
      await rename.mutateAsync({ id: project.id, name: value })
      toast({ kind: 'success', message: 'Đã đổi tên dự án' })
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Đổi tên dự án"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Để sau
          </Button>
          <Button variant="primary" loading={rename.isPending} onClick={() => void submit()}>
            Lưu tên
          </Button>
        </>
      }
    >
      <FieldLabel required>Tên dự án</FieldLabel>
      <Input
        autoFocus
        value={value}
        invalid={Boolean(error)}
        onChange={(event) => {
          setValue(event.target.value)
          setError(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void submit()
        }}
      />
      {error && <p className="mt-1.5 text-[11.5px] text-danger">{error}</p>}
      <p className="mt-2 text-[11px] text-faint">Đổi tên chỉ đổi tên hiển thị, thư mục dữ liệu giữ nguyên.</p>
    </Dialog>
  )
}

function DeleteDialog({ project, onClose }: { project: ProjectSummary | null; onClose: () => void }): JSX.Element {
  const remove = useDeleteProject()
  return (
    <ConfirmDialog
      open={Boolean(project)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Xoá dự án “${project?.name ?? ''}”?`}
      body={
        <>
          Toàn bộ cảnh, ảnh và video của dự án sẽ bị xoá khỏi ổ dữ liệu. Thao tác này không hoàn tác được.
          <div className="mt-2 rounded-lg border border-border bg-input/60 px-3 py-2 text-[11px] text-faint">
            {project ? `${project.folderPath}` : ''}
          </div>
        </>
      }
      confirmLabel="Xoá dự án"
      tone="danger"
      loading={remove.isPending}
      onConfirm={() => {
        if (!project) return
        remove.mutate(project.id, {
          onSuccess: () => {
            toast({ kind: 'success', message: `Đã xoá “${project.name}”` })
            onClose()
          },
          onError: (error) => toast({ kind: 'error', message: errorText(error) })
        })
      }}
    />
  )
}
