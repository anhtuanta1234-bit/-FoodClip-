import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Clock3,
  FileSpreadsheet,
  Film,
  FolderOpen,
  Image,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X
} from 'lucide-react'
import { Page } from '@/components/layout/Page'
import { StepBar } from '@/components/layout/StepBar'
import { Badge } from '@/components/ui/Badge'
import { Button, Chip, EmptyState, FieldLabel, Input, ProgressBar, Skeleton, Textarea } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { useProject } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { formatDateTime, formatDuration, formatRelative } from '@/lib/format'
import { toast, useUi } from '@/stores/ui'
import { STEPS } from '@shared/constants'
import { splitCaption } from '@shared/scene-utils'
import type { Project, Scene } from '@shared/types'
import { cn } from '@/lib/cn'

interface StepCopy {
  title: string
  body: string
}

const STEP_COPY: Record<number, StepCopy> = {
  1: { title: 'Lấy cảnh từ video nguồn', body: 'Dán link TikTok hoặc kéo video từ máy vào đây. FoodClip sẽ tải video, tách thành từng cảnh ngắn và lưu vào dự án.' },
  2: { title: 'Viết prompt ảnh cho từng cảnh', body: 'Gemini đọc mô tả sản phẩm và viết prompt ảnh riêng cho từng cảnh.' },
  3: { title: 'Tạo ảnh bằng Google Flow', body: 'Ảnh được tạo trong phiên Chrome riêng của bạn.' },
  4: { title: 'Viết prompt video', body: 'Từ ảnh đã chọn, viết chuyển động máy quay và hành động cho từng cảnh.' },
  5: { title: 'Tạo video bằng Firefly và Muse', body: 'Hai dịch vụ chạy song song theo làn riêng.' },
  6: { title: 'Dựng video và lồng giọng đọc', body: 'Ghép các cảnh đã chọn, thêm nhạc và giọng đọc.' },
  7: { title: 'Xuất video để đăng', body: 'Chọn độ phân giải, kiểm tra dung lượng và xuất ra thư mục riêng.' }
}

export function ProjectPage({ projectId, step }: { projectId: string; step: number }): JSX.Element {
  const projectQuery = useProject(projectId)
  const navigate = useUi((state) => state.navigate)

  if (projectQuery.isLoading) {
    return (
      <div className="flex h-full flex-col">
        <div className="h-[116px] shrink-0 border-b border-border/70" />
        <div className="p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-4 h-[220px] w-full rounded-card" />
        </div>
      </div>
    )
  }

  if (projectQuery.error || !projectQuery.data) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <EmptyState
          icon={Clapperboard}
          title="Không mở được dự án"
          body={projectQuery.error ? errorText(projectQuery.error) : 'Dự án này có thể đã bị xoá.'}
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'home' })}>
              Về trang chủ
            </Button>
          }
        />
      </div>
    )
  }

  const { project, scenes } = projectQuery.data
  const current = Math.min(7, Math.max(1, step))
  const copy = STEP_COPY[current]!

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepBar
        current={current}
        statuses={project.stepStatus}
        projectName={project.name}
        onSelect={(next) => navigate({ name: 'project', projectId, step: next })}
        onBack={() => navigate({ name: 'home' })}
      />

      <Page className="min-h-0 flex-1">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2">
              <Chip tone="accent" icon={current === 1 ? Scissors : current === 2 ? Sparkles : current === 3 ? Image : current === 4 ? Film : current === 5 ? Wand2 : current === 6 ? Clock3 : Upload}>
                Bước {current}
              </Chip>
              {project.exportedAt && <Chip tone="success">Đã xuất video</Chip>}
              {project.orderLocked && <Chip tone="warning" icon={Lock}>Đã khoá thứ tự cảnh</Chip>}
            </div>
            <h1 className="text-[21px] font-bold leading-tight tracking-[-0.02em] text-text">{copy.title}</h1>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-muted">{copy.body}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={FolderOpen}
              onClick={() => {
                void api.app.openPath(project.projectDir).then((result) => {
                  if (!result.ok) toast({ kind: 'error', message: result.error.messageVi })
                })
              }}
            >
              Mở thư mục
            </Button>
          </div>
        </div>

        {current === 1 ? (
          <Step1Panel project={project} scenes={scenes} onChanged={() => void projectQuery.refetch()} />
        ) : (
          <PlaceholderStep current={current} scenes={scenes} project={project} />
        )}
      </Page>
    </div>
  )
}

