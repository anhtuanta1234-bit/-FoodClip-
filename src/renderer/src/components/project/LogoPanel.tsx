import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Square,
  Trash2,
  UserRound,
  Wand2,
  XCircle
} from 'lucide-react'
import { Button, Chip, EmptyState, FieldLabel, NumberInput, ProgressBar } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { ZoomableImage } from '@/components/ui/ImageViewer'
import { api, errorText } from '@/lib/bridge'
import { navigate, toast, toastStepError } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import type { AppSettings, FireflyProgress, Project, Scene } from '@shared/types'

interface LogoPanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

const EMPTY = '—'

function sourceImage(scene: Scene): string | null {
  const chosen = scene.flowImages.find((image) => image.chosen && image.url)
  if (chosen?.url) return chosen.url
  const first = scene.flowImages.find((image) => image.url)
  return first?.url ?? scene.productImageUrl ?? scene.thumbUrl
}

type LogoSceneState = 'xep_hang' | 'dang_xoa' | 'dang_lai' | 'hoan_thanh' | 'loi' | 'chua'

function sceneState(
  scene: Scene,
  item: FireflyProgress | undefined,
  busyScene: string | null,
  rerunning: boolean
): LogoSceneState {
  if (item?.status === 'dang_chay' || busyScene === scene.id || scene.logoStatus === 'dang_chay') {
    return rerunning ? 'dang_lai' : 'dang_xoa'
  }
  if (scene.logoStatus === 'xong' && scene.logoImagePath) return 'hoan_thanh'
  if (item?.needSwitchAccount || scene.logoStatus === 'loi') return 'loi'
  if (item) return 'xep_hang'
  return 'chua'
}

function stateText(state: LogoSceneState): string {
  switch (state) {
    case 'xep_hang':
      return 'Đang xếp hàng'
    case 'dang_xoa':
      return 'Đang xóa logo'
    case 'dang_lai':
      return 'Đang làm lại'
    case 'hoan_thanh':
      return 'Đã hoàn thành'
    case 'loi':
      return 'Lỗi / hết lượt'
    default:
      return 'Chưa chạy'
  }
}

function stateTone(state: LogoSceneState): 'neutral' | 'accent' | 'success' | 'danger' {
  if (state === 'hoan_thanh') return 'success'
  if (state === 'loi') return 'danger'
  if (state === 'dang_xoa' || state === 'dang_lai') return 'accent'
  return 'neutral'
}

