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
  if (scene.flowStatus === 'dang_chay') return <Chip tone="accent" icon={Loader2}>Äang táº¡o</Chip>
  if (scene.flowStatus === 'xong') return <Chip tone="success" icon={CheckCircle2}>ÄÃ£ xong</Chip>
  if (scene.flowStatus === 'loi') return <Chip tone="danger" icon={XCircle}>Lá»—i</Chip>
  return <Chip tone="neutral">ChÆ°a cháº¡y</Chip>
}

function sceneRefImages(scene: Scene, allScenes: Scene[]): { src: string; label: string }[] {
  const byIdx = new Map(allScenes.map((s) => [s.idx, s]))
  const refs = (scene.gemImages ?? [])
    .map((n) => {
      const s = byIdx.get(n)
      const src = s?.thumbUrl ?? null
      return src ? { src, label: `áº¢nh ${n}` } : null
    })
    .filter((x): x is { src: string; label: string } => Boolean(x))
  if (refs.length > 0) return refs
  if (scene.thumbUrl) return [{ src: scene.thumbUrl, label: `Cáº£nh ${scene.idx}` }]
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
      toast({ kind: 'success', message: `ÄÃ£ táº¡o áº£nh cho cáº£nh nÃ y.` })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
    } finally {
      setBusyScene(null)
    }
  }

  const rerunImage = async (sceneId: string, imageIndex: number): Promise<void> => {
    setBusyScene(sceneId)
    try {
      const result = await api.flow.run({ projectId: project.id, sceneId, rerun: true, imageIndex })
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'ÄÃ£ lÃ m láº¡i áº£nh.' })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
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
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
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
        message: `ÄÃ£ táº¡o áº£nh ${done} cáº£nh${failed > 0 ? `, ${failed} cáº£nh lá»—i` : ''}.`
      })
      refresh()
    } catch (error) {
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
    } finally {
      setRunningAll(false)
    }
  }

  const closeChrome = async (): Promise<void> => {
    try {
      await api.flow.close()
      toast({ kind: 'info', message: 'ÄÃ£ Ä‘Ã³ng cÃ¡c tab Flow Ä‘á»ƒ nháº£ mÃ¡y.' })
    } catch (error) {
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
    }
  }

  const confirm = async (): Promise<void> => {
    setConfirming(true)
    try {
      const result = await api.flow.confirm(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'ÄÃ£ xÃ¡c nháº­n áº£nh BÆ°á»›c 3. Chuyá»ƒn sang bÆ°á»›c tiáº¿p theo.' })
      refresh()
      onNext()
    } catch (error) {
      toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
    } finally {
      setConfirming(false)
    }
  }

  const logo = settings.data
  const saveLogo = (patch: Partial<AppSettings>): void => {
    saveSettings.mutate(patch, {
      onError: (error) => toast({ kind: 'error', message: `BÆ°á»›c 3: ${errorText(error)}` })
    })
  }
  const toggleLogo = (value: boolean): void => {
    saveLogo({ removeLogo: value })
    toast({
      kind: 'info',
      message: value ? 'ÄÃ£ báº­t xÃ³a logo' : 'ÄÃ£ táº¯t xÃ³a logo',
      detail: value ? 'Quy trÃ¬nh cÃ³ thÃªm bÆ°á»›c XÃ³a logo ngay sau bÆ°á»›c nÃ y.' : 'Quy trÃ¬nh trá»Ÿ láº¡i 7 bÆ°á»›c.'
    })
  }

  if (scenes.length === 0) {
    return <EmptyState icon={ImageIcon} title="ChÆ°a cÃ³ cáº£nh Ä‘á»ƒ táº¡o áº£nh" body="Quay láº¡i BÆ°á»›c 1 Ä‘á»ƒ láº¥y cáº£nh vÃ  BÆ°á»›c 2 Ä‘á»ƒ láº¥y prompt trÆ°á»›c." />
  }

  return (
    <div className="space-y-3">
      {/* 2 khung Ä‘áº§u náº±m ngang */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="sm"
              leftIcon={runningAll ? Loader2 : Play}
              loading={runningAll}
              onClick={() => void runAll()}
              title="Cháº¡y Flow láº§n lÆ°á»£t cho cÃ¡c cáº£nh chÆ°a xong."
            >
              {runningAll ? 'Flow Ä‘ang cháº¡y...' : 'Cháº¡y táº¥t cáº£ báº±ng Flow'}
            </Button>
            <Button
              variant={canConfirm ? 'success' : 'secondary'}
              size="sm"
              leftIcon={CheckCircle2}
              disabled={!canConfirm}
              loading={confirming}
              onClick={() => void confirm()}
              disabledHint="Cáº§n Ã­t nháº¥t má»™t cáº£nh táº¡o áº£nh xong vÃ  khÃ´ng cÃ²n cáº£nh Ä‘ang cháº¡y."
              title="XÃ¡c nháº­n áº£nh Ä‘Ã£ chá»n rá»“i sang bÆ°á»›c tiáº¿p theo."
            >
              XÃ¡c nháº­n & sang bÆ°á»›c tiáº¿p theo
            </Button>
            <Button variant="ghost" size="sm" leftIcon={Monitor} onClick={() => void closeChrome()} title="ÄÃ³ng cÃ¡c tab Google Flow Ä‘á»ƒ nháº£ RAM/CPU.">
              ÄÃ³ng Chrome Flow
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Chip tone={doneCount === scenes.length ? 'success' : 'accent'}>{doneCount}/{scenes.length} cáº£nh cÃ³ áº£nh</Chip>
            <Chip tone="neutral">Cháº¡y láº§n lÆ°á»£t tá»«ng cáº£nh</Chip>
          </div>
          <div className="mt-3">
            <ProgressBar value={Math.round((doneCount / Math.max(1, scenes.length)) * 100)} />
          </div>
          <div className="mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
            <div>
              <FieldLabel hint="6 Ä‘áº¿n 80">Cá»¡ cá» xÃ³a logo</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyBrush ?? 16}
                min={6}
                max={80}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyBrush: value })}
                aria-label="Cá»¡ cá» xÃ³a logo"
              />
            </div>
            <div className="text-[10.5px] leading-relaxed text-faint self-end pb-2">
              GÃµ sá»‘ trá»±c tiáº¿p Ä‘á»ƒ chá»‰nh thÃ´ng sá»‘.
            </div>
          </div>
        </div>

        <div className="card px-4 py-3.5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[12.5px] font-medium text-text">
                <ScanLine className="h-3.5 w-3.5 text-faint" />
                XÃ³a logo trÃªn áº£nh
              </div>
              <div className="mt-1 text-[11px] leading-relaxed text-muted">
                Báº­t Ä‘á»ƒ thÃªm bÆ°á»›c xÃ³a logo báº±ng Adobe Firefly sau bÆ°á»›c nÃ y. VÃ¹ng logo Ã¡p dá»¥ng chung cho má»i áº£nh.
              </div>
            </div>
            <Switch checked={logo?.removeLogo ?? false} onCheckedChange={toggleLogo} disabled={!logo} label="Báº­t xÃ³a logo" />
          </div>
          <div className={cn('mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2 lg:grid-cols-3', !logo?.removeLogo && 'opacity-50')}>
            <div>
              <FieldLabel hint="má»—i ngÃ y">LÆ°á»£t Firefly</FieldLabel>
              <NumberInput
                value={settings.data?.fireflyDailyLimit ?? 3}
                min={1}
                max={50}
                disabled={!settings.data?.removeLogo}
                onChange={(value) => saveSettings.mutate({ fireflyDailyLimit: value })}
                aria-label="Sá»‘ lÆ°á»£t Firefly má»—i ngÃ y"
              />
            </div>
            <div>
              <FieldLabel hint="% tá»« trÃ¡i">Toáº¡ Ä‘á»™ x</FieldLabel>
              <NumberInput value={logo?.fireflyLogoX ?? 80.1} min={0} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoX: value })} />
            </div>
            <div>
              <FieldLabel hint="% tá»« trÃªn xuá»‘ng">Toáº¡ Ä‘á»™ y</FieldLabel>
              <NumberInput value={logo?.fireflyLogoY ?? 88.9} min={0} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoY: value })} />
            </div>
            <div>
              <FieldLabel hint="% chiá»u rá»™ng áº£nh">Chiá»u rá»™ng vÃ¹ng</FieldLabel>
              <NumberInput value={logo?.fireflyLogoW ?? 6.8} min={0.5} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoW: value })} />
            </div>
            <div>
              <FieldLabel hint="% chiá»u cao áº£nh">Chiá»u cao vÃ¹ng</FieldLabel>
              <NumberInput value={logo?.fireflyLogoH ?? 3.8} min={0.5} max={100} step={0.1} suffix="%" disabled={!logo?.removeLogo} onChange={(value) => saveLogo({ fireflyLogoH: value })} />
            </div>
          </div>
          <div className="mt-2 text-[10.5px] leading-relaxed text-faint">
            Toáº¡ Ä‘á»™ tÃ­nh theo % áº£nh dá»c 9:16, gá»‘c lÃ  gÃ³c trÃªn-trÃ¡i.
          </div>
        </div>
      </div>

      {/* Khung cÃ¡c cáº£nh */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
          <div>
            <div className="text-[12px] font-medium text-text">CÃ¡c cáº£nh</div>
            <div className="mt-0.5 text-[10.5px] text-faint">BÃªn trÃ¡i lÃ  áº£nh gá»‘c cá»§a cáº£nh. BÃªn pháº£i lÃ  áº£nh Flow tráº£ vá».</div>
          </div>
          <Chip tone="neutral">{scenes.length} cáº£nh</Chip>
        </div>

        <div className="divide-y divide-border/60">
          {scenes.map((scene) => {
            const p = progress[scene.id]
            const isBusy = busyScene === scene.id || scene.flowStatus === 'dang_chay'
            const statusText = isBusy ? (p?.message || 'Äang xá»­ lÃ½...') : (scene.flowStatus === 'xong' ? 'ÄÃ£ táº¡o xong.' : scene.flowStatus === 'loi' ? (scene.flowNote || 'Lá»—i khi táº¡o áº£nh.') : 'ChÆ°a cháº¡y.')
            const refs = sceneRefImages(scene, scenes)
            const percent = p?.percent ?? null

            return (
              <div key={scene.id} className="px-4 py-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="rounded-md bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent shrink-0">Cáº£nh {scene.idx}</span>
                    {statusChip(scene)}
                    <span className="truncate text-[11px] text-muted" title={statusText}>{statusText}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    leftIcon={Play}
                    disabled={busyScene !== null || runningAll}
                    onClick={() => void runScene(scene.id)}
                    title="Cháº¡y Flow cho cáº£nh nÃ y."
                  >
                    Cháº¡y cáº£nh nÃ y
                  </Button>
                </div>

                <div className="grid gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
                  {/* BÃªn trÃ¡i: áº£nh gá»‘c / káº¿t há»£p */}
                  <div className="rounded-xl border border-border/70 bg-black/20 p-3">
                    <div className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-faint">
                      áº¢nh gá»‘c cáº£nh {scene.idx}
                    </div>
                    {refs.length === 0 ? (
                      <div className="aspect-[9/16] w-full overflow-hidden rounded-lg border border-border/70 bg-black/40 flex items-center justify-center text-faint">
                        <ImageIcon className="h-5 w-5" />
                      </div>
                    ) : refs.length === 1 ? (
                      <div className="overflow-hidden rounded-lg border border-border/70 bg-black/40">
                        <div className="aspect-[9/16] w-full flex items-center justify-center bg-black/50">
                          <img src={refs[0]!.src} alt={refs[0]!.label} className="max-h-full max-w-full object-contain" loading="lazy" />
                        </div>
                        <div className="px-1 py-1 text-center text-[10px] text-faint">{refs[0]!.label}</div>
                      </div>
                    ) : (
                      <div className="aspect-[9/16] w-full overflow-hidden rounded-lg border border-border/70 bg-black/30 p-1.5">
                        <div className="flex h-full flex-col">
                          <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-border/70 bg-black/50 flex items-center justify-center">
                            <img src={refs[0]!.src} alt={refs[0]!.label} className="max-h-full max-w-full object-contain" loading="lazy" />
                            <span className="absolute left-1 top-1 rounded bg-black/65 px-1 py-0.5 text-[9px] text-white">{refs[0]!.label}</span>
                          </div>
                          <div className="flex items-center justify-center py-1 shrink-0">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-accent/40 bg-accent/10 text-[12px] font-semibold text-accent">+</span>
                          </div>
                          <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-border/70 bg-black/50 flex items-center justify-center">
                            <img src={refs[1]!.src} alt={refs[1]!.label} className="max-h-full max-w-full object-contain" loading="lazy" />
                            <span className="absolute left-1 top-1 rounded bg-black/65 px-1 py-0.5 text-[9px] text-white">{refs[1]!.label}</span>
                          </div>
                        </div>
                      </div>
                    )}
                    {refs.length > 1 && (
                      <div className="mt-2 text-center text-[10px] text-faint">{refs.map((r) => r.label).join(' + ')}</div>
                    )}
                  </div>

                  {/* BÃªn pháº£i: áº£nh Flow tráº£ vá» (4 khung nhÆ° Flow) */}
                  <div className="rounded-xl border border-border/70 bg-text/[0.012] p-2.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <div className="text-[10px] font-medium uppercase tracking-[0.08em] text-faint">áº¢nh Flow tráº£ vá»</div>
                      {isBusy && <span className="text-[11px] font-medium text-accent">{percent !== null ? `${percent}%` : statusText}</span>}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {Array.from({ length: 4 }, (_, index) => {
                        const image = scene.flowImages[index] ?? null
                        const imgChosen = Boolean(image?.chosen)
                        const loading = !image?.url && isBusy
                        const imgPercent = image?.percent ?? (loading ? percent : null)
                        return (
                          <div key={index} className={cn('group relative overflow-hidden rounded-xl border bg-black/30', imgChosen ? 'border-success/60 ring-1 ring-success/40' : 'border-border/70')}>
                            <div className="aspect-[9/16] w-full">
                              {image?.url ? (
                                <img src={image.url} alt={`áº¢nh Flow ${index + 1} cáº£nh ${scene.idx}`} className="h-full w-full object-cover" loading="lazy" />
                              ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-faint">
                                  {loading ? (
                                    <>
                                      <Loader2 className="h-5 w-5 animate-spin text-accent" />
                                      <span className="text-[10.5px] text-muted">Äang táº¡o...</span>
                                      {imgPercent !== null && <span className="text-[12px] font-medium text-accent">{imgPercent}%</span>}
                                    </>
                                  ) : (
                                    <>
                                      <ImageIcon className="h-5 w-5" />
                                      <span className="text-[10.5px]">ChÆ°a cÃ³ áº£nh</span>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="pointer-events-none absolute left-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                              áº¢nh {index + 1}
                            </div>
                            {imgPercent !== null && !image?.url && (
                              <div className="pointer-events-none absolute right-1.5 top-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-medium text-white">
                                {imgPercent}%
                              </div>
                            )}
                            {imgChosen && (
                              <div className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded-md bg-success px-1.5 py-0.5 text-[9px] font-medium text-black">
                                <Check className="h-2.5 w-2.5" />
                                ÄÃ£ chá»n
                              </div>
                            )}

                            {image?.url && (
                              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 to-transparent px-1.5 pb-1.5 pt-6">
                                <Button
                                  variant={imgChosen ? 'soft' : 'primary'}
                                  size="xs"
                                  leftIcon={Check}
                                  disabled={imgChosen || isBusy}
                                  onClick={() => void chooseImage(scene.id, index)}
                                  title="Chá»n áº£nh nÃ y lÃ m áº£nh chÃ­nh thá»©c cá»§a cáº£nh."
                                >
                                  {imgChosen ? 'ÄÃ£ chá»n' : 'Chá»n'}
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  leftIcon={RotateCcw}
                                  disabled={busyScene !== null || runningAll}
                                  onClick={() => void rerunImage(scene.id, index)}
                                  title="LÃ m láº¡i áº£nh nÃ y."
                                >
                                  LÃ m láº¡i
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>

                    {isBusy && statusText && (
                      <div className="mt-2 flex items-center gap-2 rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2 text-[11px] text-muted">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                        <span className="truncate">{statusText}</span>
                      </div>
                    )}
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


