import { useEffect, useState } from 'react'
import {
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Play,
  RotateCcw,
  ScanLine,
  XCircle
} from 'lucide-react'
import { Button, Chip, EmptyState, FieldLabel, NumberInput, ProgressBar, Switch } from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import type { AppSettings, FlowProgress, Project, Scene } from '@shared/types'

interface Step3PanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

function statusChip(scene: Scene): JSX.Element {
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
  if (scene.thumbUrl) return [{ src: scene.thumbUrl, label: `Cảnh ${scene.idx}` }]
  return []
}

export function Step3Panel({ project, scenes, onChanged, onNext }: Step3PanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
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

  const doneCount = scenes.filter((scene) => scene.flowStatus === 'xong').length
  const canConfirm = doneCount > 0 && !runningAll && !busyScene

  const refresh = (): void => {
    onChanged()
  }

  const runScene = async (sceneId: string): Promise<void> => {
    setBusyScene(sceneId)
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
      toast({ kind: 'info', message: 'Đã đóng các tab Flow để nhả máy.' })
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
        <div className="card px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              leftIcon={runningAll ? Loader2 : Play}
              loading={runningAll}
              onClick={() => void runAll()}
              title="Chạy Flow lần lượt cho các cảnh chưa xong."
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
              title="Xác nhận ảnh đã chọn rồi sang bước tiếp theo."
            >
              Xác nhận & sang bước tiếp theo
            </Button>
            <Button variant="ghost" size="sm" leftIcon={Monitor} onClick={() => void closeChrome()} title="Đóng các tab Google Flow để nhả RAM/CPU.">
              Đóng Chrome Flow
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>{doneCount}/{scenes.length} cảnh có ảnh</Chip>
            <Chip tone="neutral">Chạy lần lượt từng cảnh</Chip>
          </div>
          <div className="mt-3">
            <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
          </div>
          <div className="mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
            <div>
              <FieldLabel hint="6 đến 80">Cỡ cọ xóa logo</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyBrush ?? 16}
                min={6}
                max={80}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyBrush: value })}
                aria-label="Cỡ cọ xóa logo"
              />
            </div>
            <div className="text-[10.5px] leading-relaxed text-faint self-end pb-2">
              Gõ số trực tiếp để chỉnh thông số.
            </div>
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
                Bật để thêm bước xóa logo bằng Adobe Firefly sau bước này. Vùng logo áp dụng chung cho mọi ảnh.
              </div>
            </div>
            <Switch checked={logo?.removeLogo ?? false} onCheckedChange={toggleLogo} disabled={!logo} label="Bật xóa logo" />
          </div>
          <div className={cn('mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-3', !logo?.removeLogo && 'opacity-50')}>
            <div>
              <FieldLabel hint="mỗi ngày">Lượt Firefly</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyDailyLimit ?? 3}
                min={1}
                max={50}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyDailyLimit: value })}
                aria-label="Số lượt Firefly mỗi ngày"
              />
            </div>
            <div>
              <FieldLabel hint="% từ trái">Toạ độ x</FieldLabel>
              <NumberInput value={logo?.fireflyLogoX ?? 80.1} min={0} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoX: value })} />
            </div>
            <div>
              <FieldLabel hint="% từ trên xuống">Toạ độ y</FieldLabel>
              <NumberInput value={logo?.fireflyLogoY ?? 88.9} min={0} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoY: value })} />
            </div>
            <div>
              <FieldLabel hint="% chiều rộng ảnh">Chiều rộng vùng</FieldLabel>
              <NumberInput value={logo?.fireflyLogoW ?? 6.8} min={0.5} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoW: value })} />
            </div>
            <div>
              <FieldLabel hint="% chiều cao ảnh">Chiều cao vùng</FieldLabel>
              <NumberInput value={logo?.fireflyLogoH ?? 3.8} min={0.5} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoH: value })} />
            </div>
          </div>
          <div className="mt-2 text-[10.5px] leading-relaxed text-faint">
            Toạ độ tính theo % ảnh dọc 9:16, gốc là góc trên-trái.
          </div>
        </div>
      </div>

      {/* Khung các cảnh */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div>
            <div className="text-[12px] font-medium text-text">Các cảnh</div>
            <div className="mt-0.5 text-[10.5px] text-faint">Bên trái là ảnh gốc của cảnh. Bên phải là ảnh Flow trả về.</div>
          </div>
          <Chip tone="neutral">{scenes.length} cảnh</Chip>
        </div>

        <div className="divide-y divide-border/60">
          {scenes.map((scene) => {
            const p = progress[scene.id]
            const isBusy = busyScene === scene.id || scene.flowStatus === 'dang_chay'
            const statusText = isBusy ? (p?.message || 'Đang xử lý...') : (scene.flowStatus === 'xong' ? 'Đã tạo xong.' : scene.flowStatus === 'loi' ? (scene.flowNote || 'Lỗi khi tạo ảnh.') : 'Chưa chạy.')
            const refs = sceneRefImages(scene, scenes)
            const resultImage = scene.flowImages.find((img) => img.chosen && img.url) ?? scene.flowImages.find((img) => img.url) ?? null
            const resultIndex = scene.flowImages.findIndex((img) => img === resultImage)
            const percent = p?.percent ?? resultImage?.percent ?? null
            const chosen = Boolean(resultImage?.chosen)

            return (
              <div key={scene.id} className="px-4 py-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent shrink-0">Cảnh {scene.idx}</span>
                    {statusChip(scene)}
                    <span className="truncate text-[11px] text-muted" title={statusText}>{statusText}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={Play}
                    disabled={busyScene !== null || runningAll}
                    onClick={() => void runScene(scene.id)}
                    title="Chạy Flow cho cảnh này."
                  >
                    Chạy cảnh này
                  </Button>
                </div>

                <div className="grid gap-3 md:grid-cols-[220px_minmax(0,1fr)]">
                  {/* Bên trái: ảnh gốc / kết hợp */}
                  <div className="rounded-xl border border-border/70 bg-black/20 p-2">
                    <div className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">
                      Ảnh gốc cảnh {scene.idx}{refs.length > 1 ? ` (${refs.map((r) => r.label).join(' + ')})` : ''}
                    </div>
                    <div className={cn('grid gap-1.5', refs.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
                      {(refs.length > 0 ? refs : [{ src: '', label: '' }]).slice(0, 4).map((ref, i) => (
                        <div key={i} className="overflow-hidden rounded-lg border border-border/70 bg-black/40">
                          <div className="aspect-[9/16] w-full">
                            {ref.src ? (
                              <img src={ref.src} alt={ref.label} className="h-full w-full object-cover" loading="lazy" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-faint"><ImageIcon className="h-4 w-4" /></div>
                            )}
                          </div>
                          {ref.label && <div className="px-1 py-0.5 text-center text-[9px] text-faint">{ref.label}</div>}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Bên phải: ảnh Flow trả về */}
                  <div className="rounded-xl border border-border/70 bg-text/[0.012] p-2.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-faint">Ảnh Flow trả về</div>
                      {percent !== null && isBusy && <span className="text-[11px] font-medium text-accent">{percent}%</span>}
                    </div>

                    <div className={cn('relative overflow-hidden rounded-xl border bg-black/30', chosen ? 'border-success/60 ring-1 ring-success/40' : 'border-border/70')}>
                      <div className="aspect-[9/16] w-full max-h-[520px] mx-auto">
                        {resultImage?.url ? (
                          <img src={resultImage.url} alt={`Ảnh Flow cảnh ${scene.idx}`} className="h-full w-full object-contain bg-black/40" loading="lazy" />
                        ) : (
                          <div className="flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-2 text-faint">
                            {isBusy ? (
                              <>
                                <Loader2 className="h-6 w-6 animate-spin text-accent" />
                                <span className="text-[11px] text-muted">{statusText}</span>
                                {percent !== null && <span className="text-[18px] font-semibold text-accent">{percent}%</span>}
                              </>
                            ) : (
                              <>
                                <ImageIcon className="h-6 w-6" />
                                <span className="text-[11px]">Chưa có ảnh</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>

                      {chosen && (
                        <div className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-success px-2 py-1 text-[10px] font-medium text-black">
                          <Check className="h-3 w-3" />
                          Đã chọn
                        </div>
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={RotateCcw}
                        disabled={busyScene !== null || runningAll || !resultImage?.url}
                        onClick={() => void rerunImage(scene.id, Math.max(0, resultIndex))}
                        title="Làm lại ảnh này (Flow sẽ dùng lại câu lệnh ở trên)."
                      >
                        Làm lại
                      </Button>
                      <Button
                        variant={chosen ? 'success' : 'primary'}
                        size="sm"
                        leftIcon={Check}
                        disabled={!resultImage?.url || chosen || isBusy}
                        onClick={() => void chooseImage(scene.id, Math.max(0, resultIndex))}
                        title="Chọn ảnh này làm ảnh chính thức của cảnh."
                      >
                        {chosen ? 'Đã chọn' : 'Chọn'}
                      </Button>
                      {resultImage?.url && (
                        <span className="text-[10.5px] text-faint">
                          {chosen ? `Đã chọn ảnh cho cảnh ${scene.idx}.` : 'Xem ảnh rồi bấm Chọn hoặc Làm lại.'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
