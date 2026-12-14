import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Clapperboard,
  ClipboardPaste,
  Clock3,
  FileSpreadsheet,
  Film,
  FolderOpen,
  GripVertical,
  Image,
  ZoomIn,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  RefreshCw,
  Save,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X
} from 'lucide-react'
import { Page } from '@/components/layout/Page'
import { StepBar } from '@/components/layout/StepBar'
import { Step2Panel } from '@/components/project/Step2Panel'
import { Step3Panel } from '@/components/project/Step3Panel'
import { VideoPromptPanel } from '@/components/project/VideoPromptPanel'
import { LogoPanel } from '@/components/project/LogoPanel'
import { Badge } from '@/components/ui/Badge'
import { Button, Chip, EmptyState, FieldLabel, Input, NumberInput, ProgressBar, Skeleton, Textarea } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { ImageLightbox } from '@/components/ui/ImageViewer'
import { qk, useProject, useSaveSettings, useSettings } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { formatDuration, formatRelative } from '@/lib/format'
import { toast, useUi } from '@/stores/ui'
import { getSteps } from '@shared/constants'
import { splitCaption } from '@shared/scene-utils'
import type { Project, ProjectOpenResult, Scene } from '@shared/types'
import { cn } from '@/lib/cn'

interface StepCopy {
  title: string
  body: string
}

const STEP_COPY: Record<string, StepCopy> = {
  scenes: {
    title: 'Lấy cảnh từ video nguồn',
    body: 'Dán link TikTok hoặc kéo video từ máy vào đây. FoodClip tự tải video lên khung nguồn; bấm “Lấy cảnh” mới tách cảnh.'
  },
  promptImage: {
    title: 'Viết prompt ảnh cho từng cảnh',
    body: 'Gemini nhận toàn bộ ảnh cảnh đúng thứ tự, chạy câu lệnh @nano-banana-doi-boi-canh-san-pham và viết prompt ảnh riêng cho từng cảnh.'
  },
  generateImage: {
    title: 'Tạo ảnh bằng Google Flow',
    body: 'Mỗi cảnh chạy trong một tab Flow riêng: tải ảnh sản phẩm, chọn 9:16, tạo 4 ảnh và tải về máy để bạn chọn ảnh ưng ý.'
  },
  removeLogo: {
    title: 'Xoá logo bằng Adobe Firefly',
    body: 'FoodClip tự mở Firefly và quét đúng vùng logo bạn chỉnh trong Bước 3 cho từng ảnh, rồi tải kết quả về theo thứ tự cảnh.'
  },
  promptVideo: {
    title: 'Viết prompt video',
    body: 'Gemini nhận ảnh đã chọn, chạy câu lệnh @prompt-video-review-thực và viết chuyển động máy quay cho từng cảnh.'
  },
  generateVideo: { title: 'Tạo video bằng Firefly và Muse', body: 'Hai dịch vụ chạy song song theo làn riêng.' },
  edit: { title: 'Dựng video và lồng giọng đọc', body: 'Ghép các cảnh đã chọn, thêm nhạc và giọng đọc.' },
  export: { title: 'Xuất video để đăng', body: 'Chọn độ phân giải, kiểm tra dung lượng và xuất ra thư mục riêng.' }
}

