import { useEffect, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Settings2,
  Square,
  Trash2,
  XCircle
} from 'lucide-react'
import { ZoomableImage } from '@/components/ui/ImageViewer'
import {
  Button,
  Chip,
  EmptyState,
  FieldLabel,
  NumberInput,
  ProgressBar,
  Select,
  Switch
} from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { FLOW_MODELS } from '@shared/constants'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import type { AppSettings, FlowModelOption, FlowProgress, Project, Scene } from '@shared/types'

interface Step3PanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

function statusChip(scene: Scene, stale = false): JSX.Element {
  if (stale) return <Chip tone="danger" icon={XCircle}>Tạm dừng</Chip>
  if (scene.flowStatus === 'dang_chay') return <Chip tone="accent" icon={Loader2}>Đang tạo</Chip>
  if (scene.flowStatus === 'xong') return <Chip tone="success" icon={CheckCircle2}>Đã xong</Chip>
  if (scene.flowStatus === 'loi') return <Chip tone="danger" icon={XCircle}>Lỗi</Chip>
  return <Chip tone="neutral">Chưa chạy</Chip>
}

function sceneRefImages(scene: Scene, allScenes: Scene[]): { src: string; label: string }[] {
  const byIdx = new Map(allScenes.map((s) => [s.idx, s]))
  const refs = (scene.gemImages ?? [])
    .map((n) => {
      const s = byIdx.get(n)
      const src = s?.thumbUrl ?? null
      return src ? { src, label: `Ảnh ${n}` } : null
    })
    .filter((x): x is { src: string; label: string } => Boolean(x))
  if (refs.length > 0) return refs
  if (scene.thumbUrl) return [{ src: scene.thumbUrl, label: `Ảnh ${scene.idx}` }]
  return []
}

