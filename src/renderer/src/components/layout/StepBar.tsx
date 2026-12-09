import { ArrowLeft, Check, Lock } from 'lucide-react'
import { cn } from '@/lib/cn'
import { STEPS } from '@shared/constants'
import type { StepMeta, StepStatus } from '@shared/types'
import { Tooltip } from '@/components/ui/Tooltip'

interface StepBarProps {
  current: number
  statuses: StepStatus[]
  onSelect: (step: number) => void
  onBack: () => void
  projectName: string
  /** Danh sách bước theo cài đặt xoá logo (7 hoặc 8 bước). */
  steps?: StepMeta[]
}

export function StepBar({ current, statuses, onSelect, onBack, projectName, steps = STEPS }: StepBarProps): JSX.Element {
  return (
    <div className="border-b border-border/70 bg-card/40">
      <div className="flex h-[58px] items-center gap-4 px-5">
        <button
          type="button"
          onClick={onBack}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-[12px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Trang chủ
        </button>
        <div className="h-5 w-px bg-border" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold text-text">{projectName}</div>
          <div className="text-[10.5px] text-faint">Quy trình {steps.length} bước · bấm vào bước để mở</div>
        </div>
      </div>

      <div className="flex items-center gap-1 overflow-x-auto px-4 pb-3">
        {steps.map((step, index) => {
          const status = statuses[index] ?? 0
          const done = status === 2
          const doing = step.id === current || status === 1
          const review = status === 3
          const locked = step.id > current + 1 && !done
          return (
            <div key={step.id} className="flex flex-1 items-center">
              <Tooltip
                content={
                  locked
                    ? 'Hoàn thành bước trước để mở khoá'
                    : step.name
                }
                side="bottom"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!locked) onSelect(step.id)
                  }}
                  disabled={locked}
                  className={cn(
                    'group flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[9px] border px-2.5 text-left transition-colors duration-150',
                    doing
                      ? 'border-accent/40 bg-accent/[0.09] text-text'
                      : done
                        ? 'border-success/25 bg-success/[0.07] text-text hover:bg-success/[0.1]'
                        : review
                          ? 'border-warning/30 bg-warning/[0.07] text-text'
                          : locked
                            ? 'cursor-not-allowed border-transparent bg-white/[0.015] text-faint'
                            : 'border-transparent bg-white/[0.03] text-muted hover:bg-white/[0.055] hover:text-text'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold',
                      doing
                        ? 'bg-accent-gradient text-white'
                        : done
                          ? 'bg-success/20 text-success'
                          : review
                            ? 'bg-warning/20 text-warning'
                            : 'bg-white/[0.07] text-faint'
                    )}
                  >
                    {done ? <Check className="h-3 w-3" /> : locked ? <Lock className="h-2.5 w-2.5" /> : step.id}
                  </span>
                  <span className="truncate text-[11.5px] font-medium">{step.short}</span>
                </button>
              </Tooltip>
              {index < steps.length - 1 && (
                <span className={cn('mx-0.5 h-px w-2 shrink-0', done ? 'bg-success/40' : 'bg-border')} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