export function ProjectPage({ projectId, step }: { projectId: string; step: number }): JSX.Element {
  const projectQuery = useProject(projectId)
  const settingsQuery = useSettings()
  const navigate = useUi((state) => state.navigate)
  const removeLogo = settingsQuery.data?.removeLogo ?? false
  const steps = getSteps(removeLogo)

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
  const current = Math.min(steps.length, Math.max(1, step))
  const meta = steps[current - 1]!
  const copy = STEP_COPY[meta.key] ?? STEP_COPY.scenes!
  // Nút "Mở thư mục" mở đúng thư mục riêng của bước hiện tại, không mở thư mục dự án chung.
  const stepSubfolder: Record<string, string> = {
    scenes: '01_nguon',
    promptImage: '_anhtamkethop',
    generateImage: '_anhtam2K',
    removeLogo: '_anhtamxoalogo'
  }
  const stepFolderName = stepSubfolder[meta.key]
  const stepFolderPath = stepFolderName ? `${project.projectDir}/${stepFolderName}` : project.projectDir

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepBar
        current={current}
        statuses={project.stepStatus}
        steps={steps}
        projectName={project.name}
        onSelect={(next) => navigate({ name: 'project', projectId, step: next })}
        onBack={() => navigate({ name: 'home' })}
      />

      <Page className="min-h-0 flex-1">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2">
              <Chip
                tone="accent"
                icon={
                  meta.key === 'scenes'
                    ? Scissors
                    : meta.key === 'promptImage'
                      ? Sparkles
                      : meta.key === 'generateImage'
                        ? Image
                        : meta.key === 'removeLogo'
                          ? Wand2
                          : meta.key === 'promptVideo'
                            ? Film
                            : meta.key === 'generateVideo'
                              ? Wand2
                              : meta.key === 'edit'
                                ? Clock3
                                : Upload
                }
              >
                Bước {current}
              </Chip>
              {project.exportedAt && <Chip tone="success">Đã xuất video</Chip>}
              {project.orderLocked && <Chip tone="warning" icon={Lock}>Đã khoá thứ tự cảnh</Chip>}
            </div>
            <h1 className="text-[21px] font-medium leading-tight tracking-[-0.02em] text-text">{copy.title}</h1>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-muted">{copy.body}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={FolderOpen}
              title={stepFolderPath}
              onClick={() => {
                void api.app.openPath(stepFolderPath).then((result) => {
                  if (!result.ok) toast({ kind: 'error', message: result.error.messageVi })
                })
              }}
            >
              Mở thư mục
            </Button>
          </div>
        </div>

        {meta.key === 'scenes' ? (
          <Step1Panel
            key={project.id}
            project={project}
            scenes={scenes}
            onChanged={() => void projectQuery.refetch()}
            onNext={() => navigate({ name: 'project', projectId, step: 2 })}
          />
        ) : meta.key === 'promptImage' ? (
          <Step2Panel
            project={project}
            scenes={scenes}
            onChanged={() => void projectQuery.refetch()}
            onNext={() => navigate({ name: 'project', projectId, step: 3 })}
          />
        ) : meta.key === 'generateImage' ? (
          <Step3Panel
            project={project}
            scenes={scenes}
            onChanged={() => void projectQuery.refetch()}
            onNext={() => navigate({ name: 'project', projectId, step: 4 })}
          />
        ) : meta.key === 'removeLogo' ? (
          <LogoPanel
            project={project}
            scenes={scenes}
            onChanged={() => void projectQuery.refetch()}
            onNext={() => navigate({ name: 'project', projectId, step: 5 })}
          />
        ) : meta.key === 'promptVideo' ? (
          <VideoPromptPanel
            project={project}
            scenes={scenes}
            onChanged={() => void projectQuery.refetch()}
            onNext={() => navigate({ name: 'project', projectId, step: current + 1 })}
          />
        ) : (
          <PlaceholderStep current={current} scenes={scenes} project={project} steps={steps} />
        )}
      </Page>
    </div>
  )
}