export function LogoPanel({ project, scenes, onChanged, onNext }: LogoPanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const saveLogo = (patch: Partial<AppSettings>): void => {
    saveSettings.mutate(patch, {
      onError: (error) => toastStepError({ step: 4, projectId: project.id, error })
    })
  }
  const [progress, setProgress] = useState<Record<string, FireflyProgress>>({})
  const [screens, setScreens] = useState<Record<string, string>>({})
  const [busyScene, setBusyScene] = useState<string | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [rerunningScene, setRerunningScene] = useState<string | null>(null)
  const [chosenScenes, setChosenScenes] = useState<Set<string>>(new Set())
  const [deleteTarget, setDeleteTarget] = useState<Scene | null>(null)
  const [switchingAccount, setSwitchingAccount] = useState(false)
  const [resuming, setResuming] = useState(false)

  // Frame chiếu trực tiếp cập nhật thẳng vào DOM của thẻ img, không render lại React mỗi frame (hết giật/lag).
  const screenImgRefs = useRef<Record<string, HTMLImageElement | null>>({})

  useEffect(() => {
    const unsubscribe = api.firefly.onProgress((next) => {
      if (next.projectId !== project.id) return
      if (next.screenUrl) {
        const img = screenImgRefs.current[next.sceneId]
        if (img) img.src = next.screenUrl
        setScreens((current) => (current[next.sceneId] ? current : { ...current, [next.sceneId]: next.screenUrl! }))
      }
      setProgress((current) => {
        const prev = current[next.sceneId]
        if (
          next.screenUrl &&
          prev &&
          prev.status === next.status &&
          prev.message === next.message &&
          prev.percent === next.percent
        ) {
          return current
        }
        return { ...current, [next.sceneId]: next }
      })
      if (next.needSwitchAccount) setSwitchingAccount(true)
    })
    return unsubscribe
  }, [project.id])

  const doneCount = scenes.filter((scene) => scene.logoStatus === 'xong' && scene.logoImagePath).length
  const chosenCount = scenes.filter(
    (scene) => scene.logoStatus === 'xong' && scene.logoImagePath && (scene.logoChosen || chosenScenes.has(scene.id))
  ).length
  const canConfirm =
    scenes.length > 0 && chosenCount === scenes.length && !runningAll && !busyScene
  const logo = settings.data
  const region = logo
    ? `x ${logo.fireflyLogoX}% · y ${logo.fireflyLogoY}% · rộng ${logo.fireflyLogoW}% · cao ${logo.fireflyLogoH}%`
    : EMPTY

  const quota = useMemo(() => {
    const values = Object.values(progress)
    const latest = values.length > 0 ? values[values.length - 1]! : null
    const used = latest?.freeUsed ?? 0
    const limit = latest?.freeLimit ?? logo?.fireflyDailyLimit ?? 3
    const today = new Date()
    const dayLabel = `${today.getDate()}/${today.getMonth() + 1}`
    return { used, limit, dayLabel }
  }, [progress, logo?.fireflyDailyLimit])

  const needSwitch = switchingAccount || Object.values(progress).some((item) => item.needSwitchAccount)

  const runScene = async (sceneId: string, rerun = false): Promise<void> => {
    setBusyScene(sceneId)
    if (rerun) setRerunningScene(sceneId)
    try {
      const result = await api.firefly.run({ projectId: project.id, sceneId })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã xoá logo cảnh ${result.data.idx}. Kiểm tra ảnh bên phải rồi bấm Chọn.` })
      onChanged()
    } catch (error) {
      toastStepError({
        step: 4,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error,
        detail: 'Chi tiết lỗi nằm ngay dưới khung chiếu Firefly của cảnh.'
      })
      onChanged()
    } finally {
      setBusyScene(null)
      setRerunningScene(null)
    }
  }

  const runAll = async (): Promise<void> => {
    setRunningAll(true)
    try {
      const result = await api.firefly.runAll(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      const { done, failed, errors } = result.data
      toast({
        kind: failed > 0 ? 'warning' : 'success',
        message: failed > 0 ? `Bước 4: Đã xoá logo ${done} cảnh, ${failed} cảnh lỗi.` : `Đã xoá logo ${done} cảnh.`,
        detail: errors[0],
        action:
          failed > 0
            ? { label: 'Xem cảnh lỗi', onClick: () => navigate({ name: 'project', projectId: project.id, step: 4 }) }
            : undefined
      })
      onChanged()
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error })
    } finally {
      setRunningAll(false)
    }
  }

  const rerunScene = async (sceneId: string): Promise<void> => {
    try {
      const resetResult = await api.firefly.reset(sceneId)
      if (!resetResult.ok) throw new Error(resetResult.error.messageVi)
      setChosenScenes((current) => {
        const next = new Set(current)
        next.delete(sceneId)
        return next
      })
      onChanged()
      await runScene(sceneId, true)
    } catch (error) {
      toastStepError({
        step: 4,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error
      })
    }
  }

  const chooseScene = async (sceneId: string): Promise<void> => {
    try {
      const result = await api.firefly.choose(sceneId)
      if (!result.ok) throw new Error(result.error.messageVi)
    } catch (error) {
      toastStepError({
        step: 4,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error
      })
      return
    }
    setChosenScenes((current) => new Set(current).add(sceneId))
    onChanged()
    const everyChosen =
      scenes.length > 0 &&
      scenes.every(
        (scene) =>
          scene.logoStatus === 'xong' &&
          scene.logoImagePath &&
          (scene.id === sceneId || scene.logoChosen || chosenScenes.has(scene.id))
      )
    toast({ kind: 'success', message: 'Đã chọn ảnh đã xóa logo cho cảnh này.' })
    if (everyChosen) {
      await confirm()
    }
  }

  const switchAccount = async (): Promise<void> => {
    setSwitchingAccount(true)
    try {
      const result = await api.firefly.switchAccount(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({
        kind: 'info',
        message: 'Đã mở Chrome Firefly. Hãy đăng nhập Gmail mới rồi quay lại bấm "Tiếp tục".'
      })
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error: new Error(`Đổi Gmail: ${errorText(error)}`) })
    }
  }

  const resume = async (): Promise<void> => {
    setResuming(true)
    try {
      const result = await api.firefly.resume(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      const { done, failed, errors } = result.data
      setSwitchingAccount(false)
      toast({
        kind: failed > 0 ? 'warning' : 'success',
        message: failed > 0 ? `Bước 4: Đã xử lý tiếp ${done} cảnh, ${failed} cảnh lỗi.` : `Đã xử lý tiếp: xoá logo ${done} cảnh.`,
        detail: errors[0],
        action:
          failed > 0
            ? { label: 'Xem cảnh lỗi', onClick: () => navigate({ name: 'project', projectId: project.id, step: 4 }) }
            : undefined
      })
      onChanged()
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error: new Error(`Tiếp tục xóa logo: ${errorText(error)}`) })
    } finally {
      setResuming(false)
    }
  }

  const stopAll = async (): Promise<void> => {
    try {
      const result = await api.firefly.stopAll(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng tất cả các cảnh đang xóa logo.' })
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error: new Error(`Dừng xóa logo: ${errorText(error)}`) })
    }
  }

  const stopScene = async (sceneId: string): Promise<void> => {
    try {
      const result = await api.firefly.stopScene(sceneId)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng cảnh này.' })
    } catch (error) {
      toastStepError({
        step: 4,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error: new Error(`Dừng cảnh: ${errorText(error)}`)
      })
    }
  }

  const deleteScene = async (scene: Scene): Promise<void> => {
    try {
      const result = await api.scenes.remove(project.id, [scene.id])
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã xoá cảnh ${scene.idx}.` })
      setDeleteTarget(null)
      onChanged()
    } catch (error) {
      toastStepError({ step: 4, sceneIdx: scene.idx, projectId: project.id, error: new Error(`Xoá cảnh: ${errorText(error)}`) })
    }
  }

  const closeChrome = async (): Promise<void> => {
    try {
      await api.firefly.close()
      toast({ kind: 'info', message: 'Đã tắt hẳn Chrome Firefly để nhẹ máy.' })
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error: new Error(`Đóng Chrome: ${errorText(error)}`) })
    }
  }

  const confirm = async (): Promise<void> => {
    setConfirming(true)
    try {
      const result = await api.firefly.confirm(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'Đã xác nhận ảnh xoá logo. Chuyển sang bước Prompt video.' })
      onChanged()
      onNext()
    } catch (error) {
      toastStepError({ step: 4, projectId: project.id, error })
    } finally {
      setConfirming(false)
    }
  }

  if (scenes.length === 0) {
    return (
      <EmptyState
        icon={Wand2}
        title="Chưa có cảnh để xoá logo"
        body="Quay lại Bước 1 để lấy cảnh và làm xong Bước 3 trước."
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="card px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="sm"
            leftIcon={runningAll || resuming ? Loader2 : Play}
            loading={runningAll || resuming}
            onClick={() => void runAll()}
            title="Mở 3 tab Firefly riêng và xóa logo cho mọi cảnh còn thiếu."
          >
            {runningAll ? 'Firefly đang xoá logo...' : 'Chạy tất cả bằng Firefly'}
          </Button>
          {(runningAll || busyScene !== null) && (
            <Button
              variant="outlineDanger"
              size="sm"
              leftIcon={Square}
              onClick={() => void stopAll()}
              title="Dừng tất cả các cảnh đang xóa logo."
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
            disabledHint="Cần xoá logo và bấm Chọn đủ tất cả cảnh trước khi xác nhận."
            title="Kiểm tra ảnh từng cảnh rồi xác nhận sang bước Prompt video."
          >
            Xác nhận và sang Prompt video
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={Monitor}
            onClick={() => void closeChrome()}
            title="Tắt hẳn cửa sổ Chrome Firefly đang mở."
          >
            Đóng Chrome Firefly
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Chip tone="neutral">
              Free {quota.used}/{quota.limit} · ngày {quota.dayLabel}
            </Chip>
            {needSwitch && !runningAll ? (
              <Button
                variant="primary"
                size="sm"
                leftIcon={resuming ? Loader2 : RefreshCw}
                loading={resuming}
                disabled={busyScene !== null}
                onClick={() => void resume()}
                title="Sau khi đổi Gmail xong, bấm để chạy tiếp đúng cảnh còn thiếu."
              >
                Tiếp tục
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={UserRound}
                disabled={runningAll || busyScene !== null}
                onClick={() => void switchAccount()}
                title="Mở Chrome Firefly để đổi sang Gmail khác còn lượt free."
              >
                Đổi Gmail
              </Button>
            )}
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>
              {doneCount}/{scenes.length} cảnh đã xoá logo
            </Chip>
          </div>
        </div>
        <div className="mt-3">
          <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
          <span className="mr-1 text-[10.5px] font-medium uppercase tracking-[0.08em] text-faint">Tiến độ cảnh</span>
          {scenes.map((scene) => {
            const item = progress[scene.id]
            const state = sceneState(scene, item, busyScene, rerunningScene === scene.id)
            return (
              <span
                key={scene.id}
                className={cn(
                  'rounded-md border px-2 py-1 text-[10.5px]',
                  state === 'hoan_thanh' && 'border-success/30 bg-success/10 text-success',
                  state === 'loi' && 'border-danger/30 bg-danger/10 text-danger',
                  (state === 'dang_xoa' || state === 'dang_lai') && 'border-accent/30 bg-accent/10 text-accent',
                  (state === 'xep_hang' || state === 'chua') && 'border-border/70 text-muted'
                )}
              >
                Cảnh {scene.idx}: {stateText(state)}
              </span>
            )
          })}
        </div>
        <div className="mt-2.5 text-[10.5px] leading-relaxed text-faint">
          Firefly tự chấm vùng logo <span className="font-medium text-muted">{region}</span> bằng cọ{' '}
          <span className="font-medium text-muted">{logo?.fireflyBrush ?? EMPTY}px</span> đúng như thiết lập ở Bước 4. Mỗi
          Gmail free được 3 lượt/ngày; ảnh đã xóa lưu vào <span className="font-medium text-muted">_anhtamxoalogo</span>.
        </div>
      </div>

      <div className="card px-4 py-3.5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-text">
              <ScanLine className="h-3.5 w-3.5 text-faint" />
              Thông số xóa logo
            </div>
            <div className="mt-1 text-[11px] leading-relaxed text-muted">
              Chỉnh tại đây — Firefly sẽ áp dụng đúng cỡ cọ và vị trí vùng logo này cho mọi cảnh.
            </div>
          </div>
        </div>
        <div className="mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <FieldLabel>Cỡ cọ xóa logo</FieldLabel>
            <NumberInput
              value={logo?.fireflyBrush ?? 16}
              min={6}
              max={80}
              disabled={!logo}
              onChange={(value) => saveLogo({ fireflyBrush: value })}
              aria-label="Cỡ cọ xóa logo"
            />
          </div>
          <div>
            <FieldLabel>Lượt Firefly</FieldLabel>
            <NumberInput
              value={logo?.fireflyDailyLimit ?? 3}
              min={1}
              max={50}
              disabled={!logo}
              onChange={(value) => saveLogo({ fireflyDailyLimit: value })}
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
              disabled={!logo}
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
              disabled={!logo}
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
              disabled={!logo}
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
              disabled={!logo}
              onChange={(value) => saveLogo({ fireflyLogoH: value })}
            />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {scenes.map((scene) => {
          const item = progress[scene.id]
          const liveBusy = busyScene === scene.id || item?.status === 'dang_chay' || runningAll
          const busy = liveBusy
          const state = sceneState(scene, item, busyScene, rerunningScene === scene.id)
          const source = sourceImage(scene)
          const result = scene.logoImageUrl
          const screen = screens[scene.id] ?? item?.screenUrl ?? null
          const percent = item?.percent ?? null
          const chosen = Boolean(scene.logoChosen || chosenScenes.has(scene.id))
          // Cảnh này hết lượt free của Gmail hiện tại: chỗ nút Chọn chuyển thành Đổi Gmail/Tiếp tục.
          const sceneQuota =
            scene.logoStatus !== 'xong' &&
            (item?.needSwitchAccount === true || /hết.*lượt/i.test(scene.logoNote ?? ''))
          return (
            <div
              key={scene.id}
              className={cn(
                'scene-card card overflow-hidden transition-colors',
                scene.logoStatus === 'xong' ? 'border-success/25' : 'border-border'
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 px-3 py-2">
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span className="shrink-0 rounded-md bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
                    Cảnh {scene.idx}
                  </span>
                  <span className="shrink-0">
                    <Chip tone={stateTone(state)} icon={busy ? Loader2 : state === 'hoan_thanh' ? CheckCircle2 : state === 'loi' ? XCircle : undefined}>
                      {stateText(state)}
                    </Chip>
                  </span>
                  {item?.message && scene.logoStatus !== 'loi' && (
                    <span className="min-w-0 flex-1 break-words text-[11px] leading-snug text-muted">{item.message}</span>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  {busy && (
                    <Button
                      variant="outlineDanger"
                      size="xs"
                      leftIcon={Square}
                      onClick={() => void stopScene(scene.id)}
                      title="Dừng cảnh này"
                    >
                      Dừng
                    </Button>
                  )}
                  <Button
                    variant={scene.logoStatus === 'xong' ? 'secondary' : 'primary'}
                    size="xs"
                    leftIcon={busy ? Loader2 : Play}
                    loading={busy}
                    disabled={busy}
                    onClick={() => void runScene(scene.id)}
                    title="Xoá logo riêng cho cảnh này trong một tab Firefly riêng."
                  >
                    {scene.logoStatus === 'xong' ? 'Xoá lại cảnh này' : 'Xoá logo cảnh này'}
                  </Button>
                  <Button
                    variant="outlineDanger"
                    size="xs"
                    leftIcon={Trash2}
                    disabled={busy}
                    onClick={() => setDeleteTarget(scene)}
                    title="Xoá cảnh này khỏi dự án"
                  >
                    Xóa
                  </Button>
                </div>
              </div>

              <div className="grid items-start gap-3 px-3 py-3 lg:grid-cols-[220px_minmax(0,1fr)_220px]">
                <div>
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">Ảnh gốc</div>
                  <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg border border-border/70 bg-text/[0.03]">
                    {source ? (
                      <ZoomableImage src={source} alt={`Ảnh gốc cảnh ${scene.idx}`} className="h-full w-full" imgClassName="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-faint">
                        <Wand2 className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                </div>

                <div className="min-w-0">
                  <div
                    className={cn(
                      'mb-1 flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.08em]',
                      screen ? 'text-text' : 'text-faint opacity-60'
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        screen ? 'animate-pulse bg-success' : 'bg-faint'
                      )}
                    />
                    Firefly chiếu trực tiếp
                  </div>
                  <div className="relative mx-auto aspect-video w-full max-w-[696px] overflow-hidden rounded-lg border border-border/70 bg-text/[0.03]">
                    {screen ? (
                      <img
                        ref={(el) => {
                          screenImgRefs.current[scene.id] = el
                        }}
                        src={screen}
                        alt={`Màn hình Firefly cảnh ${scene.idx}`}
                        className="h-full w-full object-contain"
                        draggable={false}
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-faint">
                        {busy ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-accent" />
                            <span className="text-[11px] text-muted">Đang mở Firefly...</span>
                          </>
                        ) : (
                          <>
                            <Monitor className="h-5 w-5" />
                            <span className="text-[11px]">Chưa chiếu màn hình</span>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  <div
                    className={cn(
                      'mx-auto mt-1.5 flex w-full max-w-[696px] items-center gap-2 rounded-lg border px-3 py-2 text-[11px]',
                      scene.logoStatus === 'loi' || item?.status === 'loi'
                        ? 'border-danger/30 bg-danger/[0.07] text-danger'
                        : 'border-border/70 bg-text/[0.02] text-muted'
                    )}
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-accent" /> : null}
                    <span className="truncate">
                      {item?.status === 'loi' || scene.logoStatus === 'loi'
                        ? item?.message || scene.logoNote || 'Lỗi khi xóa logo.'
                        : item?.message || 'Bấm chạy cảnh này hoặc chạy tất cả để bắt đầu.'}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">Ảnh đã xóa logo</div>
                  <div className="relative aspect-[9/16] w-full overflow-hidden rounded-lg border border-border/70 bg-text/[0.03]">
                    {result ? (
                      <ZoomableImage src={result} alt={`Ảnh đã xoá logo cảnh ${scene.idx}`} className="h-full w-full" imgClassName="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-faint">
                        {busy ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-accent" />
                            {percent !== null && <span className="text-[12px] font-medium text-accent">{percent}%</span>}
                          </>
                        ) : (
                          <Wand2 className="h-4 w-4" />
                        )}
                      </div>
                    )}
                    {chosen && result && (
                      <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-[9px] font-medium text-black">
                        <Check className="h-2.5 w-2.5" />
                        Đã chọn
                      </div>
                    )}
                  </div>
                  {sceneQuota && !result ? (
                    switchingAccount ? (
                      <Button
                        variant="primary"
                        size="xs"
                        leftIcon={resuming ? Loader2 : RefreshCw}
                        loading={resuming}
                        disabled={resuming}
                        onClick={() => void resume()}
                        title="Đã đổi sang Gmail mới: mở tab Firefly mới và chạy tiếp đúng cảnh này."
                        className="mt-1.5 w-full"
                      >
                        Tiếp tục
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="xs"
                        leftIcon={UserRound}
                        disabled={busy || runningAll}
                        onClick={() => void switchAccount()}
                        title="Mở đúng trình duyệt Friely gốc của tool để đổi sang Gmail còn lượt (các tab xóa logo đang mở sẽ tắt)."
                        className="mt-1.5 w-full"
                      >
                        Đổi Gmail
                      </Button>
                    )
                  ) : (
                    result && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <Button
                          variant={chosen ? 'primary' : 'secondary'}
                          size="xs"
                          leftIcon={Check}
                          disabled={busy}
                          onClick={() => void chooseScene(scene.id)}
                          title="Chọn ảnh đã xóa logo này để đưa sang bước tiếp theo."
                          className="flex-1"
                        >
                          {chosen ? 'Đã chọn' : 'Chọn'}
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          leftIcon={RotateCcw}
                          disabled={busy || runningAll}
                          onClick={() => void rerunScene(scene.id)}
                          title="Mở lại một tab Firefly mới và làm lại quy trình xóa logo cho cảnh này."
                          className="flex-1"
                        >
                          Làm lại
                        </Button>
                      </div>
                    )
                  )}
                </div>
              </div>

            </div>
          )
        })}
      </div>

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
