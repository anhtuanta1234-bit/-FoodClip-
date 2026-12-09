import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, Monitor, Play, RotateCcw, Sparkles, Wand2, XCircle } from 'lucide-react'
import { Button, Chip, EmptyState, ProgressBar } from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { useSettings } from '@/hooks/useData'
import type { FireflyProgress, Project, Scene } from '@shared/types'

interface LogoPanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

const POSITION_LABEL: Record<string, string> = {
  duoi_phai: 'góc dưới bên phải',
  duoi_trai: 'góc dưới bên trái',
  tren_phai: 'góc trên bên phải',
  tren_trai: 'góc trên bên trái',
  giua: 'chính giữa'
}

function sourceImage(scene: Scene): string | null {
  const chosen = scene.flowImages.find((image) => image.chosen && image.url)
  if (chosen?.url) return chosen.url
  const first = scene.flowImages.find((image) => image.url)
  return first?.url ?? scene.productImageUrl ?? scene.thumbUrl
}

export function LogoPanel({ project, scenes, onChanged, onNext }: LogoPanelProps): JSX.Element {
  const settings = useSettings()
  const [progress, setProgress] = useState<Record<string, FireflyProgress>>({})
  const [busyScene, setBusyScene] = useState<string | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    const unsubscribe = api.firefly.onProgress((next) => {
      if (next.projectId !== project.id) return
      setProgress((current) => ({ ...current, [next.sceneId]: next }))
    })
    return unsubscribe
  }, [project.id])

  const doneCount = scenes.filter((scene) => scene.logoStatus === 'xong' && scene.logoImagePath).length
  const canConfirm = doneCount === scenes.length && scenes.length > 0 && !runningAll && !busyScene
  const position = POSITION_LABEL[settings.data?.fireflyLogoPosition ?? 'duoi_phai'] ?? 'góc dưới bên phải'
  const size = settings.data?.fireflyLogoSize ?? 18

  const runScene = async (sceneId: string): Promise<void> => {
    setBusyScene(sceneId)
    try {
      const result = await api.firefly.run({ projectId: project.id, sceneId })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: `Đã xoá logo cảnh ${result.data.idx}.` })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 4: ${errorText(error)}` })
    } finally {
      setBusyScene(null)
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
        message: `Đã xoá logo ${done} cảnh${failed > 0 ? `, ${failed} cảnh lỗi` : ''}.`,
        detail: errors[0]
      })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 4: ${errorText(error)}` })
    } finally {
      setRunningAll(false)
    }
  }

  const reset = async (sceneId: string): Promise<void> => {
    try {
      const result = await api.firefly.reset(sceneId)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã xoá kết quả cũ. Bấm chạy lại nếu cần.' })
      onChanged()
    } catch (error) {
      toast({ kind: 'error', message: `Bước 4: ${errorText(error)}` })
    }
  }

  const closeChrome = async (): Promise<void> => {
    try {
      await api.firefly.close()
      toast({ kind: 'info', message: 'Đã đóng các tab Firefly để nhẹ máy.' })
    } catch (error) {
      toast({ kind: 'error', message: `Bước 4: ${errorText(error)}` })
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
      toast({ kind: 'error', message: `Bước 4: ${errorText(error)}` })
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
            leftIcon={runningAll ? Loader2 : Play}
            loading={runningAll}
            onClick={() => void runAll()}
            title="Mở Firefly và tự quét vùng logo đã khai báo cho mọi cảnh còn thiếu."
          >
            {runningAll ? 'Firefly đang xoá logo...' : 'Chạy tất cả bằng Firefly'}
          </Button>
          <Button
            variant={canConfirm ? 'success' : 'secondary'}
            size="sm"
            leftIcon={CheckCircle2}
            disabled={!canConfirm}
            loading={confirming}
            onClick={() => void confirm()}
            disabledHint="Cần xoá logo đủ tất cả cảnh trước khi xác nhận."
            title="Kiểm tra ảnh từng cảnh rồi xác nhận sang bước Prompt video."
          >
            Xác nhận và sang Prompt video
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={Monitor}
            onClick={() => void closeChrome()}
            title="Đóng các tab Adobe Firefly đang mở để giải phóng RAM/CPU."
          >
            Đóng Chrome Firefly
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>
              {doneCount}/{scenes.length} cảnh đã xoá logo
            </Chip>
          </div>
        </div>
        <div className="mt-3">
          <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
        </div>
        <div className="mt-2.5 text-[10.5px] leading-relaxed text-faint">
          Firefly tự quét vùng logo <span className="font-medium text-muted">{position}</span>, cỡ{' '}
          <span className="font-medium text-muted">{size}%</span> ảnh. Ảnh kết quả lưu tên <span className="font-medium text-muted">canh_1</span>,{' '}
          <span className="font-medium text-muted">canh_2</span>… đúng thứ tự cảnh. Đổi vùng logo trong Cài đặt.
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {scenes.map((scene) => {
          const item = progress[scene.id]
          const busy = busyScene === scene.id
          const source = sourceImage(scene)
          const result = scene.logoImageUrl
          const percent = item?.percent ?? null
          return (
            <div
              key={scene.id}
              className={cn(
                'card overflow-hidden transition-colors',
                scene.logoStatus === 'xong' ? 'border-success/25' : 'border-border'
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
                <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-accent">
                  Cảnh {scene.idx}
                </span>
                {busy || scene.logoStatus === 'dang_chay' ? (
                  <Chip tone="accent" icon={Loader2}>
                    Đang xoá logo
                  </Chip>
                ) : scene.logoStatus === 'xong' ? (
                  <Chip tone="success" icon={CheckCircle2}>
                    Đã xong
                  </Chip>
                ) : scene.logoStatus === 'loi' ? (
                  <Chip tone="danger" icon={XCircle}>
                    Lỗi
                  </Chip>
                ) : (
                  <Chip tone="neutral">Chưa chạy</Chip>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 px-3 py-3">
                <div>
                  <div className="mb-1 text-[10px] font-medium text-faint">Ảnh gốc</div>
                  <div className="aspect-[9/16] overflow-hidden rounded-lg border border-border/70 bg-black/30">
                    {source ? (
                      <img src={source} alt={`Ảnh gốc cảnh ${scene.idx}`} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-faint">
                        <Sparkles className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-medium text-faint">Sau khi xoá logo</div>
                  <div className="relative aspect-[9/16] overflow-hidden rounded-lg border border-border/70 bg-black/30">
                    {result ? (
                      <img src={result} alt={`Ảnh đã xoá logo cảnh ${scene.idx}`} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-faint">
                        {busy ? (
                          <>
                            <Loader2 className="h-5 w-5 animate-spin text-accent" />
                            {percent !== null && <span className="text-[12px] font-semibold text-accent">{percent}%</span>}
                          </>
                        ) : (
                          <Wand2 className="h-4 w-4" />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {item?.message && (
                <div className="px-3 pb-2 text-[10.5px] leading-relaxed text-muted">{item.message}</div>
              )}
              {scene.logoNote && scene.logoStatus === 'loi' && (
                <div className="px-3 pb-2 text-[10.5px] leading-relaxed text-danger">{scene.logoNote}</div>
              )}

              <div className="flex items-center gap-2 border-t border-border/70 px-3 py-2">
                <Button
                  variant={scene.logoStatus === 'xong' ? 'secondary' : 'primary'}
                  size="xs"
                  leftIcon={busy ? Loader2 : Play}
                  loading={busy}
                  disabled={runningAll || (busyScene !== null && !busy)}
                  onClick={() => void runScene(scene.id)}
                  title="Xoá logo riêng cho cảnh này bằng vùng logo cố định."
                >
                  {scene.logoStatus === 'xong' ? 'Xoá lại cảnh này' : 'Xoá logo cảnh này'}
                </Button>
                {scene.logoStatus !== 'chua' && (
                  <Button
                    variant="ghost"
                    size="xs"
                    leftIcon={RotateCcw}
                    disabled={busy || runningAll}
                    onClick={() => void reset(scene.id)}
                    title="Xoá kết quả cũ của cảnh này để chạy lại từ ảnh gốc."
                  >
                    Làm lại
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