function Step1Panel({
  project,
  scenes,
  onChanged,
  onNext
}: {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}): JSX.Element {
  const queryClient = useQueryClient()
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const [sourceUrl, setSourceUrl] = useState(project.sourceUrl ?? '')
  const [localPath, setLocalPath] = useState<string | null>(null)
  const [caption, setCaption] = useState(project.caption ?? '')
  const [hashtags, setHashtags] = useState(project.hashtags ?? '')
  const [productName, setProductName] = useState(project.productName ?? '')
  const [productInfo, setProductInfo] = useState(project.productInfo ?? '')
  const [busy, setBusy] = useState(false)
  const [busyText, setBusyText] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [preparingText, setPreparingText] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [draggedSceneId, setDraggedSceneId] = useState<string | null>(null)
  const [dragOverSceneId, setDragOverSceneId] = useState<string | null>(null)
  const [zoomScene, setZoomScene] = useState<Scene | null>(null)
  const [savedAt, setSavedAt] = useState(project.updatedAt)
  const [saving, setSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const skipAutosave = useRef(true)

  const selectedScenes = useMemo(() => scenes.filter((scene) => selectedIds.has(scene.id)), [scenes, selectedIds])
  const hasSource = Boolean(project.sourcePath) || Boolean(localPath) || sourceUrl.trim().length > 0
  const canImport = !busy && !preparing && hasSource

  // Tự lưu mọi thông tin nhập ở Bước 1. Thoát ra vào lại vẫn còn nguyên.
  useEffect(() => {
    if (skipAutosave.current) {
      skipAutosave.current = false
      return
    }
    const split = splitCaption(caption)
    const payload = {
      sourceUrl: sourceUrl.trim() || null,
      caption: split.caption || caption.trim() || null,
      hashtags: hashtags.trim() || (split.tags.length > 0 ? split.tags.map((tag) => `#${tag}`).join(' ') : null),
      productName: productName.trim() || null,
      productInfo: productInfo.trim() || null
    }
    const unchanged =
      (project.sourceUrl ?? '') === (payload.sourceUrl ?? '') &&
      (project.caption ?? '') === (payload.caption ?? '') &&
      (project.hashtags ?? '') === (payload.hashtags ?? '') &&
      (project.productName ?? '') === (payload.productName ?? '') &&
      (project.productInfo ?? '') === (payload.productInfo ?? '')
    if (unchanged) return

    const timer = window.setTimeout(() => {
      void (async () => {
        setSaving(true)
        try {
          const result = await api.projects.update(project.id, payload)
          if (!result.ok) {
            toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
            return
          }
          setSavedAt(result.data.updatedAt)
          queryClient.setQueryData<ProjectOpenResult>(qk.project(project.id), (old) =>
            old ? { ...old, project: result.data } : old
          )
          const excel = await api.excel.updateStatus(project.id)
          if (!excel.ok && excel.error.code === 'EXCEL_LOCKED') {
            toast({
              kind: 'warning',
              message: 'Excel đang mở nên chưa cập nhật được',
              detail: 'Đóng file Excel rồi sửa lại một ô bất kỳ, FoodClip sẽ ghi lại.'
            })
          }
        } catch (error) {
          toast({ kind: 'error', message: errorText(error) })
        } finally {
          setSaving(false)
        }
      })()
    }, 800)
    return () => window.clearTimeout(timer)
  }, [sourceUrl, caption, hashtags, productName, productInfo, project, queryClient])

  const extractUrl = (text: string): string => {
    const match = text.match(/https?:\/\/[^\s]+/i)
    return match ? match[0] : text.trim()
  }

  /** Tải link hoặc copy video từ máy vào dự án rồi hiện ngay trong khung nguồn. */
  const prepareSource = async (options: { url?: string | null; file?: string | null; force?: boolean }): Promise<void> => {
    if (preparing) return
    setPreparing(true)
    setPreparingText(options.file ? 'Đang đưa video vào dự án...' : 'Đang tải video...')
    const unsubscribe = api.tools.onProgress((progress) => {
      if (progress.stage === 'dang_tai' || progress.stage === 'kiem_tra') setPreparingText(progress.message)
    })
    try {
      const result = await api.scenes.prepareSource({
        projectId: project.id,
        sourceUrl: options.url ?? null,
        localPath: options.file ?? null,
        force: Boolean(options.force)
      })
      if (!result.ok) {
        toast({ kind: 'error', message: `Bước 1: ${result.error.messageVi}`, detail: result.error.fixHint })
        return
      }
      setLocalPath(null)
      setSourceUrl(result.data.project.sourceUrl ?? '')
      toast({
        kind: 'success',
        message: 'Đã có video trong khung nguồn',
        detail: ' Xem lại video rồi bấm “Lấy cảnh” khi đã ưng ý.'
      })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 1: ${errorText(error)}` })
    } finally {
      unsubscribe()
      setPreparing(false)
      setPreparingText('')
    }
  }

  const acceptFile = (file: File | null | undefined): void => {
    if (!file) return
    if (file.type && !file.type.startsWith('video/')) {
      toast({
        kind: 'warning',
        message: 'File này không phải video',
        detail: 'Hãy chọn file .mp4, .mov hoặc .webm.'
      })
      return
    }
    try {
      const filePath = api.files.pathForFile(file)
      if (!filePath) throw new Error('empty')
      setLocalPath(filePath)
      setSourceUrl('')
      void prepareSource({ file: filePath, force: true })
    } catch {
      toast({
        kind: 'error',
        message: 'Không đọc được đường dẫn file',
        detail: 'Hãy bấm “Chọn video” rồi chọn lại file từ máy.'
      })
    }
  }

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    setDragOver(false)
    acceptFile(event.dataTransfer.files?.[0])
  }

  const onPaste = (event: ClipboardEvent<HTMLDivElement>): void => {
    if (event.defaultPrevented) return
    const target = event.target as HTMLElement | null
    const tag = target?.tagName?.toLowerCase()
    // Nếu đang dán vào ô nhập liệu, để ô đó tự xử lý.
    if (tag === 'input' || tag === 'textarea') return

    const file = event.clipboardData.files?.[0]
    if (file) {
      event.preventDefault()
      acceptFile(file)
      return
    }
    const text = event.clipboardData.getData('text')
    const url = extractUrl(text)
    if (url && /^https?:\/\//i.test(url)) {
      event.preventDefault()
      setSourceUrl(url)
      setLocalPath(null)
      void prepareSource({ url, force: true })
    }
  }

  const applyCaptionSplit = (): void => {
    const split = splitCaption(caption)
    setCaption(split.caption)
    if (split.tags.length > 0) setHashtags(split.tags.map((tag) => `#${tag}`).join(' '))
  }

  const runImport = async (): Promise<void> => {
    if (!canImport) return
    setBusy(true)
    setBusyText('Đang tách cảnh từ video nguồn...')
    try {
      const split = splitCaption(caption)
      const result = await api.scenes.importSource({
        projectId: project.id,
        sourceUrl: sourceUrl.trim() ? extractUrl(sourceUrl) : null,
        localPath: null,
        caption: split.caption || caption.trim() || null,
        hashtags: split.tags.length > 0 ? split.tags.map((tag) => `#${tag}`).join(' ') : hashtags.trim() || null,
        productName: productName.trim() || null,
        productInfo: productInfo.trim() || null
      })
      if (!result.ok) {
        toast({ kind: 'error', message: `Bước 1: ${result.error.messageVi}`, detail: result.error.fixHint })
        return
      }
      if (result.data.warning) {
        toast({ kind: 'warning', message: result.data.warning })
      }
      if (result.data.excelWarning) {
        toast({ kind: 'warning', message: result.data.excelWarning })
      }
      setSourceUrl(result.data.project.sourceUrl ?? '')
      setCaption(result.data.project.caption ?? '')
      setHashtags(result.data.project.hashtags ?? '')
      setProductName(result.data.project.productName ?? '')
      setProductInfo(result.data.project.productInfo ?? '')
      toast({
        kind: 'success',
        message: `Đã tách ${result.data.scenes.length} cảnh`,
        detail: result.data.excelFile ? 'Đã ghi vào Excel của ngày hôm nay.' : 'Video đã được lưu vào dự án.'
      })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 1: ${errorText(error)}` })
    } finally {
      setBusy(false)
      setBusyText('')
    }
  }

  const toggleSelect = (id: string): void => {
    // Đã khoá thứ tự vẫn chọn được ảnh để xoá (khoá chỉ chặn đổi thứ tự).
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectAll = (): void => setSelectedIds(new Set(scenes.map((scene) => scene.id)))
  const clearSelection = (): void => setSelectedIds(new Set())

  /** Kéo-thả để sắp xếp: thả ảnh vào vị trí nào thì ảnh mang số thứ tự của vị trí đó. */
  const reorderByDrag = async (draggedId: string, targetId: string): Promise<void> => {
    if (project.orderLocked || draggedId === targetId) return
    const from = scenes.findIndex((scene) => scene.id === draggedId)
    const to = scenes.findIndex((scene) => scene.id === targetId)
    if (from < 0 || to < 0) return
    const ordered = [...scenes]
    const [item] = ordered.splice(from, 1)
    ordered.splice(to, 0, item!)
    const result = await api.scenes.reorder(project.id, ordered.map((scene) => scene.id))
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    onChanged()
  }

  const smartSort = async (): Promise<void> => {
    if (project.orderLocked) {
      toast({ kind: 'warning', message: 'Thứ tự đang bị khoá. Hãy mở khoá để sắp xếp thông minh.' })
      return
    }
    const result = await api.scenes.smartSort(project.id)
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    toast({ kind: 'success', message: result.data.note || 'Đã sắp xếp cảnh thông minh.' })
    onChanged()
  }

  const removeSelected = async (): Promise<void> => {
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

  const toggleLockOrder = async (): Promise<void> => {
    const result = await api.projects.setOrderLocked(project.id, !project.orderLocked)
    if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
      return
    }
    toast({
      kind: 'success',
      message: result.data.orderLocked ? 'Đã khoá thứ tự cảnh.' : 'Đã mở khoá thứ tự cảnh.',
      detail: result.data.orderLocked ? 'Các cảnh đã được đánh số 1..n từ trái sang phải.' : undefined
    })
    onChanged()
  }

  const openExcelToday = async (): Promise<void> => {
    const dayDir = project.projectDir.replace(/[\\/][^\\/]+$/, '')
    const result = await api.app.openPath(dayDir)
    if (!result.ok) toast({ kind: 'error', message: result.error.messageVi })
  }

  const goNext = (): void => {
    if (scenes.length === 0) {
      toast({ kind: 'warning', message: 'Chưa có cảnh nào', detail: 'Hãy lấy video và tách cảnh trước.' })
      return
    }
    if (!project.orderLocked) {
      toast({
        kind: 'warning',
        message: 'Hãy khoá thứ tự cảnh trước khi sang Bước 2',
        detail: 'Bấm “Khoá thứ tự” để cố định đúng thứ tự 1..n từ trái sang phải.'
      })
      return
    }
    onNext()
  }

  const sourcePreview = project.sourceUrlMedia

  return (
    <div className="space-y-4">
      <div className="grid items-stretch gap-4 xl:grid-cols-[460px_minmax(0,1fr)]">
        <div
          onPaste={onPaste}
          onDragOver={(event) => {
            event.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn(
            'card flex h-full min-h-[520px] flex-col overflow-hidden transition-colors',
            dragOver && 'border-accent/60 ring-1 ring-accent/30'
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
            <div>
              <div className="text-[13px] font-medium text-text">Nguồn video</div>
              <div className="mt-0.5 text-[11px] text-faint">Dán link, kéo thả hoặc dán video từ bộ nhớ tạm.</div>
            </div>
            {busy || preparing ? (
              <Chip tone="info" icon={Loader2}>
                {busyText || preparingText || 'Đang xử lý...'}
              </Chip>
            ) : (
              <Chip tone="neutral" icon={Link2}>
                Bước 1
              </Chip>
            )}
          </div>

          <div className="border-b border-border/70">
            <div className="flex items-stretch">
              <span className="flex w-10 shrink-0 items-center justify-center border-r border-border/70 bg-text/[0.02] text-faint">
                <Link2 className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <Input
                  value={sourceUrl}
                  disabled={busy}
                  placeholder="Dán link video TikTok vào đây..."
                  className="h-11 rounded-none border-0 bg-transparent shadow-none focus:border-0 focus:ring-0"
                  onChange={(event) => {
                    setSourceUrl(event.target.value)
                    if (event.target.value.trim()) setLocalPath(null)
                  }}
                  onPaste={(event) => {
                    const text = event.clipboardData.getData('text')
                    const url = extractUrl(text)
                    if (url) {
                      event.preventDefault()
                      setSourceUrl(url)
                      setLocalPath(null)
                      void prepareSource({ url, force: true })
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && sourceUrl.trim()) {
                      event.preventDefault()
                      void prepareSource({ url: extractUrl(sourceUrl), force: true })
                    }
                  }}
                />
              </div>
            </div>
            <p className="px-3 py-2 text-[10.5px] leading-relaxed text-faint">
              Dán link là FoodClip tự tải video ngay, hoặc bấm Enter. Nếu dán cả đoạn chia sẻ của TikTok, FoodClip tự
              lấy đúng đường link.
            </p>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            <div
              className={cn(
                'rounded-xl border border-dashed px-4 py-4 text-center transition-colors',
                dragOver ? 'border-accent bg-accent/10' : 'border-border bg-text/[0.02]'
              )}
            >
              <ClipboardPaste className="mx-auto mb-2 h-5 w-5 text-faint" />
              <div className="text-[12px] font-medium text-text">Kéo thả hoặc dán video từ máy</div>
              <div className="mt-1 text-[10.5px] leading-relaxed text-faint">
                Ctrl+V để dán video đã sao chép · hỗ trợ .mp4, .mov, .webm
              </div>
              <div className="mt-3 flex items-center justify-center gap-2">
                <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()} disabled={busy}>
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
                  acceptFile(event.target.files?.[0])
                  event.currentTarget.value = ''
                }}
              />
            </div>

            <div>
              <FieldLabel hint="tự tách hashtag">Caption</FieldLabel>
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
                <span className="text-[10.5px] text-faint">Giữ emoji và xuống dòng.</span>
              </div>
            </div>

            <div>
              <FieldLabel>Hashtag</FieldLabel>
              <Input
                value={hashtags}
                onChange={(event) => setHashtags(event.target.value)}
                placeholder="#doanvat #snack"
                disabled={busy}
              />
            </div>

            <div>
              <FieldLabel>Tên sản phẩm</FieldLabel>
              <Input
                value={productName}
                onChange={(event) => setProductName(event.target.value)}
                placeholder="Ví dụ: Bánh tráng trộn vị bò"
                disabled={busy}
              />
            </div>

            <div>
              <FieldLabel>Thông tin sản phẩm</FieldLabel>
              <Textarea
                value={productInfo}
                onChange={(event) => setProductInfo(event.target.value)}
                placeholder="Mô tả ngắn về sản phẩm..."
                rows={3}
                disabled={busy}
              />
            </div>

            <div className="border-t border-border/60 pt-3">
              <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-faint">Thông số tách cảnh</div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <div>
                  <FieldLabel hint="0,05 – 0,9">Độ nhạy</FieldLabel>
                  <NumberInput
                    value={settings.data?.sceneThreshold ?? 0.25}
                    min={0.05}
                    max={0.9}
                    step={0.05}
                    disabled={!settings.data || busy}
                    onChange={(value) => saveSettings.mutate({ sceneThreshold: value })}
                    aria-label="Độ nhạy tách cảnh"
                  />
                </div>
                <div>
                  <FieldLabel hint="giây">Cảnh ngắn nhất</FieldLabel>
                  <NumberInput
                    value={settings.data?.sceneMinDuration ?? 0.6}
                    min={0.2}
                    max={5}
                    step={0.1}
                    disabled={!settings.data || busy}
                    onChange={(value) => saveSettings.mutate({ sceneMinDuration: value })}
                    aria-label="Độ dài cảnh ngắn nhất"
                  />
                </div>
                <div>
                  <FieldLabel hint="0,5 – 1">Bỏ cảnh giống</FieldLabel>
                  <NumberInput
                    value={settings.data?.duplicateThreshold ?? 0.9}
                    min={0.5}
                    max={1}
                    step={0.01}
                    disabled={!settings.data || busy}
                    onChange={(value) => saveSettings.mutate({ duplicateThreshold: value })}
                    aria-label="Ngưỡng bỏ cảnh gần giống"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border/70 bg-text/[0.012] px-4 py-3">
            <Button
              variant="primary"
              leftIcon={busy ? Loader2 : Scissors}
              loading={busy}
              disabled={!canImport}
              onClick={() => void runImport()}
              title="Chỉ tách cảnh từ video đã có trong khung nguồn. Video không bị tải lại."
            >
              {busy ? 'Đang lấy cảnh...' : 'Lấy cảnh'}
            </Button>
            <Button
              variant="secondary"
              leftIcon={preparing ? Loader2 : RefreshCw}
              loading={preparing}
              disabled={busy || (!sourceUrl.trim() && !localPath && !project.sourcePath)}
              onClick={() =>
                void prepareSource({
                  url: sourceUrl.trim() ? extractUrl(sourceUrl) : null,
                  file: localPath,
                  force: true
                })
              }
              title="Tải lại video từ link hoặc file đã chọn. Dùng khi video nguồn bị lỗi hoặc bạn muốn đổi video."
            >
              {project.sourcePath ? 'Tải lại video' : 'Tải video'}
            </Button>
            <Button variant="secondary" leftIcon={FileSpreadsheet} onClick={() => void openExcelToday()}>
              Mở Excel hôm nay
            </Button>
            <span className="ml-auto flex items-center gap-1 text-[10.5px] text-faint">
              <Save className="h-3 w-3" />
              {saving ? 'Đang lưu...' : `Đã lưu ${formatRelative(savedAt)}`}
            </span>
          </div>
        </div>

        <div className="card flex h-full min-h-[520px] flex-col overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
            <div>
              <div className="text-[13px] font-medium text-text">Video nguồn</div>
              <div className="mt-0.5 text-[11px] text-faint">Xem lại video đã lưu trong dự án.</div>
            </div>
            {sourcePreview && (
              <Chip tone="success" icon={Film}>
                Đã có video
              </Chip>
            )}
          </div>
          <div className="flex flex-1 items-center justify-center overflow-hidden bg-black/30 p-3">
            {sourcePreview ? (
              <video
                src={sourcePreview}
                controls
                className="max-h-[620px] w-full rounded-lg bg-black object-contain"
              />
            ) : (
              <div className="flex h-full min-h-[420px] w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border/70 text-faint">
                <Film className="h-6 w-6" />
                <div className="text-[12px]">Chưa có video nguồn</div>
                <div className="text-[10.5px]">Dán link hoặc chọn video ở khung bên trái.</div>
              </div>
            )}
          </div>
          <div className="border-t border-border/70 px-4 py-2.5">
            {project.sourceUrl ? (
              <div className="truncate text-[10.5px] text-faint" title={project.sourceUrl}>
                {project.sourceUrl}
              </div>
            ) : (
              <div className="text-[10.5px] text-faint">
                Mẹo: video dọc 9:16 cho ảnh đẹp hơn. Video ngang vẫn dùng được nhưng sẽ có viền.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card px-4 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[13px] font-medium text-text">Cảnh đã tách</div>
            <div className="mt-0.5 text-[11px] text-faint">
              {scenes.length > 0
                ? `${scenes.length} cảnh · đánh số 1..n từ trái sang phải`
                : 'Chưa có cảnh nào.'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const allSelected = scenes.length > 0 && selectedIds.size === scenes.length
              const locked = project.orderLocked
              return (
                <>
                  <Button variant="secondary" size="sm" leftIcon={Check} onClick={selectAll} disabled={scenes.length === 0 || locked}>
                    Chọn hết
                  </Button>
                  <Button variant="ghost" size="sm" onClick={clearSelection} disabled={selectedIds.size === 0}>
                    Bỏ chọn
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={Sparkles}
                    onClick={() => void smartSort()}
                    disabled={scenes.length < 2 || busy || locked}
                    title="Tự sắp xếp (đảo vị trí) các ảnh để mạch nối liền mạch, video mượt hơn."
                  >
                    Sắp xếp thông minh
                  </Button>
                  <Button
                    variant={locked ? 'soft' : 'primary'}
                    size="sm"
                    leftIcon={locked ? Lock : LockOpen}
                    onClick={() => void toggleLockOrder()}
                    disabled={!locked && !allSelected}
                    disabledHint="Bấm Chọn hết để chọn đủ ảnh rồi mới khoá thứ tự."
                    title={locked ? 'Mở khoá để chỉnh lại thứ tự/chọn ảnh' : 'Khoá thứ tự (bắt buộc) trước khi sang Bước 2'}
                  >
                    {locked ? 'Đã khoá thứ tự' : 'Khoá thứ tự (bắt buộc)'}
                  </Button>
                  {selectedIds.size > 0 && (
                    <Button
                      variant="outlineDanger"
                      size="sm"
                      leftIcon={Trash2}
                      onClick={() => setConfirmDelete(true)}
                    >
                      Xoá ảnh
                    </Button>
                  )}
                  <Button variant="primary" size="sm" leftIcon={Check} onClick={goNext}>
                    Sang Bước 2
                  </Button>
                </>
              )
            })()}
          </div>
        </div>

        {!project.orderLocked && scenes.length > 0 && (
          <div className="mt-3 rounded-lg border border-warning/20 bg-warning/5 px-3 py-2 text-[11px] leading-relaxed text-warning">
            Bắt buộc khoá thứ tự trước khi sang Bước 2. Sau khi khoá, các cảnh được cố định đúng 1..n từ trái sang
            phải.
          </div>
        )}

        {scenes.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={Scissors}
              title="Chưa có cảnh nào"
              body="Dán link TikTok hoặc kéo video vào rồi bấm “Lấy cảnh”."
              compact
            />
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {scenes.map((scene, index) => {
              const selected = selectedIds.has(scene.id)
              return (
                <div
                  key={scene.id}
                  draggable={!project.orderLocked}
                  onDragStart={(event: DragEvent) => {
                    setDraggedSceneId(scene.id)
                    event.dataTransfer.effectAllowed = 'move'
                    event.dataTransfer.setData('text/plain', scene.id)
                  }}
                  onDragOver={(event: DragEvent) => {
                    if (project.orderLocked || !draggedSceneId) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    if (dragOverSceneId !== scene.id) setDragOverSceneId(scene.id)
                  }}
                  onDrop={(event: DragEvent) => {
                    event.preventDefault()
                    const draggedId = event.dataTransfer.getData('text/plain') || draggedSceneId
                    setDraggedSceneId(null)
                    setDragOverSceneId(null)
                    if (draggedId) void reorderByDrag(draggedId, scene.id)
                  }}
                  onDragEnd={() => {
                    setDraggedSceneId(null)
                    setDragOverSceneId(null)
                  }}
                  className={cn(
                    'scene-card group overflow-hidden rounded-xl border bg-text/[0.02] transition-colors',
                    selected ? 'border-accent/60 ring-1 ring-accent/40' : 'border-border hover:border-border-strong',
                    !project.orderLocked && 'cursor-grab active:cursor-grabbing',
                    draggedSceneId === scene.id && 'opacity-50',
                    dragOverSceneId === scene.id && draggedSceneId !== scene.id && 'border-accent ring-2 ring-accent/50'
                  )}
                  title={project.orderLocked ? undefined : 'Kéo để sắp xếp thứ tự'}
                >
                  <button
                    type="button"
                    className="relative block w-full"
                    title="Bấm để chọn ảnh (để xoá)"
                    onClick={() => toggleSelect(scene.id)}
                  >
                    {scene.thumbUrl ? (
                      <img
                        src={scene.thumbUrl}
                        alt={`Ảnh ${index + 1}`}
                        className="aspect-[9/16] w-full bg-black/40 object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="flex aspect-[9/16] w-full items-center justify-center bg-black/30 text-faint">
                        <Image className="h-5 w-5" />
                      </div>
                    )}
                    <div className="absolute left-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      Ảnh {index + 1}
                    </div>
                    {scene.dupCount > 1 && (
                      <div className="absolute bottom-2 left-2 rounded-md bg-warning/90 px-1.5 py-0.5 text-[9px] font-medium text-black">
                        Gần giống
                      </div>
                    )}
                    <div className="absolute right-2 top-2">
                      <span
                        className={cn(
                          'flex h-5 w-5 items-center justify-center rounded-full border text-[10px]',
                          selected
                            ? 'border-accent bg-accent text-white'
                            : 'border-white/30 bg-black/30 text-transparent'
                        )}
                      >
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
                      {!project.orderLocked && (
                        <span className="flex items-center gap-1 text-[10px] text-faint" title="Kéo ảnh này để đổi thứ tự">
                          <GripVertical className="h-3.5 w-3.5" />
                          Kéo để sắp xếp
                        </span>
                      )}
                      <span className="ml-auto text-[10px] text-faint">
                        {Math.max(0, (scene.tEnd ?? 0) - (scene.tStart ?? 0)).toFixed(1)}s
                      </span>
                      {scene.thumbUrl && (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label="Xem ảnh lớn"
                          title="Xem ảnh lớn (Ctrl + lăn chuột để phóng to)"
                          onClick={() => setZoomScene(scene)}
                        >
                          <ZoomIn className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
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
      <ImageLightbox
        src={zoomScene?.thumbUrl ?? null}
        alt={zoomScene ? `Ảnh ${zoomScene.idx}` : ''}
        open={Boolean(zoomScene)}
        onClose={() => setZoomScene(null)}
      />
    </div>
  )
}

function PlaceholderStep({
  current,
  scenes,
  project,
  steps
}: {
  current: number
  scenes: Scene[]
  project: Project
  steps: ReturnType<typeof getSteps>
}): JSX.Element {
  const completed = project.stepStatus.filter((status) => status === 2).length
  const progress = Math.round((completed / steps.length) * 100)
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <div>
            <div className="text-[12.5px] font-medium text-text">Khu vực làm việc của bước {current}</div>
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
        <div className="border-t border-border/70 bg-text/[0.012] px-4 py-3">
          <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-faint">
            <span>Tiến độ toàn dự án</span>
            <span>{completed}/{steps.length} bước hoàn thành</span>
          </div>
          <ProgressBar value={progress} className="h-1.5" />
        </div>
      </div>
      <aside className="card px-4 py-4">
        <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Quy trình {steps.length} bước</div>
        <div className="mt-3 space-y-1.5">
          {steps.map((item, index) => {
            const status = project.stepStatus[index] ?? 0
            return (
              <div key={item.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5">
                <span className={status === 2 ? 'h-1.5 w-1.5 rounded-full bg-success' : item.id === current ? 'h-1.5 w-1.5 rounded-full bg-accent' : 'h-1.5 w-1.5 rounded-full bg-text/20'} />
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