function Step1Panel({
  project,
  scenes,
  onChanged
}: {
  project: Project
  scenes: Scene[]
  onChanged: () => void
}): JSX.Element {
  const [sourceUrl, setSourceUrl] = useState(project.sourceUrl ?? '')
  const [localPath, setLocalPath] = useState<string | null>(null)
  const [caption, setCaption] = useState(project.caption ?? '')
  const [hashtags, setHashtags] = useState(project.hashtags ?? '')
  const [productName, setProductName] = useState(project.productName ?? '')
  const [productInfo, setProductInfo] = useState(project.productInfo ?? '')
  const [busy, setBusy] = useState(false)
  const [busyText, setBusyText] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setSourceUrl(project.sourceUrl ?? '')
    setCaption(project.caption ?? '')
    setHashtags(project.hashtags ?? '')
    setProductName(project.productName ?? '')
    setProductInfo(project.productInfo ?? '')
  }, [project.id, project.sourceUrl, project.caption, project.hashtags, project.productName, project.productInfo])

  useEffect(() => {
    setSelectedIds(new Set())
  }, [project.id])

  const selectedScenes = useMemo(() => scenes.filter((scene) => selectedIds.has(scene.id)), [scenes, selectedIds])
  const canImport = !busy && (sourceUrl.trim().length > 0 || Boolean(localPath))

  const applyCaptionSplit = () => {
    const split = splitCaption(caption)
    setCaption(split.caption)
    if (split.tags.length > 0) setHashtags(split.tags.map((tag) => `#${tag}`).join(' '))
  }

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) return
    const filePath = (file as File & { path?: string }).path
    if (!filePath) {
      toast({ kind: 'error', message: 'Không đọc được đường dẫn file. Hãy dùng nút chọn video.' })
      return
    }
    setLocalPath(filePath)
    toast({ kind: 'success', message: `Đã chọn video: ${file.name}` })
  }

  const runImport = async () => {
    if (!canImport) return
    setBusy(true)
    setBusyText(localPath ? 'Đang đọc video và tách cảnh...' : 'Đang tải video và tách cảnh...')
    try {
      const split = splitCaption(caption)
      const result = await api.scenes.importSource({
        projectId: project.id,
        sourceUrl: localPath ? null : sourceUrl.trim() || null,
        localPath,
        caption: split.caption || caption.trim() || null,
        hashtags: split.tags.length > 0 ? split.tags.map((tag) => `#${tag}`).join(' ') : hashtags.trim() || null,
        productName: productName.trim() || null,
        productInfo: productInfo.trim() || null
      })
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      if (result.data.warning) {
        toast({ kind: 'warning', message: result.data.warning })
      }
      if (result.data.excelWarning) {
        toast({ kind: 'warning', message: result.data.excelWarning })
      }
      toast({
        kind: 'success',
        message: `Đã tách ${result.data.scenes.length} cảnh`,
        detail: result.data.excelFile ? 'Đã ghi vào Excel hôm nay.' : 'Video đã được lưu vào dự án.'
      })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setBusy(false)
      setBusyText('')
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAll = () => setSelectedIds(new Set(scenes.map((scene) => scene.id)))
  const clearSelection = () => setSelectedIds(new Set())

  const moveScene = async (sceneId: string, direction: -1 | 1) => {
    if (project.orderLocked) {
      toast({ kind: 'warning', message: 'Thứ tự đang bị khoá. Hãy mở khoá để đổi thứ tự.' })
      return
    }
    const index = scenes.findIndex((scene) => scene.id === sceneId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= scenes.length) return
    const ordered = [...scenes]
    const [item] = ordered.splice(index, 1)
    ordered.splice(target, 0, item!)
    const result = await api.scenes.reorder(project.id, ordered.map((scene) => scene.id))
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    onChanged()
  }

  const smartSort = async () => {
    if (project.orderLocked) {
      toast({ kind: 'warning', message: 'Thứ tự đang bị khoá. Hãy mở khoá để đổi thứ tự.' })
      return
    }
    const result = await api.scenes.smartSort(project.id)
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    toast({ kind: 'success', message: result.data.note || 'Đã sắp xếp cảnh.' })
    onChanged()
  }

  const removeSelected = async () => {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    const result = await api.scenes.remove(project.id, ids)
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    setSelectedIds(new Set())
    setConfirmDelete(false)
    toast({ kind: 'success', message: `Đã xoá ${result.data.removed} cảnh.` })
    onChanged()
  }

  const toggleLockOrder = async () => {
    const result = await api.projects.setOrderLocked(project.id, !project.orderLocked)
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    toast({ kind: 'success', message: result.data.orderLocked ? 'Đã khoá thứ tự cảnh.' : 'Đã mở khoá thứ tự cảnh.' })
    onChanged()
  }

  const openExcelToday = async () => {
    const info = await api.app.info()
    if (!info.ok || !info.data.dataRoot) {
      toast({ kind: 'error', message: 'Chưa có thư mục dữ liệu.' })
      return
    }
    const excelDir = `${info.data.dataRoot}\\Excel`
    const result = await api.app.openPath(excelDir)
    if (!result.ok) toast({ kind: 'error', message: result.error.messageVi })
  }

  const sourcePreview = project.sourceUrlMedia

  return (
    <div className="grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
      <div className="space-y-4">
        <div className="card px-4 py-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-text">Nguồn video</div>
              <div className="mt-0.5 text-[11px] text-faint">Dán link TikTok hoặc kéo video từ máy vào đây.</div>
            </div>
            {busy && <Chip tone="info" icon={Loader2}>{busyText || 'Đang xử lý...'}</Chip>}
          </div>

          <div className="space-y-3">
            <div>
              <FieldLabel>Link TikTok</FieldLabel>
              <div className="relative">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
                <Input
                  value={sourceUrl}
                  onChange={(event) => setSourceUrl(event.target.value)}
                  placeholder="Dán link video TikTok..."
                  className="pl-9"
                  disabled={busy}
                />
              </div>
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault()
                setDragOver(true)
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={cn(
                'rounded-xl border border-dashed px-4 py-4 text-center transition-colors',
                dragOver ? 'border-accent bg-accent/10' : 'border-border bg-white/[0.02]'
              )}
            >
              <Upload className="mx-auto mb-2 h-5 w-5 text-faint" />
              <div className="text-[12px] font-medium text-text">Kéo thả video từ máy vào đây</div>
              <div className="mt-1 text-[10.5px] text-faint">Hỗ trợ .mp4, .mov, .webm</div>
              <div className="mt-3 flex items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={busy}
                >
                  Chọn video
                </Button>
                {localPath && (
                  <Button variant="ghost" size="sm" leftIcon={X} onClick={() => setLocalPath(null)} disabled={busy}>
                    Bỏ file
                  </Button>
                )}
              </div>
              {localPath && <div className="mt-2 truncate text-[10.5px] text-muted">{localPath}</div>}
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  const filePath = (file as (File & { path?: string }) | undefined)?.path
                  if (filePath) setLocalPath(filePath)
                  event.currentTarget.value = ''
                }}
              />
            </div>

            <div>
              <FieldLabel hint="tự tách hashtag khi bấm nút bên dưới">Caption</FieldLabel>
              <Textarea
                value={caption}
                onChange={(event) => setCaption(event.target.value)}
                placeholder="Dán caption video vào đây..."
                rows={4}
                disabled={busy}
              />
              <div className="mt-2 flex items-center gap-2">
                <Button variant="soft" size="sm" onClick={applyCaptionSplit} disabled={busy || !caption.trim()}>
                  Tách hashtag
                </Button>
                <span className="text-[10.5px] text-faint">Sẽ giữ emoji và xuống dòng.</span>
              </div>
            </div>

            <div>
              <FieldLabel>Hashtag</FieldLabel>
              <Input value={hashtags} onChange={(event) => setHashtags(event.target.value)} placeholder="#doanvat #snack" disabled={busy} />
            </div>

            <div>
              <FieldLabel>Tên sản phẩm</FieldLabel>
              <Input value={productName} onChange={(event) => setProductName(event.target.value)} placeholder="Ví dụ: Bánh tráng trộn vị bò" disabled={busy} />
            </div>

            <div>
              <FieldLabel>Thông tin sản phẩm</FieldLabel>
              <Textarea value={productInfo} onChange={(event) => setProductInfo(event.target.value)} placeholder="Mô tả ngắn về sản phẩm..." rows={3} disabled={busy} />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button variant="primary" leftIcon={busy ? Loader2 : Scissors} loading={busy} disabled={!canImport} onClick={() => void runImport()}>
                {busy ? 'Đang lấy video...' : 'Lấy video và tách cảnh'}
              </Button>
              <Button variant="secondary" leftIcon={FileSpreadsheet} onClick={() => void openExcelToday()}>
                Mở Excel hôm nay
              </Button>
            </div>
          </div>
        </div>

        <div className="card px-4 py-4">
          <div className="text-[12px] font-semibold text-text">Video nguồn</div>
          <div className="mt-1 text-[11px] text-faint">Xem lại video đã lưu trong dự án.</div>
          <div className="mt-3 overflow-hidden rounded-xl border border-border bg-black/30">
            {sourcePreview ? (
              <video src={sourcePreview} controls className="aspect-[9/16] max-h-[420px] w-full bg-black object-contain" />
            ) : (
              <div className="flex aspect-[16/9] items-center justify-center text-[12px] text-faint">
                Chưa có video nguồn
              </div>
            )}
          </div>
          {project.sourceUrl && <div className="mt-2 truncate text-[10.5px] text-faint">{project.sourceUrl}</div>}
        </div>
      </div>

      <div className="space-y-4">
        <div className="card px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-text">Cảnh đã tách</div>
              <div className="mt-0.5 text-[11px] text-faint">
                {scenes.length > 0 ? `${scenes.length} cảnh · ${scenes.filter((s) => s.selected).length} đang chọn` : 'Chưa có cảnh nào.'}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" leftIcon={Check} onClick={selectAll} disabled={scenes.length === 0}>Chọn hết</Button>
              <Button variant="ghost" size="sm" onClick={clearSelection} disabled={selectedIds.size === 0}>Bỏ chọn</Button>
              <Button variant="secondary" size="sm" leftIcon={Sparkles} onClick={() => void smartSort()} disabled={scenes.length < 2 || project.orderLocked}>
                Sắp xếp thông minh
              </Button>
              <Button variant={project.orderLocked ? 'soft' : 'secondary'} size="sm" leftIcon={project.orderLocked ? Lock : LockOpen} onClick={() => void toggleLockOrder()}>
                {project.orderLocked ? 'Đang khoá thứ tự' : 'Khoá thứ tự'}
              </Button>
              <Button variant="outlineDanger" size="sm" leftIcon={Trash2} disabled={selectedIds.size === 0} onClick={() => setConfirmDelete(true)}>
                Xoá cảnh
              </Button>
            </div>
          </div>

          {project.orderLocked && (
            <div className="mt-3 rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-[11px] text-warning">
              Thứ tự đang khoá. Mở khoá nếu bạn muốn đổi vị trí cảnh.
            </div>
          )}

          {scenes.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                icon={Scissors}
                title="Chưa có cảnh nào"
                body="Dán link TikTok hoặc kéo video vào rồi bấm “Lấy video và tách cảnh”."
                compact
              />
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-4">
              {scenes.map((scene, index) => {
                const selected = selectedIds.has(scene.id)
                return (
                  <div
                    key={scene.id}
                    className={cn(
                      'group overflow-hidden rounded-xl border bg-white/[0.02] transition-colors',
                      selected ? 'border-accent/60 ring-1 ring-accent/40' : 'border-border hover:border-border-strong'
                    )}
                  >
                    <button type="button" className="relative block w-full" onClick={() => toggleSelect(scene.id)}>
                      {scene.thumbUrl ? (
                        <img src={scene.thumbUrl} alt={`Cảnh ${scene.idx}`} className="aspect-[9/16] w-full bg-black/40 object-cover" loading="lazy" />
                      ) : (
                        <div className="flex aspect-[9/16] w-full items-center justify-center bg-black/30 text-faint">
                          <Image className="h-5 w-5" />
                        </div>
                      )}
                      <div className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Cảnh {scene.idx}
                      </div>
                      {scene.dupCount > 1 && (
                        <div className="absolute left-2 bottom-2 rounded-md bg-warning/90 px-1.5 py-0.5 text-[9px] font-semibold text-black">
                          Gần giống
                        </div>
                      )}
                      <div className="absolute right-2 top-2">
                        <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border text-[10px]', selected ? 'border-accent bg-accent text-white' : 'border-white/30 bg-black/30 text-transparent')}>
                          <Check className="h-3 w-3" />
                        </span>
                      </div>
                    </button>
                    <div className="space-y-2 px-2.5 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-faint">
                        <span>{formatDuration(scene.tStart ?? 0)}</span>
                        <span>{formatDuration(scene.tEnd ?? 0)}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="iconSm" aria-label="Lên" disabled={project.orderLocked || index === 0} onClick={() => void moveScene(scene.id, -1)}>
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="iconSm" aria-label="Xuống" disabled={project.orderLocked || index === scenes.length - 1} onClick={() => void moveScene(scene.id, 1)}>
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                        <span className="ml-auto text-[10px] text-faint">{Math.max(0, (scene.tEnd ?? 0) - (scene.tStart ?? 0)).toFixed(1)}s</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="card px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[12px] font-semibold text-text">Thông tin dự án</div>
              <div className="mt-0.5 text-[11px] text-faint">Đã lưu tự động khi bạn lấy video.</div>
            </div>
            <Chip tone="neutral">cập nhật {formatRelative(project.updatedAt)}</Chip>
          </div>
          <div className="mt-3 grid gap-2 text-[11.5px] sm:grid-cols-2">
            <InfoRow label="Tên dự án" value={project.name} />
            <InfoRow label="Sản phẩm" value={project.productName || 'chưa điền'} />
            <InfoRow label="Số cảnh" value={`${project.sceneCount} cảnh`} />
            <InfoRow label="Tạo lúc" value={formatDateTime(project.createdAt)} />
            <InfoRow label="Excel" value={project.excelFile || 'chưa ghi'} />
            <InfoRow label="Thư mục" value={project.slug} mono />
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Xoá ${selectedScenes.length} cảnh đã chọn?`}
        body="Cảnh bị xoá sẽ mất khỏi dự án này. Bạn có thể chạy lại tách cảnh nếu cần."
        confirmLabel="Xoá cảnh"
        tone="danger"
        onOpenChange={setConfirmDelete}
        onConfirm={() => void removeSelected()}
      />
    </div>
  )
}

function PlaceholderStep({ current, scenes, project }: { current: number; scenes: Scene[]; project: Project }): JSX.Element {
  const completed = project.stepStatus.filter((status) => status === 2).length
  const progress = Math.round((completed / 7) * 100)
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <div>
            <div className="text-[12.5px] font-semibold text-text">Khu vực làm việc của bước {current}</div>
            <div className="mt-0.5 text-[11px] text-faint">{scenes.length > 0 ? `${scenes.length} cảnh đã có trong dự án` : 'Chưa có cảnh nào trong dự án'}</div>
          </div>
          <Badge tone="warning">Chưa mở ở giai đoạn này</Badge>
        </div>
        <div className="px-4 py-2">
          <EmptyState
            icon={Wand2}
            title={`Bước ${current} sẽ có ở giai đoạn tiếp theo`}
            body="Khung giao diện đã sẵn sàng. Phần tự động cho bước này sẽ được bật ở các giai đoạn sau."
            compact
          />
        </div>
        <div className="border-t border-border/70 bg-white/[0.012] px-4 py-3">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-faint">
            <span>Tiến độ toàn dự án</span>
            <span>{completed}/7 bước hoàn thành</span>
          </div>
          <ProgressBar value={progress} className="h-1.5" />
        </div>
      </div>
      <aside className="card px-4 py-4">
        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Quy trình 7 bước</div>
        <div className="mt-3 space-y-1.5">
          {STEPS.map((item, index) => {
            const status = project.stepStatus[index] ?? 0
            return (
              <div key={item.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                <span className={status === 2 ? 'h-1.5 w-1.5 rounded-full bg-success' : item.id === current ? 'h-1.5 w-1.5 rounded-full bg-accent' : 'h-1.5 w-1.5 rounded-full bg-white/20'} />
                <span className={item.id === current ? 'text-[11.5px] font-medium text-text' : 'text-[11.5px] text-muted'}>{item.name}</span>
                {status === 2 && <span className="ml-auto text-[9.5px] text-success">xong</span>}
              </div>
            )
          })}
        </div>
      </aside>
    </div>
  )
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-faint">{label}</dt>
      <dd className={`min-w-0 truncate text-right text-text ${mono ? 'font-mono text-[10.5px]' : ''}`}>{value}</dd>
    </div>
  )
}
