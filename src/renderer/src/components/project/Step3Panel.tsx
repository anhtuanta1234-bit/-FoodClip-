import { useEffect, useMemo, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  Sparkles,
  XCircle
} from 'lucide-react'
import { Button, Chip, EmptyState, ProgressBar } from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { cn } from '@/lib/cn'
import type { FlowImage, FlowProgress, Project, Scene } from '@shared/types'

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

export function Step3Panel({ project, scenes, onChanged, onNext }: Step3PanelProps): JSX.Element {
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
      toast({ kind: 'success', message: 'Đã xác nhận ảnh Bước 3. Chuyển sang Bước 4.' })
      refresh()
      onNext()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 3: ${errorText(error)}` })
    } finally {
      setConfirming(false)
    }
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

  const tiles: FlowImage[] =
    selected && selected.flowImages.length > 0
      ? selected.flowImages
      : Array.from({ length: 4 }, () => ({
          path: null,
          url: null,
          percent: selectedProgress?.percent ?? null,
          chosen: false
        }))

  return (
    <div className="space-y-4">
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
            title="Kiểm tra ảnh từng cảnh, chọn ảnh ưng ý rồi xác nhận sang Bước 4."
          >
            Xác nhận và sang Bước 4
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
            <Chip tone="neutral">Tối đa 4 tab Flow</Chip>
          </div>
        </div>
        <div className="mt-3">
          <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
        </div>
        <div className="mt-2.5 text-[10.5px] leading-relaxed text-faint">
          Flow chạy trong cửa sổ Chrome riêng của bạn: tạo dự án mới → tải ảnh → tắt tác nhân mặc định → chọn 9:16 →
          x4 → chạy. Ảnh trả về được tải ngay về thư mục tạm để xem nét.
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[280px_1fr]">
        <div className="card flex max-h-[640px] flex-col overflow-hidden">
          <div className="border-b border-border/70 px-3 py-2.5">
            <div className="text-[12px] font-semibold text-text">Ảnh sản phẩm từng cảnh</div>
            <div className="mt-0.5 text-[10.5px] text-faint">Bấm một cảnh để xem ảnh Flow bên phải.</div>
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
            {scenes.map((scene) => {
              const active = scene.id === selected?.id
              const chosen = scene.flowImages.find((image) => image.chosen) ?? scene.flowImages[0]
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => setSelectedId(scene.id)}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-lg border px-2 py-2 text-left transition-colors',
                    active
                      ? 'border-accent/60 bg-accent/[0.08]'
                      : 'border-border/70 bg-white/[0.015] hover:border-border-strong'
                  )}
                  title={`Xem cảnh ${scene.idx}`}
                >
                  <div className="relative h-[70px] w-[40px] shrink-0 overflow-hidden rounded-md border border-border/70 bg-black/40">
                    {chosen?.url || scene.productImageUrl || scene.thumbUrl ? (
                      <img
                        src={chosen?.url ?? scene.productImageUrl ?? scene.thumbUrl ?? ''}
                        alt={`Cảnh ${scene.idx}`}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-faint">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11.5px] font-semibold text-text">Cảnh {scene.idx}</span>
                      {active && <Check className="h-3.5 w-3.5 text-accent" />}
                    </div>
                    <div className="mt-1">{statusChip(scene)}</div>
                    <div className="mt-1 line-clamp-2 text-[10px] leading-snug text-faint">
                      {(scene.gemPrompt ?? '').trim() || 'Chưa có prompt'}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        <div className="card flex min-h-[520px] flex-col overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Cảnh {selected?.idx ?? 1}
              </span>
              <span className="text-[11.5px] text-muted">Quá trình trên Google Flow</span>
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

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {selectedProgress?.message && busyScene === selected?.id && (
              <div className="mb-3 flex items-center gap-2 rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2 text-[11.5px] text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {selectedProgress.message}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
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
                        <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-faint">
                          {loading ? (
                            <>
                              <Loader2 className="h-5 w-5 animate-spin text-accent" />
                              <span className="text-[11px] text-muted">Đang tạo...</span>
                              {percent !== null && <span className="text-[12px] font-semibold text-accent">{percent}%</span>}
                            </>
                          ) : (
                            <>
                              <ImageIcon className="h-5 w-5" />
                              <span className="text-[11px]">Chưa có ảnh</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      Ảnh {index + 1}
                    </div>
                    {image.chosen && (
                      <div className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-[9.5px] font-semibold text-black">
                        <Check className="h-3 w-3" />
                        Đang dùng
                      </div>
                    )}

                    {image.url && (
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/85 to-transparent px-2 pb-2 pt-5">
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
                          title="Bấm mũi tên làm lại ngay trên ảnh này, không tải lại ảnh sản phẩm."
                        >
                          Làm lại
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {selected?.flowNote && (
              <div className="mt-3 rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-muted">
                {selected.flowNote}
              </div>
            )}

            {selected && selected.flowImages.length === 0 && (
              <div className="mt-4 rounded-lg border border-dashed border-border/70 px-3 py-3 text-center text-[11px] text-faint">
                Bấm “Chạy cảnh này” hoặc “Chạy tất cả” để Flow tạo 4 ảnh cho cảnh {selected.idx}.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