export function Step3Panel({ project, scenes, onChanged, onNext }: Step3PanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const [progress, setProgress] = useState<Record<string, FlowProgress>>({})
  const [busyScene, setBusyScene] = useState<string | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Scene | null>(null)
  const [showFlowSettings, setShowFlowSettings] = useState(false)
  const [checkingModels, setCheckingModels] = useState(false)
  const [modelCheckMessage, setModelCheckMessage] = useState<string | null>(null)
  const [newModel, setNewModel] = useState<FlowModelOption | null>(null)

  useEffect(() => {
    const unsubscribe = api.flow.onProgress((next) => {
      if (next.projectId !== project.id) return
      setProgress((current) => ({ ...current, [next.sceneId]: next }))
    })
    return unsubscribe
  }, [project.id])

  const doneCount = scenes.filter((scene) => scene.flowStatus === 'xong').length
  const canConfirm = doneCount > 0 && !runningAll && !busyScene
  const flowMaxTabs = settings.data?.flowMaxTabs ?? 4
  const flowModelLabel = (value: string | undefined): string => {
    const raw = (value ?? '').trim()
    if (raw === '2.1' || raw === '2') return 'Nano Banana 2.1'
    if (raw === '3') return 'Nano Banana 3'
    if (/nano-banana/i.test(raw)) return FLOW_MODELS.find((item) => item.id === raw)?.label ?? raw
    return raw || 'Nano Banana 2.1'
  }
  const flowModel = flowModelLabel(settings.data?.flowModel)
  const modelOptions = FLOW_MODELS.some((item) => item.label === flowModel)
    ? FLOW_MODELS
    : [...FLOW_MODELS, { id: 'custom', label: flowModel }]
  const chosenCount = scenes.filter((scene) => scene.flowImages.some((image) => image.chosen)).length
  const allChosen = scenes.length > 0 && chosenCount === scenes.length

  const refresh = (): void => {
    onChanged()
  }

  const runScene = async (sceneId: string): Promise<void> => {
    setBusyScene(sceneId)
    try {
      const result = await api.flow.run({ projectId: project.id, sceneId })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã tạo ảnh cho cảnh này.` })
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}`, detail: 'Xem chi tiết lỗi ngay dưới cảnh vừa chạy.' })
    } finally {
      setBusyScene(null)
      refresh()
    }
  }

  const rerunImage = async (sceneId: string, imageIndex: number): Promise<void> => {
    setBusyScene(sceneId)
    try {
      const result = await api.flow.run({ projectId: project.id, sceneId, rerun: true, imageIndex })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'Đã làm lại ảnh.' })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setBusyScene(null)
    }
  }

  const chooseImage = async (sceneId: string, imageIndex: number): Promise<void> => {
    try {
      const result = await api.flow.choose(sceneId, imageIndex)
      if (!result.ok) throw new Error(result.error.messageVi)
      const updated = result.data
      refresh()
      // Chọn xong cảnh cuối cùng: tự động chuyển sang bước tiếp theo
      // (bước Xóa logo nếu đang bật, ngược lại sang bước kế tiếp).
      const nextScenes = scenes.map((scene) => (scene.id === sceneId && updated ? updated : scene))
      const everyChosen =
        nextScenes.length > 0 && nextScenes.every((scene) => scene.flowImages.some((image) => image.chosen))
      if (everyChosen) {
        await confirm()
      }
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    }
  }

  const checkFlowModels = async (): Promise<void> => {
    setCheckingModels(true)
    setModelCheckMessage(null)
    try {
      const result = await api.flow.checkModels()
      if (!result.ok) throw new Error(result.error.messageVi)
      const { models, newModels } = result.data
      if (newModels.length > 0) {
        setNewModel(newModels[0]!)
        setModelCheckMessage(
          `Flow có model mới: ${newModels.map((item) => item.label).join(', ')}.`
        )
      } else {
        setNewModel(null)
        setModelCheckMessage(
          models.length > 0
            ? `Flow hiện có: ${models.map((item) => item.label).join(', ')}. Chưa có model mới.`
            : 'Không đọc được danh sách model trên Flow. Hãy mở Chrome Flow kiểm tra đăng nhập rồi thử lại.'
        )
      }
    } catch (error) {
      toast({ kind: 'error', message: `Kiểm tra model Flow: ${errorText(error)}` })
    } finally {
      setCheckingModels(false)
    }
  }

  const applyNewModel = (): void => {
    if (!newModel) return
    saveSettings.mutate({ flowModel: newModel.label })
    toast({ kind: 'success', message: `Đã cập nhật model Flow thành "${newModel.label}".` })
    setNewModel(null)
    setModelCheckMessage(`Đã cập nhật model Flow thành "${newModel.label}". Từ nay tool sẽ chọn đúng model này trên Flow.`)
  }

  const runAll = async (): Promise<void> => {
    setRunningAll(true)
    try {
      const result = await api.flow.runAll(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      const { done, failed, errors } = result.data
      toast({
        kind: failed > 0 ? 'warning' : 'success',
        message: `Đã tạo ảnh ${done} cảnh${failed > 0 ? `, ${failed} cảnh lỗi` : ''}.`,
        detail: failed > 0 ? errors.slice(0, 3).join(' · ') : undefined
      })
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setRunningAll(false)
      refresh()
    }
  }

  const stopAll = async (): Promise<void> => {
    try {
      const result = await api.flow.stopAll(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng tất cả các cảnh đang chạy Flow.' })
    } catch (error) {
      toast({ kind: 'error', message: `Dừng Flow: ${errorText(error)}` })
    }
  }

  const stopScene = async (sceneId: string): Promise<void> => {
    try {
      const result = await api.flow.stopScene(sceneId)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng cảnh này.' })
    } catch (error) {
      toast({ kind: 'error', message: `Dừng cảnh: ${errorText(error)}` })
    }
  }

  const deleteScene = async (scene: Scene): Promise<void> => {
    try {
      const result = await api.scenes.remove(project.id, [scene.id])
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã xoá cảnh ${scene.idx}.` })
      setDeleteTarget(null)
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `Xoá cảnh: ${errorText(error)}` })
    }
  }

  const closeChrome = async (): Promise<void> => {
    try {
      await api.flow.close()
      toast({ kind: 'info', message: 'Đã tắt hẳn Chrome Flow để nhả máy.' })
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    }
  }

  const confirm = async (): Promise<void> => {
    setConfirming(true)
    try {
      const result = await api.flow.confirm(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'Đã xác nhận ảnh Bước 3. Chuyển sang bước tiếp theo.' })
      refresh()
      onNext()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setConfirming(false)
    }
  }

  const logo = settings.data
  const saveLogo = (patch: Partial<AppSettings>): void => {
    saveSettings.mutate(patch, {
      onError: (error) => toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    })
  }
  const toggleLogo = (value: boolean): void => {
    saveLogo({ removeLogo: value })
    toast({
      kind: 'info',
      message: value ? 'Đã bật xóa logo' : 'Đã tắt xóa logo',
      detail: value ? 'Quy trình có thêm bước Xóa logo ngay sau bước này.' : 'Quy trình trở lại 7 bước.'
    })
  }

  if (scenes.length === 0) {
    return <EmptyState icon={ImageIcon} title="Chưa có cảnh để tạo ảnh" body="Quay lại Bước 1 để lấy cảnh và Bước 2 để lấy prompt trước." />
  }

  return (
    <div className="space-y-3">
      {/* 2 khung đầu nằm ngang */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={cn('card px-4 py-3.5 transition-opacity', allChosen && 'pointer-events-none opacity-55')}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              leftIcon={runningAll ? Loader2 : Play}
              loading={runningAll}
              onClick={() => void runAll()}
              title="Chạy Flow song song cho các cảnh chưa xong."
            >
              {runningAll ? 'Flow đang chạy...' : 'Chạy tất cả bằng Flow'}
            </Button>
            {(runningAll || busyScene !== null) && (
              <Button
                variant="outlineDanger"
                size="sm"
                leftIcon={Square}
                onClick={() => void stopAll()}
                title="Dừng tất cả các cảnh đang chạy Flow."
              >
                Dừng tất cả
              </Button>
            )}
            <Button
              variant={canConfirm ? 'success' : 'secondary'}
              size="sm"
              leftIcon={CheckCircle2}
              disabled={!canConfirm}
              loading={confirming}
              onClick={() => void confirm()}
              disabledHint="Cần ít nhất một cảnh tạo ảnh xong và không còn cảnh đang chạy."
              title="Xác nhận ảnh đã chọn rồi sang bước tiếp theo."
            >
              Xác nhận & sang bước tiếp theo
            </Button>
            <Button variant="ghost" size="sm" leftIcon={Monitor} onClick={() => void closeChrome()} title="Tắt hẳn cửa sổ Chrome Flow để nhả RAM/CPU.">
              Đóng Chrome Flow
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={Settings2}
              onClick={() => setShowFlowSettings(true)}
              title="Cài đặt Flow: số tab chạy song song, model Flow và kiểm tra model mới."
            >
              Cài đặt Flow
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>{doneCount}/{scenes.length} cảnh có ảnh</Chip>
            <Chip tone="neutral">{`Chạy song song ${flowMaxTabs} tab`}</Chip>
            <Chip tone="neutral">{flowModel}</Chip>
          </div>
          <div className="mt-3">
            <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
          </div>
        </div>

        <div className="card px-4 py-3.5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[12.5px] font-medium text-text">
                <ScanLine className="h-3.5 w-3.5 text-faint" />
                Xóa logo trên ảnh
              </div>
              <div className="mt-1 text-[11px] leading-relaxed text-muted">
                Bật để thêm bước xóa logo bằng Adobe Firefly sau bước này.
              </div>
            </div>
            <Switch checked={logo?.removeLogo ?? false} onCheckedChange={toggleLogo} disabled={!logo} label="Bật xóa logo" />
          </div>
          <div className={cn('mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-3', !logo?.removeLogo && 'opacity-50')}>
            <div>
              <FieldLabel>Cỡ cọ xóa logo</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyBrush ?? 16}
                min={6}
                max={80}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyBrush: value })}
                aria-label="Cỡ cọ xóa logo"
              />
            </div>
            <div>
              <FieldLabel>Lượt Firefly</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyDailyLimit ?? 3}
                min={1}
                max={50}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyDailyLimit: value })}
                aria-label="Số lượt Firefly"
              />
            </div>
            <div>
              <FieldLabel>Toạ độ x</FieldLabel>
              <NumberInput
                value={logo?.fireflyLogoX ?? 80.1}
                min={0}
                max={100}
                step={0.1}
                suffix="%"
                disabled={!logo?.removeLogo}
                onChange={(value) => saveLogo({ fireflyLogoX: value })}
              />
            </div>
            <div>
              <FieldLabel>Toạ độ y</FieldLabel>
              <NumberInput
                value={logo?.fireflyLogoY ?? 88.9}
                min={0}
                max={100}
                step={0.1}
                suffix="%"
                disabled={!logo?.removeLogo}
                onChange={(value) => saveLogo({ fireflyLogoY: value })}
              />
            </div>
            <div>
              <FieldLabel>Chiều rộng vùng</FieldLabel>
              <NumberInput
                value={logo?.fireflyLogoW ?? 6.8}
                min={0.5}
                max={100}
                step={0.1}
                suffix="%"
                disabled={!logo?.removeLogo}
                onChange={(value) => saveLogo({ fireflyLogoW: value })}
              />
            </div>
            <div>
              <FieldLabel>Chiều cao vùng</FieldLabel>
              <NumberInput
                value={logo?.fireflyLogoH ?? 3.8}
                min={0.5}
                max={100}
                step={0.1}
                suffix="%"
                disabled={!logo?.removeLogo}
                onChange={(value) => saveLogo({ fireflyLogoH: value })}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Khung các cảnh */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div>
            <div className="text-[12px] font-medium text-text">Các cảnh</div>
            <div className="mt-0.5 text-[10.5px] text-faint">Bên trái là ảnh gốc đã kết hợp ở Bước 2. Bên phải là ảnh Flow trả về.</div>
          </div>
          <Chip tone="neutral">{scenes.length} cảnh</Chip>
        </div>

        <div className="divide-y divide-border/60">
          {scenes.map((scene) => {
            const p = progress[scene.id]
            const liveBusy = busyScene === scene.id || p?.status === 'dang_chay'
            const isBusy = liveBusy
            // Cảnh đang "đang_chay" trong dữ liệu nhưng thực tế không còn tiến trình nào chạy
            // (tắt app/chạy dở giữa chừng) coi như bị tạm dừng.
            const isStale = scene.flowStatus === 'dang_chay' && !liveBusy && !runningAll
            const isError = p?.status === 'loi' || scene.flowStatus === 'loi' || isStale
            const showRetry = isError && !liveBusy
            const errorMessage = p?.status === 'loi' ? p.message : scene.flowNote
            const statusText = isBusy
              ? (p?.message || 'Đang xử lý...')
              : isStale
                ? 'Cảnh đang tạm dừng (chạy dở trước đó). Bấm "Làm lại cảnh này" ở góc phải để chạy tiếp.'
                : scene.flowStatus === 'xong'
                  ? 'Đã tạo xong.'
                  : isError
                    ? (errorMessage || 'Lỗi khi tạo ảnh.')
                    : 'Chưa chạy.'
            const refs = sceneRefImages(scene, scenes)
            const refsLabel = refs.map((ref) => ref.label).join(' + ')

            return (
              <div key={scene.id} className="scene-card relative px-4 py-3">
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="shrink-0 rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">Cảnh {scene.idx}</span>
                    <span className="shrink-0">{statusChip(scene, isStale)}</span>
                    <span className="min-w-0 flex-1 break-words text-[11px] leading-snug text-muted">{statusText}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant={showRetry ? 'primary' : 'secondary'}
                      size="xs"
                      leftIcon={RotateCcw}
                      disabled={liveBusy}
                      onClick={() => void runScene(scene.id)}
                      title="Làm lại riêng cảnh này trên Flow."
                    >
                      Làm lại cảnh này
                    </Button>
                    {liveBusy && (
                      <button
                        type="button"
                        aria-label={`Dừng cảnh ${scene.idx}`}
                        title="Dừng cảnh này"
                        onClick={() => void stopScene(scene.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-card/90 text-danger transition-colors hover:bg-danger/10"
                      >
                        <Square className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Xoá cảnh ${scene.idx}`}
                      title="Xoá cảnh này khỏi dự án"
                      disabled={liveBusy}
                      onClick={() => setDeleteTarget(scene)}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-card/90 text-danger transition-colors hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid items-stretch gap-3 md:grid-cols-[219px_minmax(0,1fr)]">
                  {/* Bên trái: ảnh gốc đã kết hợp (dàn đầy chiều cao của hàng) */}
                  <div className="flex h-full w-[219px] flex-col rounded-xl border border-border/70 bg-text/[0.03] p-2">
                    <div className="mb-1 truncate text-[10.5px] font-medium text-accent" title={refsLabel || `Cảnh ${scene.idx}`}>
                      {refsLabel || `Cảnh ${scene.idx}`}
                    </div>
                    {refs.length === 0 ? (
                      <div className="flex min-h-[300px] w-full flex-1 items-center justify-center rounded-lg border border-dashed border-border/70 text-faint">
                        <ImageIcon className="h-5 w-5" />
                      </div>
                    ) : (
                      <div className="flex min-h-[300px] w-full flex-1 flex-col items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-text/[0.03] p-1">
                        {refs.slice(0, 4).map((ref, i) => (
                          <div key={`${ref.label}-${i}`} className="flex min-h-0 w-full flex-1 flex-col items-center justify-center">
                            {i > 0 && <div className="shrink-0 py-0.5 text-[16px] font-light leading-none text-accent">+</div>}
                            <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
                              <ZoomableImage
                                src={ref.src}
                                alt={ref.label}
                                className="h-full w-full"
                                imgClassName="max-h-full max-w-full rounded-md object-contain"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bên phải: ảnh Flow trả về (4 khung dàn đầy chiều ngang lẫn chiều dọc) */}
                  <div className="flex h-full min-w-0 flex-col">
                    <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">Ảnh Flow trả về</div>
                    {isError && !isBusy && (
                      <div className="mb-2 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/[0.07] px-3 py-2 text-[11px] text-danger">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span className="break-words">{errorMessage || 'Lỗi khi tạo ảnh.'}</span>
                      </div>
                    )}

                    <div className="flex flex-1 gap-2 overflow-x-auto pb-1">
                      {Array.from({ length: 4 }, (_, index) => {
                        const dbImage = scene.flowImages[index] ?? null
                        const progImage = p?.images?.[index] ?? null
                        // Đang chạy lại: ưu tiên ảnh + % mới từ tiến trình, ảnh cũ vẫn hiện nếu chưa có ảnh mới.
                        const image = isBusy && progImage?.url ? progImage : (dbImage ?? progImage)
                        const imgChosen = Boolean(dbImage?.chosen)
                        const loading = !image?.url && isBusy
                        const imgPercent = isBusy ? (progImage?.percent ?? null) : (image?.percent ?? null)
                        return (
                          <div key={index} className="flex min-w-[170px] flex-1 basis-0 flex-col">
                            <div className={cn('group relative aspect-[9/16] w-full overflow-hidden rounded-lg border bg-text/[0.03]', imgChosen ? 'border-success/60 ring-1 ring-success/40' : 'border-border/70')}>
                              {image?.url ? (
                                <ZoomableImage
                                  src={image.url}
                                  alt={`Ảnh Flow ${index + 1} cảnh ${scene.idx}`}
                                  className="h-full w-full"
                                  imgClassName="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-b from-text/[0.05] to-transparent text-faint">
                                  {loading ? (
                                    <>
                                      <Loader2 className="h-6 w-6 animate-spin text-accent" />
                                      <span className="text-[11px] text-muted">Đang tạo...</span>
                                      {imgPercent !== null && (
                                        <span className="text-[16px] font-semibold text-accent">{imgPercent}%</span>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-text/[0.05]">
                                        <ImageIcon className="h-5 w-5" />
                                      </span>
                                      <span className="text-[10.5px]">Chưa có ảnh</span>
                                    </>
                                  )}
                                </div>
                              )}

                              <div className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                                Ảnh {index + 1}
                              </div>
                              {isBusy && imgPercent !== null && image?.url ? (
                                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                  <span className="rounded-full bg-black/70 px-3 py-1 text-[15px] font-semibold text-white">
                                    {imgPercent}%
                                  </span>
                                </div>
                              ) : imgChosen && !isBusy ? (
                                <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-[9px] font-medium text-black">
                                  <Check className="h-2.5 w-2.5" />
                                  Đã chọn
                                </div>
                              ) : null}
                            </div>
                            {image?.url && !isBusy && scene.flowStatus === 'xong' && (
                              <div className="mt-1.5 flex items-center gap-1.5">
                                <Button
                                  variant={imgChosen ? 'primary' : 'secondary'}
                                  size="xs"
                                  leftIcon={Check}
                                  disabled={false}
                                  onClick={() => void chooseImage(scene.id, index)}
                                  title="Chọn ảnh này làm ảnh chính thức của cảnh."
                                  className="flex-1"
                                >
                                  {imgChosen ? 'Đã chọn' : 'Chọn'}
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  leftIcon={RotateCcw}
                                  disabled={isBusy}
                                  onClick={() => void rerunImage(scene.id, index)}
                                  title="Làm lại chính ảnh này trên tab Flow (dùng lại câu lệnh cũ)."
                                  className="flex-1"
                                >
                                  Làm lại
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {(scene.flowPrevImages?.length ?? 0) > 0 && (
                      <div className="mt-2 rounded-lg border border-border/60 bg-text/[0.02] px-3 py-2">
                        <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">
                          Lượt chạy trước ({scene.flowPrevImages.length} ảnh)
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {scene.flowPrevImages.map((prev, prevIndex) =>
                            prev.url ? (
                              <img
                                key={prevIndex}
                                src={prev.url}
                                alt={`Ảnh lượt trước ${prevIndex + 1} cảnh ${scene.idx}`}
                                title={`Lượt trước - Ảnh ${prevIndex + 1}`}
                                className="aspect-[9/16] h-20 rounded-md border border-border/60 object-cover"
                                loading="lazy"
                              />
                            ) : null
                          )}
                        </div>
                      </div>
                    )}

                    {isBusy && statusText && (
                      <div className="mt-2 flex items-center gap-2 rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2 text-[11px] text-muted">
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" />
                        <span className="break-words">{statusText}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <Dialog
        open={showFlowSettings}
        onOpenChange={(open) => {
          setShowFlowSettings(open)
          if (!open) setModelCheckMessage(null)
        }}
        title="Cài đặt Flow"
        description="Chọn số tab Flow chạy song song và model Nano Banana. Tool sẽ chọn đúng model này trên từng tab Flow."
        width="md"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Số tab Flow chạy song song</FieldLabel>
            <NumberInput
              value={flowMaxTabs}
              min={1}
              max={8}
              disabled={runningAll}
              onChange={(value) => saveSettings.mutate({ flowMaxTabs: value })}
              aria-label="Số tab Flow chạy song song"
            />
          </div>
          <div>
            <FieldLabel>Model Flow</FieldLabel>
            <Select
              value={flowModel}
              disabled={runningAll}
              onChange={(event) => saveSettings.mutate({ flowModel: event.target.value })}
              aria-label="Model Flow"
            >
              {modelOptions.map((option) => (
                <option key={option.id} value={option.label}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={checkingModels ? Loader2 : RefreshCw}
            loading={checkingModels}
            disabled={runningAll}
            onClick={() => void checkFlowModels()}
            title="Mở một tab Flow để đọc danh sách model hiện có."
          >
            {checkingModels ? 'Đang kiểm tra...' : 'Kiểm tra model Flow mới'}
          </Button>
          {newModel && (
            <span className="text-[11px] font-medium text-accent">
              Bạn có muốn cập nhật model Flow mới không? ({newModel.label})
            </span>
          )}
        </div>
        {modelCheckMessage && (
          <div className="mt-3 rounded-lg border border-border/70 bg-text/[0.03] px-3 py-2 text-[11.5px] leading-relaxed text-muted">
            {modelCheckMessage}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={Boolean(newModel)}
        onOpenChange={(open) => {
          if (!open) setNewModel(null)
        }}
        title="Có model Flow mới"
        body={
          <>
            Flow vừa có model mới: <span className="font-medium text-accent">{newModel?.label}</span>. Bạn có muốn cập nhật
            model Flow mới này vào tool không? Từ nay các tab Flow sẽ dùng đúng model này.
          </>
        }
        confirmLabel="Cập nhật model mới"
        cancelLabel="Giữ model cũ"
        onConfirm={applyNewModel}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={deleteTarget ? `Xoá cảnh ${deleteTarget.idx}?` : ''}
        body="Cảnh này sẽ bị xoá khỏi dự án. Bạn có thể chạy lại tách cảnh nếu cần."
        confirmLabel="Xoá cảnh"
        tone="danger"
        onConfirm={() => {
          if (deleteTarget) void deleteScene(deleteTarget)
        }}
      />
    </div>
  )
}
