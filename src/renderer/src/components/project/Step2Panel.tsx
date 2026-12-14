import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Square,
  Trash2,
  XCircle
} from 'lucide-react'
import { Button, Chip, EmptyState, FieldLabel, Input, ProgressBar, Textarea } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { ZoomableImage } from '@/components/ui/ImageViewer'
import { api, errorText } from '@/lib/bridge'
import { toast, toastStepError } from '@/stores/ui'
import { cn } from '@/lib/cn'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import type { GeminiProgress, Project, Scene } from '@shared/types'
import { GEMINI_IMAGE_COMMAND } from '@shared/constants'

interface Step2PanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

export function Step2Panel({ project, scenes, onChanged, onNext }: Step2PanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const [running, setRunning] = useState(project.gemState === 'dang_chay')
  const [confirming, setConfirming] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Scene | null>(null)
  const [command, setCommand] = useState(GEMINI_IMAGE_COMMAND)
  const [progress, setProgress] = useState<GeminiProgress | null>(
    project.gemMessage
      ? {
          projectId: project.id,
          state: project.gemState,
          message: project.gemMessage,
          sceneIndex: 0,
          total: scenes.length
        }
      : null
  )

  useEffect(() => {
    const unsubscribe = api.gemini.onProgress((next) => {
      if (next.projectId !== project.id) return
      setProgress(next)
      setRunning(next.state === 'dang_chay')
    })
    return unsubscribe
  }, [project.id])

  useEffect(() => {
    if (settings.data) {
      setCommand(settings.data.geminiImageCommand || GEMINI_IMAGE_COMMAND)
    }
  }, [settings.data])

  const saveCommand = async (): Promise<void> => {
    const value = command.trim() || GEMINI_IMAGE_COMMAND
    setCommand(value)
    if (value === settings.data?.geminiImageCommand) return
    try {
      await saveSettings.mutateAsync({ geminiImageCommand: value })
    } catch (error) {
      toastStepError({ step: 2, projectId: project.id, error })
    }
  }

  const done = scenes.filter((scene) => (scene.gemPrompt ?? '').trim().length > 0).length
  const withImages = scenes.filter((scene) => scene.gemImages.length > 0).length
  const ready = done > 0
  const sceneByNumber = useMemo(() => new Map(scenes.map((scene) => [scene.idx, scene])), [scenes])

  const run = async (): Promise<void> => {
    setRunning(true)
    setProgress(null)
    try {
      const result = await api.gemini.run(project.id, project.templateId)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: result.data.message })
      onChanged()
    } catch (error) {
      toastStepError({ step: 2, projectId: project.id, error, detail: 'Xem tiến độ và lỗi ngay ở khung tiến độ phía trên.' })
    } finally {
      setRunning(false)
    }
  }

  const confirm = async (): Promise<void> => {
    setConfirming(true)
    try {
      const result = await api.gemini.confirm(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'Đã xác nhận prompt Bước 2. Chuyển sang Bước 3.' })
      onChanged()
      onNext()
    } catch (error) {
      toastStepError({ step: 2, projectId: project.id, error })
    } finally {
      setConfirming(false)
    }
  }

  const stopAll = async (): Promise<void> => {
    try {
      const result = await api.gemini.stop(project.id, 'image')
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng quá trình đưa ảnh lên Gem.' })
    } catch (error) {
      toastStepError({ step: 2, projectId: project.id, error: new Error(`Dừng Bước 2: ${errorText(error)}`) })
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
      toastStepError({ step: 2, sceneIdx: scene.idx, projectId: project.id, error: new Error(`Xoá cảnh: ${errorText(error)}`) })
    }
  }

  const savePrompt = async (sceneId: string, prompt: string): Promise<void> => {
    try {
      const result = await api.scenes.saveGemPrompt(sceneId, prompt.trim() || null)
      if (!result.ok) throw new Error(result.error.messageVi)
      onChanged()
    } catch (error) {
      toastStepError({
        step: 2,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error
      })
    }
  }

  if (scenes.length === 0) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Chưa có cảnh để viết prompt"
        body="Quay lại Bước 1 để lấy cảnh trước, sau đó mới chạy Gemini."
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
            leftIcon={running ? Loader2 : Play}
            loading={running}
            onClick={() => void run()}
            title={`Tải toàn bộ ảnh cảnh lên Gem theo đúng thứ tự, gửi “${command}” rồi đọc bảng Gem trả về.`}
          >
            {running ? 'Gemini đang làm...' : done > 0 ? 'Lấy lại prompt' : 'Chạy Bước 2 bằng Gemini'}
          </Button>
          {running && (
            <Button
              variant="outlineDanger"
              size="sm"
              leftIcon={Square}
              onClick={() => void stopAll()}
              title="Dừng toàn bộ quá trình đưa ảnh lên Gem."
            >
              Dừng tất cả
            </Button>
          )}
          <Button
            variant={ready ? 'success' : 'secondary'}
            size="sm"
            leftIcon={CheckCircle2}
            disabled={!ready || running}
            loading={confirming}
            onClick={() => void confirm()}
            disabledHint="Chạy Gemini xong và kiểm tra prompt từng cảnh trước khi xác nhận."
            title="Kiểm tra prompt và ảnh đính kèm, sau đó xác nhận để sang Bước 3."
          >
            Xác nhận và sang Bước 3
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={SkipForward}
            onClick={onNext}
            title="Sang Bước 3 khi bạn muốn tự xem trước."
          >
            Sang Bước 3
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Chip tone={done === scenes.length ? 'success' : 'accent'}>
              {done}/{scenes.length} cảnh có prompt
            </Chip>
            <Chip tone="neutral">{withImages} cảnh có ảnh đính kèm</Chip>
            {project.templateId && <Chip tone="neutral">Kỹ năng đã chọn</Chip>}
          </div>
        </div>

        <div className="mt-3 border-t border-border/60 pt-3">
          <FieldLabel hint="lưu ngay khi bấm ra ngoài">Câu lệnh gửi Gem</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              onBlur={() => void saveCommand()}
              className="min-w-[260px] flex-1"
              placeholder={GEMINI_IMAGE_COMMAND}
              title="Câu lệnh FoodClip gửi kèm ảnh cảnh cho Gem ở bước này."
            />
            <Button
              variant="ghost"
              size="sm"
              leftIcon={RotateCcw}
              onClick={() => {
                setCommand(GEMINI_IMAGE_COMMAND)
                void saveSettings.mutateAsync({ geminiImageCommand: GEMINI_IMAGE_COMMAND })
              }}
              title="Trả câu lệnh về mặc định @nano-banana-doi-boi-canh-san-pham."
            >
              Câu lệnh chuẩn
            </Button>
          </div>
        </div>

        <div className="mt-3">
          <ProgressBar value={Math.round((done / Math.max(1, scenes.length)) * 100)} />
        </div>

        {progress && (
          <div
            className={cn(
              'mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[11.5px] leading-relaxed',
              progress.state === 'loi'
                ? 'border-danger/30 bg-danger/[0.07] text-danger'
                : progress.state === 'cho_xac_nhan' || progress.state === 'xong'
                  ? 'border-success/30 bg-success/[0.07] text-success'
                  : 'border-border/70 bg-text/[0.02] text-muted'
            )}
          >
            {progress.state === 'loi' ? (
              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : progress.state === 'cho_xac_nhan' || progress.state === 'xong' ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
            )}
            <span>{progress.message}</span>
          </div>
        )}

        <div className="mt-2.5 text-[10.5px] leading-relaxed text-faint">
          FoodClip tải ảnh cảnh 1 → n lên Gem đúng thứ tự trái sang phải, gửi đúng câu lệnh{' '}
          <span className="font-medium text-muted">{command || GEMINI_IMAGE_COMMAND}</span>, rồi ghép lại prompt và ảnh đính kèm
          cho từng cảnh. Cửa sổ Chrome tự đóng khi xong để nhẹ máy.
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {scenes.map((scene) => {
          const hasPrompt = (scene.gemPrompt ?? '').trim().length > 0
          // Hiển thị đúng danh sách "Đính kèm" Gem trả về: đúng số, đúng thứ tự trái → phải,
          // giữ cả ảnh lặp (ví dụ "ảnh 2 + ảnh 2"). Không tự thêm/bớt ảnh.
          const imageNumbers = scene.gemImages
          const hasGemImages = imageNumbers.length > 0
          // Chưa chạy Gemini thì vẫn hiện ảnh gốc của cảnh (ảnh đã lấy ở Bước 1)
          // để ảnh không bị mất khi sang Bước 2.
          const previewNumbers = hasGemImages ? imageNumbers : [scene.idx]
          return (
            <div
              key={scene.id}
              className={cn(
                'scene-card card relative overflow-hidden transition-colors',
                hasPrompt ? 'border-success/25' : 'border-border'
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
                      Cảnh {scene.idx}
                    </span>
                    {scene.gemName ? (
                      <span className="break-words text-[11px] font-medium leading-snug text-text/90" title={scene.gemName}>
                        {scene.gemName}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-faint">
                    {scene.gemAngle ? <span>Góc máy: {scene.gemAngle}</span> : null}
                    <span>
                      {hasGemImages
                        ? `Đính ảnh: ${imageNumbers.map((n) => `ảnh ${n}`).join(' + ')}`
                        : 'Chưa có đính kèm từ Gem — đang hiện ảnh gốc của cảnh'}
                    </span>
                  </div>
                </div>
                {hasPrompt ? (
                  <Chip tone="success" icon={CheckCircle2}>
                    Đã có prompt
                  </Chip>
                ) : (
                  <Chip tone="warning">Chưa có prompt</Chip>
                )}
              </div>

              <div className="flex gap-3 px-3 py-3">
                <div className="flex w-[176px] shrink-0 flex-col gap-1.5">
                  <div className="text-[10.5px] font-medium text-accent">
                    {hasGemImages ? `Ảnh ${imageNumbers.join(' + ')}` : 'Ảnh gốc'}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {previewNumbers.map((imageNo, imageIndex) => {
                      const source = sceneByNumber.get(imageNo)
                      return (
                        <figure key={`${imageNo}-${imageIndex}`} className="w-[82px]">
                          {source?.thumbUrl ? (
                            <ZoomableImage
                              src={source.thumbUrl}
                              alt={`Ảnh ${imageNo}`}
                              className="aspect-[9/16] w-full"
                              imgClassName="aspect-[9/16] h-full w-full rounded-md border border-border/60 bg-text/[0.03] object-cover"
                            />
                          ) : (
                            <div className="flex aspect-[9/16] w-full items-center justify-center rounded-md border border-dashed border-border/70 text-faint">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}
                          <figcaption className="mt-0.5 text-center text-[10px] text-faint">
                            {hasGemImages ? `ảnh ${imageNo}` : 'ảnh gốc'}
                          </figcaption>
                        </figure>
                      )
                    })}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-faint">Prompt (nguyên văn từ Gem)</span>
                    <button
                      type="button"
                      className="rounded-md border border-border/70 px-2 py-0.5 text-[10px] text-muted hover:bg-text/[0.04]"
                      title="Sao chép prompt cảnh này"
                      onClick={() => {
                        const text = (scene.gemPrompt ?? '').trim()
                        if (!text) {
                          toast({ kind: 'warning', message: `Cảnh ${scene.idx} chưa có prompt để sao chép.` })
                          return
                        }
                        void navigator.clipboard.writeText(text).then(() => {
                          toast({ kind: 'success', message: `Đã sao chép prompt cảnh ${scene.idx}.` })
                        })
                      }}
                    >
                      Sao chép
                    </button>
                  </div>
                  <Textarea
                    key={`${scene.id}:${scene.gemPrompt ?? ''}`}
                    defaultValue={scene.gemPrompt ?? ''}
                    onBlur={(event) => {
                      const value = event.target.value
                      if (value.trim() !== (scene.gemPrompt ?? '').trim()) void savePrompt(scene.id, value)
                    }}
                    rows={7}
                    placeholder="Gemini sẽ viết prompt ảnh cho cảnh này. Bạn có thể sửa tay rồi bấm ra ngoài để lưu."
                    title="Prompt ảnh của cảnh. Sửa xong bấm ra ngoài để tự lưu."
                  />
                  <div className="mt-1 text-[10px] text-faint">Sửa xong bấm ra ngoài để tự lưu.</div>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Xoá cảnh ${scene.idx}`}
                title="Xoá cảnh này khỏi dự án"
                onClick={() => setDeleteTarget(scene)}
                className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-card/90 text-danger transition-colors hover:bg-danger/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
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
