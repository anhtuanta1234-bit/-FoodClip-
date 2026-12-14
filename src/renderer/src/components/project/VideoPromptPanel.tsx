import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Film,
  Image as ImageIcon,
  Loader2,
  Play,
  RotateCcw,
  SkipForward,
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
import { GEMINI_VIDEO_COMMAND } from '@shared/constants'
import type { GeminiProgress, Project, Scene } from '@shared/types'

interface VideoPromptPanelProps {
  project: Project
  scenes: Scene[]
  onChanged: () => void
  onNext: () => void
}

/** Ảnh đang dùng của cảnh: ảnh đã xoá logo, nếu không có thì ảnh Flow đang chọn. */
function sceneImage(scene: Scene): string | null {
  if (scene.logoImageUrl) return scene.logoImageUrl
  const chosen = scene.flowImages.find((image) => image.chosen && image.url)
  if (chosen?.url) return chosen.url
  const first = scene.flowImages.find((image) => image.url)
  return first?.url ?? scene.productImageUrl ?? scene.thumbUrl
}

export function VideoPromptPanel({ project, scenes, onChanged, onNext }: VideoPromptPanelProps): JSX.Element {
  const settings = useSettings()
  const saveSettings = useSaveSettings()
  const [deleteTarget, setDeleteTarget] = useState<Scene | null>(null)
  const [running, setRunning] = useState(project.videoGemState === 'dang_chay')
  const [confirming, setConfirming] = useState(false)
  const [command, setCommand] = useState(GEMINI_VIDEO_COMMAND)
  const [progress, setProgress] = useState<GeminiProgress | null>(
    project.videoGemMessage
      ? {
          projectId: project.id,
          state: project.videoGemState,
          message: project.videoGemMessage,
          sceneIndex: 0,
          total: scenes.length,
          kind: 'video'
        }
      : null
  )

  useEffect(() => {
    const unsubscribe = api.videoPrompt.onProgress((next) => {
      if (next.projectId !== project.id) return
      setProgress(next)
      setRunning(next.state === 'dang_chay')
    })
    return unsubscribe
  }, [project.id])

  useEffect(() => {
    if (settings.data) setCommand(settings.data.geminiVideoCommand || GEMINI_VIDEO_COMMAND)
  }, [settings.data])

  const saveCommand = async (): Promise<void> => {
    const value = command.trim() || GEMINI_VIDEO_COMMAND
    setCommand(value)
    if (value === settings.data?.geminiVideoCommand) return
    try {
      await saveSettings.mutateAsync({ geminiVideoCommand: value })
    } catch (error) {
      toastStepError({ step: stepNo, projectId: project.id, error })
    }
  }

  const done = scenes.filter((scene) => (scene.promptVideo ?? '').trim().length > 0).length
  const ready = done > 0
  const sceneByNumber = useMemo(() => new Map(scenes.map((scene) => [scene.idx, scene])), [scenes])
  const stepNo = settings.data?.removeLogo ? 5 : 4

  const run = async (): Promise<void> => {
    setRunning(true)
    setProgress(null)
    try {
      const result = await api.videoPrompt.run(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: result.data.message })
      onChanged()
    } catch (error) {
      toastStepError({ step: stepNo, projectId: project.id, error })
    } finally {
      setRunning(false)
    }
  }

  const confirm = async (): Promise<void> => {
    setConfirming(true)
    try {
      const result = await api.videoPrompt.confirm(project.id)
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'success', message: 'Đã xác nhận prompt video. Chuyển sang bước tiếp theo.' })
      onChanged()
      onNext()
    } catch (error) {
      toastStepError({ step: stepNo, projectId: project.id, error })
    } finally {
      setConfirming(false)
    }
  }

  const stopAll = async (): Promise<void> => {
    try {
      const result = await api.gemini.stop(project.id, 'video')
      if (!result.ok) throw new Error(result.error.messageVi)
      toast({ kind: 'info', message: 'Đã dừng quá trình gửi prompt video lên Gem.' })
    } catch (error) {
      toastStepError({ step: stepNo, projectId: project.id, error: new Error(`Dừng prompt video: ${errorText(error)}`) })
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
      toastStepError({ step: stepNo, sceneIdx: scene.idx, projectId: project.id, error: new Error(`Xoá cảnh: ${errorText(error)}`) })
    }
  }

  const savePrompt = async (sceneId: string, prompt: string): Promise<void> => {
    try {
      const result = await api.scenes.saveVideoPrompt(sceneId, prompt.trim() || null)
      if (!result.ok) throw new Error(result.error.messageVi)
      onChanged()
    } catch (error) {
      toastStepError({
        step: stepNo,
        sceneIdx: scenes.find((scene) => scene.id === sceneId)?.idx ?? null,
        projectId: project.id,
        error
      })
    }
  }

  if (scenes.length === 0) {
    return (
      <EmptyState
        icon={Film}
        title="Chưa có cảnh để viết prompt video"
        body="Quay lại Bước 1 để lấy cảnh và làm xong các bước trước, sau đó mới chạy Gemini."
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
            title={`Tải toàn bộ ảnh đã chọn lên Gem đúng thứ tự cảnh, gửi “${command}” rồi đọc bảng trả về.`}
          >
            {running ? 'Gemini đang làm...' : done > 0 ? 'Chạy lại prompt video' : 'Chạy prompt video bằng Gemini'}
          </Button>
          {running && (
            <Button
              variant="outlineDanger"
              size="sm"
              leftIcon={Square}
              onClick={() => void stopAll()}
              title="Dừng toàn bộ quá trình prompt video."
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
            disabledHint="Chạy Gemini xong và kiểm tra prompt video từng cảnh trước khi xác nhận."
            title="Kiểm tra prompt video từng cảnh, sau đó xác nhận để sang bước tiếp theo."
          >
            Xác nhận và sang bước tiếp theo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={SkipForward}
            onClick={onNext}
            title="Sang bước sau khi bạn muốn tự xem trước."
          >
            Sang bước tiếp theo
          </Button>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Chip tone={done === scenes.length ? 'success' : 'accent'}>
              {done}/{scenes.length} cảnh có prompt video
            </Chip>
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
              placeholder={GEMINI_VIDEO_COMMAND}
              title="Câu lệnh FoodClip gửi kèm ảnh cho Gem ở bước prompt video."
            />
            <Button
              variant="ghost"
              size="sm"
              leftIcon={RotateCcw}
              onClick={() => {
                setCommand(GEMINI_VIDEO_COMMAND)
                void saveSettings.mutateAsync({ geminiVideoCommand: GEMINI_VIDEO_COMMAND })
              }}
              title="Trả câu lệnh về mặc định @prompt-video-review-thực."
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
          FoodClip tải ảnh cảnh 1 → n lên Gem theo đúng thứ tự, gửi đúng câu lệnh{' '}
          <span className="font-medium text-muted">{command || GEMINI_VIDEO_COMMAND}</span>, rồi ghép prompt video cho từng cảnh.
          Cửa sổ Chrome tự đóng khi xong để nhẹ máy.
        </div>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        {scenes.map((scene) => {
          const hasPrompt = (scene.promptVideo ?? '').trim().length > 0
          const image = sceneImage(scene)
          return (
            <div
              key={scene.id}
              className={cn(
                'scene-card card relative overflow-hidden transition-colors',
                hasPrompt ? 'border-success/25' : 'border-border'
              )}
            >
              <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[10.5px] font-medium text-accent">
                    Cảnh {scene.idx}
                  </span>
                  <span className="text-[11px] text-faint">
                    {scene.logoImageUrl
                      ? 'Dùng ảnh đã xoá logo'
                      : scene.gemImages.length > 0
                        ? `Đính ảnh ${scene.gemImages.map((value) => `#${value}`).join(' + ')}`
                        : 'Dùng ảnh Flow đang chọn'}
                  </span>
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
                <div className="flex w-[104px] shrink-0 flex-col gap-1.5">
                  {image ? (
                    <ZoomableImage
                      src={image}
                      alt={`Ảnh cảnh ${scene.idx}`}
                      className="aspect-[9/16] w-full"
                      imgClassName="aspect-[9/16] h-full w-full rounded-lg border border-border/70 bg-text/[0.03] object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[9/16] w-full items-center justify-center rounded-lg border border-dashed border-border/70 text-faint">
                      <ImageIcon className="h-4 w-4" />
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-1">
                    {scene.gemImages.map((imageNo, imageIndex) => {
                      const source = sceneByNumber.get(imageNo)
                      return source?.thumbUrl ? (
                        <img
                          key={`${imageNo}-${imageIndex}`}
                          src={source.thumbUrl}
                          alt={`Ảnh ${imageNo}`}
                          className="aspect-[9/16] w-full rounded border border-border/60 object-cover"
                          loading="lazy"
                        />
                      ) : null
                    })}
                  </div>
                </div>

                <div className="min-w-0 flex-1">
                  <Textarea
                    key={`${scene.id}:${scene.promptVideo ?? ''}`}
                    defaultValue={scene.promptVideo ?? ''}
                    onBlur={(event) => {
                      const value = event.target.value
                      if (value.trim() !== (scene.promptVideo ?? '').trim()) void savePrompt(scene.id, value)
                    }}
                    rows={7}
                    placeholder="Gemini sẽ viết prompt video cho cảnh này. Bạn có thể sửa tay rồi bấm ra ngoài để lưu."
                    title="Prompt video của cảnh. Sửa xong bấm ra ngoài để tự lưu."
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
