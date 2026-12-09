import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  ScanLine,
  Sparkles,
  XCircle
} from 'lucide-react'
import { Button, Chip, EmptyState, FieldLabel, NumberInput, ProgressBar, Switch } from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import type { AppSettings, FlowImage, FlowProgress, Project, Scene } from '@shared/types'

interface Step3PanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

function statusChip(scene: Scene): JSX.Element {
  if (scene.flowStatus === 'dang_chay') {
    return (
      <Chip tone="accent" icon={Loader2}>
        Đang tạo
      </Chip>
    )
  }
  if (scene.flowStatus === 'xong') {
    return (
      <Chip tone="success" icon={CheckCircle2}>
        Đã xong
      </Chip>
    )
  }
  if (scene.flowStatus === 'loi') {
    return (
      <Chip tone="danger" icon={XCircle}>
        Lỗi
      </Chip>
    )
  }
  return <Chip tone="neutral">Chưa chạy</Chip>
}

function sceneThumb(scene: Scene): string | null {
  const chosen = scene.flowImages.find((image) => image.chosen && image.url)
  if (chosen?.url) return chosen.url
  const first = scene.flowImages.find((image) => image.url)
  return first?.url ?? scene.productImageUrl ?? scene.thumbUrl
}

export function Step3Panel({ project, scenes, onChanged, onNext }: Step3PanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const [selectedId, setSelectedId] = useState<string | null>(scenes[0]?.id ?? null)
  const [progress, setProgress] = useState<Record<string, FlowProgress>>({})
  const [busyScene, setBusyScene] = useState<string | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    const unsubscribe = api.flow.onProgress((next) => {
      if (next.projectId !== project.id) return
      setProgress((current) => ({ ...current, [next.sceneId]: next }))
    })
    return unsubscribe
  }, [project.id])

  useEffect(() => {
    if (!selectedId && scenes[0]) setSelectedId(scenes[0].id)
    if (selectedId && !scenes.some((scene) => scene.id === selectedId)) setSelectedId(scenes[0]?.id ?? null)
  }, [scenes, selectedId])

  const selected = useMemo(
    () => scenes.find((scene) => scene.id === selectedId) ?? scenes[0] ?? null,
    [scenes, selectedId]
  )
  const doneCount = scenes.filter((scene) => scene.flowStatus === 'xong').length
  const selectedProgress = selected ? progress[selected.id] : undefined
  const canConfirm = doneCount > 0 && !runningAll && !busyScene

  const refresh = (): void => {
    onChanged()
  }

  const runScene = async (sceneId: string): Promise<void> => {
    setBusyScene(sceneId)
    setSelectedId(sceneId)
    try {
      const result = await api.flow.run({ projectId: project.id, sceneId })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã tạo ảnh cho cảnh này.` })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setBusyScene(null)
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
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    }
  }

  const runAll = async (): Promise<void> => {
    setRunningAll(true)
    try {
      const result = await api.flow.runAll(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      const { done, failed } = result.data
      toast({
        kind: failed > 0 ? 'warning' : 'success',
        message: `Đã tạo ảnh ${done} cảnh${failed > 0 ? `, ${failed} cảnh lỗi` : ''}.`
      })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setRunningAll(false)
    }
  }

  const closeChrome = async (): Promise<void> => {
    try {
      await api.flow.close()
      toast({ kind: 'info', message: 'Đã đóng các tab Flow để nhẹ máy.' })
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
      message: value ? 'Đã bật xoá logo' : 'Đã tắt xoá logo',
      detail: value ? 'Quy trình có thêm bước Xoá logo ngay sau bước này.' : 'Quy trình trở lại 7 bước.'
    })
  }

  if (scenes.length === 0) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Chưa có cảnh để tạo ảnh"
        body="Quay lại Bước 1 để lấy cảnh và Bước 2 để lấy prompt trước."
      />
    )
  }

  const perScene = Math.max(1, Math.min(4, settings.data?.flowImagesPerScene ?? 4))
  const tiles: FlowImage[] =
    selected && selected.flowImages.length > 0
      ? selected.flowImages
      : Array.from({ length: perScene }, () => ({
          path: null,
          url: null,
          percent: selectedProgress?.percent ?? null,
          chosen: false
        }))

  return (
    <div className="space-y-3">
      <div className="card px-4 py-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="sm"
            leftIcon={runningAll ? Loader2 : Play}
            loading={runningAll}
            onClick={() => void runAll()}
            title="Chạy Flow cho mọi cảnh chưa xong, tối đa 4 tab Flow cùng lúc."
          >
            {runningAll ? 'Flow đang chạy...' : 'Chạy tất cả bằng Flow'}
          </Button>
          <Button
            variant={canConfirm ? 'success' : 'secondary'}
            size="sm"
            leftIcon={CheckCircle2}
            disabled={!canConfirm}
            loading={confirming}
            onClick={() => void confirm()}
            disabledHint="Cần ít nhất một cảnh tạo ảnh xong và không còn cảnh đang chạy."
            title="Kiểm tra ảnh từng cảnh, chọn ảnh ưng ý rồi xác nhận sang bước tiếp theo."
          >
            Xác nhận và sang bước tiếp theo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={Monitor}
            onClick={() => void closeChrome()}
            title="Đóng các tab Google Flow đang mở để giải phóng RAM/CPU."
          >
            Đóng Chrome Flow
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>
              {doneCount}/{scenes.length} cảnh có ảnh
            </Chip>
            <Chip tone="neutral">Tối đa {settings.data?.flowMaxTabs ?? 4} tab Flow</Chip>
          </div>
        </div>
        <div className="mt-3">
          <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
        </div>
        <div className="mt-2.5 text-[10.5px] leading-relaxed text-faint">
          Flow chạy trong cửa sổ Chrome riêng của bạn: tạo dự án mới → tải ảnh → tắt tác nhân mặc định → chọn 9:16 →
          x4 → chạy. Ảnh trả về được tải ngay về thư mục tạm để xem nét.
        </div>
        <div className="mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <FieldLabel hint="1 đến 4">Ảnh mỗi cảnh</FieldLabel>
            <NumberInput
              value={settings.data?.flowImagesPerScene ?? 4}
              min={1}
              max={4}
              disabled={!settings.data}
              onChange={(value) => saveSettings.mutate({ flowImagesPerScene: value })}
              aria-label="Số ảnh Flow tạo cho mỗi cảnh"
            />
          </div>
          <div>
            <FieldLabel hint="1 đến 4">Tab Flow cùng lúc</FieldLabel>
            <NumberInput
              value={settings.data?.flowMaxTabs ?? 4}
              min={1}
              max={4}
              disabled={!settings.data}
              onChange={(value) => saveSettings.mutate({ flowMaxTabs: value })}
              aria-label="Số tab Flow chạy song song"
            />
          </div>
          <div>
            <FieldLabel hint="6 đến 80">Cỡ cọ xoá logo</FieldLabel>
            <NumberInput
              value={settings.data?.fireflyBrush ?? 16}
              min={6}
              max={80}
              disabled={!settings.data?.removeLogo}
              onChange={(value) => saveSettings.mutate({ fireflyBrush: value })}
              aria-label="Cỡ cọ khi tô vùng logo"
            />
          </div>
          <div>
            <FieldLabel hint="mỗi ngày">Lượt Firefly</FieldLabel>
            <NumberInput
              value={settings.data?.fireflyDailyLimit ?? 3}
              min={1}
              max={50}
              disabled={!settings.data?.removeLogo}
              onChange={(value) => saveSettings.mutate({ fireflyDailyLimit: value })}
              aria-label="Số lượt xoá logo mỗi ngày"
            />
          </div>
        </div>
      </div>

      <div className="card px-4 py-3.5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-text">
              <ScanLine className="h-3.5 w-3.5 text-faint" />
              Xoá logo trên ảnh
            </div>
            <div className="mt-1 text-[11px] leading-relaxed text-muted">
              Bật để thêm bước xoá logo bằng Adobe Firefly ngay sau bước này. Vùng logo áp dụng chung cho mọi ảnh.
            </div>
          </div>
          <Switch
            checked={logo?.removeLogo ?? false}
            onCheckedChange={toggleLogo}
            disabled={!logo}
            label="Bật xoá logo"
          />
        </div>
        <div className={cn('mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-4', !logo?.removeLogo && 'opacity-50')}>
          <div>
            <FieldLabel hint="% từ trái">Toạ độ x</FieldLabel>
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
            <FieldLabel hint="% từ trên xuống">Toạ độ y</FieldLabel>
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
            <FieldLabel hint="% chiều rộng ảnh">Chiều rộng vùng</FieldLabel>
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
            <FieldLabel hint="% chiều cao ảnh">Chiều cao vùng</FieldLabel>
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
        <div className="mt-2 text-[10.5px] leading-relaxed text-faint">
          Toạ độ tính theo % ảnh dọc 9:16, gốc là góc trên-trái. Mặc định: x 80,1% · y 88,9% · rộng 6,8% · cao 3,8%.
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2.5">
          <div>
            <div className="text-[12px] font-medium text-text">Ảnh sản phẩm từng cảnh</div>
            <div className="mt-0.5 text-[10.5px] text-faint">Bấm một cảnh để xem quá trình Flow bên dưới.</div>
          </div>
          <Chip tone="neutral">{scenes.length} cảnh</Chip>
        </div>
        <div className="flex gap-2 overflow-x-auto px-3 py-3">
          {scenes.map((scene) => {
            const active = scene.id === selected?.id
            const thumb = sceneThumb(scene)
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => setSelectedId(scene.id)}
                className={cn(
                  'w-[78px] shrink-0 overflow-hidden rounded-lg border text-left transition-colors',
                  active
                    ? 'border-accent/70 bg-accent/[0.08] ring-1 ring-accent/40'
                    : 'border-border/70 bg-text/[0.015] hover:border-border-strong'
                )}
                title={`Xem cảnh ${scene.idx}`}
              >
                <div className="relative aspect-[9/16] w-full bg-black/40">
                  {thumb ? (
                    <img src={thumb} alt={`Cảnh ${scene.idx}`} className="h-full w-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-faint">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                  )}
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1 py-0.5 text-[9.5px] font-medium text-white">
                    {scene.idx}
                  </span>
                  {active && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between px-1.5 py-1 text-[9.5px] text-faint">
                  <span>{scene.flowStatus === 'xong' ? 'Xong' : scene.flowStatus === 'loi' ? 'Lỗi' : scene.flowStatus === 'dang_chay' ? 'Đang tạo' : 'Chưa'}</span>
                  {scene.flowImages.length > 0 && <span>{scene.flowImages.length} ảnh</span>}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      <div className="card flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent">
              Cảnh {selected?.idx ?? 1}
            </span>
            <span className="text-[11.5px] text-muted">Quá trình trên Google Flow</span>
            {statusChip(selected ?? scenes[0]!)}
          </div>
          <div className="flex items-center gap-2">
            {selected?.flowStatus === 'dang_chay' || busyScene === selected?.id ? (
              <Chip tone="accent" icon={Loader2}>
                Đang tạo ảnh
              </Chip>
            ) : null}
            <Button
              variant="secondary"
              size="xs"
              leftIcon={Play}
              disabled={!selected || busyScene !== null || runningAll}
              onClick={() => selected && void runScene(selected.id)}
              title="Chạy Flow riêng cho cảnh đang chọn. Ảnh được tải lên đúng cảnh và đúng prompt."
            >
              Chạy cảnh này
            </Button>
          </div>
        </div>

        <div className="px-4 py-3">
          {selectedProgress?.message && busyScene === selected?.id && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2 text-[11.5px] text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {selectedProgress.message}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-[132px_minmax(0,1fr)]">
            <div className="rounded-xl border border-border/70 bg-black/25 p-2">
              <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">
                Ảnh sản phẩm
              </div>
              <div className="aspect-[9/16] overflow-hidden rounded-lg border border-border/70 bg-black/40">
                {selected?.productImageUrl || selected?.thumbUrl ? (
                  <img
                    src={selected.productImageUrl ?? selected.thumbUrl ?? ''}
                    alt={`Ảnh sản phẩm cảnh ${selected?.idx ?? 1}`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-faint">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                )}
              </div>
            </div>

            <div className="min-w-0 rounded-xl border border-border/70 bg-text/[0.012] p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-faint">
                  4 ảnh Flow trả về
                </div>
                <span className="text-[10px] text-faint">Chọn ảnh ưng ý hoặc làm lại ngay trên ảnh</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {tiles.map((image, index) => {
                  const loading = !image.url && (busyScene === selected?.id || selected?.flowStatus === 'dang_chay')
                  const percent = image.percent ?? selectedProgress?.percent ?? null
                  return (
                    <div
                      key={`${selected?.id ?? 'scene'}-${index}`}
                      className={cn(
                        'group relative overflow-hidden rounded-xl border bg-black/30',
                        image.chosen ? 'border-success/60 ring-1 ring-success/40' : 'border-border/70'
                      )}
                    >
                      <div className="aspect-[9/16] w-full">
                        {image.url ? (
                          <img
                            src={image.url}
                            alt={`Ảnh Flow ${index + 1} của cảnh ${selected?.idx ?? 1}`}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-faint">
                            {loading ? (
                              <>
                                <Loader2 className="h-5 w-5 animate-spin text-accent" />
                                <span className="text-[10.5px] text-muted">Đang tạo...</span>
                                {percent !== null && (
                                  <span className="text-[12px] font-medium text-accent">{percent}%</span>
                                )}
                              </>
                            ) : (
                              <>
                                <ImageIcon className="h-5 w-5" />
                                <span className="text-[10.5px]">Chưa có ảnh</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                        Ảnh {index + 1}
                      </div>
                      {percent !== null && !image.url && (
                        <div className="pointer-events-none absolute right-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                          {percent}%
                        </div>
                      )}
                      {image.chosen && (
                        <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-[9px] font-medium text-black">
                          <Check className="h-2.5 w-2.5" />
                          Đang dùng
                        </div>
                      )}

                      {image.url && (
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1.5 pt-4">
                          <Button
                            variant={image.chosen ? 'soft' : 'primary'}
                            size="xs"
                            leftIcon={Check}
                            disabled={image.chosen}
                            onClick={() => selected && void chooseImage(selected.id, index)}
                            title="Chọn ảnh này làm ảnh chính thức của cảnh."
                          >
                            {image.chosen ? 'Đang dùng' : 'Chọn'}
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            leftIcon={RotateCcw}
                            disabled={busyScene !== null || runningAll}
                            onClick={() => selected && void rerunImage(selected.id, index)}
                            title="Làm lại ngay trên chính ảnh này, không tải lại ảnh sản phẩm."
                          >
                            Làm lại
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {selected?.flowNote && (
            <div className="mt-3 rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2 text-[11px] leading-relaxed text-muted">
              {selected.flowNote}
            </div>
          )}

          {selected && selected.flowImages.length === 0 && (
            <div className="mt-3 rounded-lg border border-dashed border-border/70 px-3 py-3 text-center text-[11px] text-faint">
              Bấm “Chạy cảnh này” hoặc “Chạy tất cả” để Flow tạo 4 ảnh cho cảnh {selected.idx}.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
