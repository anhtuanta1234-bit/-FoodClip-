import {
  forwardRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes
} from 'react'
import * as RadixSwitch from '@radix-ui/react-switch'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  ListOrdered,
  Loader2,
  Minus,
  Plus,
  type LucideIcon
} from 'lucide-react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/cn'
import { Tooltip } from './Tooltip'

export function Spinner({ className }: { className?: string }): JSX.Element {
  return <Loader2 className={cn('h-4 w-4 animate-spin', className)} aria-hidden />
}

const buttonStyles = cva(
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold transition-all duration-150 ease-smooth disabled:cursor-not-allowed disabled:opacity-45',
  {
    variants: {
      variant: {
        primary:
          'bg-accent-gradient text-white shadow-[0_8px_24px_-12px_rgba(255,90,50,.85)] hover:-translate-y-px hover:brightness-110 active:translate-y-0 active:brightness-95',
        secondary:
          'border border-border-strong bg-white/[0.02] text-text hover:border-border-strong hover:bg-white/[0.055] active:bg-white/[0.03]',
        ghost: 'text-muted hover:bg-white/[0.055] hover:text-text active:bg-white/[0.03]',
        soft: 'bg-white/[0.065] text-text hover:bg-white/[0.10] active:bg-white/[0.05]',
        danger: 'bg-danger text-white hover:brightness-110 active:brightness-95',
        outlineDanger: 'border border-danger/40 bg-danger/[0.06] text-danger hover:bg-danger/[0.12]',
        success: 'border border-success/30 bg-success/[0.12] text-success hover:bg-success/[0.18]',
        accentSoft: 'border border-accent/30 bg-accent/[0.10] text-accent hover:bg-accent/[0.16]'
      },
      size: {
        xs: 'h-7 rounded-lg px-2 text-[11px]',
        sm: 'h-8 rounded-[9px] px-3 text-xs',
        md: 'h-10 px-4 text-[13px]',
        lg: 'h-12 rounded-[13px] px-5 text-[14px]',
        icon: 'h-9 w-9 p-0',
        iconSm: 'h-7 w-7 rounded-lg p-0'
      }
    },
    defaultVariants: { variant: 'secondary', size: 'md' }
  }
)

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {
  loading?: boolean
  disabledHint?: string
  leftIcon?: LucideIcon
  rightIcon?: LucideIcon
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, loading = false, disabledHint, leftIcon: LeftIcon, rightIcon: RightIcon, children, disabled, ...props },
  ref
) {
  const button = (
    <button
      ref={ref}
      type={props.type ?? 'button'}
      className={cn(buttonStyles({ variant, size }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Spinner /> : LeftIcon ? <LeftIcon className={cn(size === 'lg' ? 'h-[18px] w-[18px]' : 'h-4 w-4')} aria-hidden /> : null}
      {children}
      {RightIcon && !loading ? <RightIcon className="h-4 w-4" aria-hidden /> : null}
    </button>
  )

  if (disabled && disabledHint) {
    return (
      <Tooltip content={disabledHint}>
        <span className="inline-flex" tabIndex={0} aria-label={disabledHint}>
          {button}
        </span>
      </Tooltip>
    )
  }
  return button
})

export interface IconButtonProps extends Omit<ButtonProps, 'children'> {
  icon: LucideIcon
  label: string
  side?: 'top' | 'right' | 'bottom' | 'left'
}

export function IconButton({ icon: Icon, label, side = 'bottom', className, variant = 'ghost', size = 'icon', ...props }: IconButtonProps): JSX.Element {
  return (
    <Tooltip content={label} side={side}>
      <button
        type="button"
        aria-label={label}
        className={cn(buttonStyles({ variant, size }), className)}
        {...props}
      >
        <Icon className="h-[17px] w-[17px]" aria-hidden />
      </button>
    </Tooltip>
  )
}

export function FieldLabel({
  children,
  required,
  hint,
  htmlFor
}: {
  children: ReactNode
  required?: boolean
  hint?: ReactNode
  htmlFor?: string
}): JSX.Element {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-3">
      <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
        {children}
        {required && (
          <span className="rounded-full border border-accent/35 bg-accent/[0.10] px-1.5 py-px text-[9.5px] font-semibold uppercase tracking-wide text-accent">
            bắt buộc
          </span>
        )}
      </label>
      {hint && <span className="text-[11px] text-faint">{hint}</span>}
    </div>
  )
}

const controlBase =
  'w-full rounded-control border bg-input text-[13px] text-text transition-all duration-150 placeholder:text-faint hover:border-border-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-55'

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean
  leading?: ReactNode
  trailing?: ReactNode
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, invalid, leading, trailing, ...props },
  ref
) {
  return (
    <div className="relative flex items-center">
      {leading && <span className="pointer-events-none absolute left-3 flex text-faint">{leading}</span>}
      <input
        ref={ref}
        className={cn(
          controlBase,
          'h-10 px-3',
          leading && 'pl-9',
          trailing && 'pr-9',
          invalid ? 'border-danger/60 focus:border-danger focus:ring-danger/15' : 'border-border',
          className
        )}
        aria-invalid={invalid || undefined}
        {...props}
      />
      {trailing && <span className="absolute right-3 flex text-faint">{trailing}</span>}
    </div>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ className, invalid, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(controlBase, 'min-h-[88px] resize-y px-3 py-2.5 leading-relaxed', invalid ? 'border-danger/60' : 'border-border', className)}
        aria-invalid={invalid || undefined}
        {...props}
      />
    )
  }
)

export interface NumberInputProps {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  unit?: string
  suffix?: string
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

export function NumberInput({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  unit,
  suffix,
  disabled,
  className,
  'aria-label': ariaLabel
}: NumberInputProps): JSX.Element {
  const clamp = (next: number): number => Math.min(max, Math.max(min, next))
  const commit = (next: number): void => {
    if (Number.isFinite(next)) onChange(clamp(next))
  }
  return (
    <div
      className={cn(
        'inline-flex h-10 items-center overflow-hidden rounded-control border border-border bg-input transition-colors hover:border-border-strong focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15',
        disabled && 'opacity-55',
        className
      )}
    >
      <button
        type="button"
        className="flex h-full w-8 items-center justify-center text-muted transition-colors hover:bg-white/[0.06] hover:text-text disabled:opacity-40"
        onClick={() => commit(value - step)}
        disabled={disabled || value <= min}
        aria-label="Giảm"
        tabIndex={-1}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="number"
        aria-label={ariaLabel}
        className="h-full w-14 min-w-0 bg-transparent text-center text-[13px] font-medium text-text outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        value={value}
        min={Number.isFinite(min) ? min : undefined}
        max={Number.isFinite(max) ? max : undefined}
        step={step}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (event.target.value !== '' && Number.isFinite(next)) onChange(next)
        }}
        onBlur={() => commit(value)}
      />
      <button
        type="button"
        className="flex h-full w-8 items-center justify-center text-muted transition-colors hover:bg-white/[0.06] hover:text-text disabled:opacity-40"
        onClick={() => commit(value + step)}
        disabled={disabled || value >= max}
        aria-label="Tăng"
        tabIndex={-1}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      {(unit || suffix) && <span className="pr-2.5 text-[11px] font-medium text-faint">{unit ?? suffix}</span>}
    </div>
  )
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean
}

export function Select({ className, invalid, children, ...props }: SelectProps): JSX.Element {
  return (
    <div className="relative">
      <select
        className={cn(
          controlBase,
          'h-10 appearance-none pl-3 pr-9',
          invalid ? 'border-danger/60' : 'border-border',
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
    </div>
  )
}

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  label
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
  label?: string
}): JSX.Element {
  return (
    <RadixSwitch.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      aria-label={label}
      className={cn(
        'relative h-6 w-11 shrink-0 rounded-full border border-border bg-white/[0.08] transition-colors duration-150 data-[state=checked]:border-transparent data-[state=checked]:bg-accent-gradient disabled:opacity-45'
      )}
    >
      <RadixSwitch.Thumb className="block h-[18px] w-[18px] translate-x-[3px] rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-[22px]" />
    </RadixSwitch.Root>
  )
}

export function SwitchRow({
  checked,
  onCheckedChange,
  title,
  description,
  disabled
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  title: string
  description?: string
  disabled?: boolean
}): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-text">{title}</div>
        {description && <div className="mt-0.5 text-[12px] leading-relaxed text-muted">{description}</div>}
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} label={title} />
    </div>
  )
}

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info' | 'violet'

const chipTones: Record<Tone, string> = {
  neutral: 'bg-white/[0.06] text-muted border-white/[0.07]',
  accent: 'bg-accent/[0.12] text-[#FF9B57] border-accent/25',
  success: 'bg-success/[0.13] text-[#4ADE80] border-success/25',
  warning: 'bg-warning/[0.13] text-[#FBBF24] border-warning/25',
  danger: 'bg-danger/[0.13] text-[#F87171] border-danger/25',
  info: 'bg-info/[0.13] text-[#67D3F9] border-info/25',
  violet: 'bg-[#A78BFA]/[0.13] text-[#C4B5FD] border-[#A78BFA]/25'
}

export function Chip({
  children,
  tone = 'neutral',
  className,
  icon: Icon
}: {
  children: ReactNode
  tone?: Tone
  className?: string
  icon?: LucideIcon
}): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[11px] font-medium leading-4',
        chipTones[tone],
        className
      )}
    >
      {Icon && <Icon className="h-3 w-3" aria-hidden />}
      {children}
    </span>
  )
}

export type SceneStatus = 'cho' | 'xep_hang' | 'dang_chay' | 'xong' | 'loi'

const statusMap: Record<SceneStatus, { label: string; tone: Tone; icon: LucideIcon; pulse?: boolean }> = {
  cho: { label: 'Chờ', tone: 'neutral', icon: Clock3 },
  xep_hang: { label: 'Xếp hàng', tone: 'warning', icon: ListOrdered },
  dang_chay: { label: 'Đang chạy', tone: 'info', icon: Loader2, pulse: true },
  xong: { label: 'Xong', tone: 'success', icon: CheckCircle2 },
  loi: { label: 'Lỗi', tone: 'danger', icon: AlertCircle }
}

export function StatusChip({ status, label }: { status: SceneStatus; label?: string }): JSX.Element {
  const info = statusMap[status]
  const Icon = info.icon
  return (
    <Chip tone={info.tone} className={info.pulse ? 'blink-dot' : undefined} icon={status === 'dang_chay' ? undefined : Icon}>
      {status === 'dang_chay' && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {label ?? info.label}
    </Chip>
  )
}

export function Dot({ tone = 'neutral', pulse = false }: { tone?: Tone; pulse?: boolean }): JSX.Element {
  const colors: Record<Tone, string> = {
    neutral: 'bg-faint',
    accent: 'bg-accent',
    success: 'bg-success',
    warning: 'bg-warning',
    danger: 'bg-danger',
    info: 'bg-info',
    violet: 'bg-[#A78BFA]'
  }
  return <span className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', colors[tone], pulse && 'blink-dot')} />
}

export function ProgressBar({
  value,
  className,
  indeterminate = false
}: {
  value: number
  className?: string
  indeterminate?: boolean
}): JSX.Element {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className={cn('relative h-2 w-full overflow-hidden rounded-full bg-white/[0.07]', className)}>
      <div
        className="h-full rounded-full bg-accent-gradient transition-[width] duration-300 ease-smooth"
        style={{ width: `${clamped}%` }}
      />
      {indeterminate && <div className="absolute inset-0 animate-pulse bg-accent-gradient opacity-50" />}
    </div>
  )
}

export function ProgressRing({
  value,
  size = 40,
  stroke = 3,
  showLabel = true
}: {
  value: number
  size?: number
  stroke?: number
  showLabel?: boolean
}): JSX.Element {
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,.09)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#ring-gradient)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          className="transition-[stroke-dashoffset] duration-300"
        />
        <defs>
          <linearGradient id="ring-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FF7A1A" />
            <stop offset="100%" stopColor="#FF3D6E" />
          </linearGradient>
        </defs>
      </svg>
      {showLabel && <span className="absolute text-[10px] font-semibold text-text">{Math.round(clamped)}%</span>}
    </div>
  )
}

export function Skeleton({ className }: { className?: string }): JSX.Element {
  return <div className={cn('animate-pulse rounded-lg bg-white/[0.06]', className)} />
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  compact = false,
  className
}: {
  icon: LucideIcon
  title: string
  body?: string
  action?: ReactNode
  compact?: boolean
  className?: string
}): JSX.Element {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', compact ? 'py-6' : 'py-12', className)}>
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-white/[0.025]">
        <Icon className="h-6 w-6 text-faint" strokeWidth={1.6} aria-hidden />
      </div>
      <h3 className="text-[15px] font-semibold text-text">{title}</h3>
      {body && <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Kbd({ children }: { children: ReactNode }): JSX.Element {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border-strong bg-white/[0.04] px-1.5 font-sans text-[10px] font-semibold text-muted">
      {children}
    </kbd>
  )
}

export function CheckLine({ done, children }: { done?: boolean; children: ReactNode }): JSX.Element {
  return (
    <div className="flex items-start gap-2.5 text-[12.5px] leading-relaxed">
      <span
        className={cn(
          'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
          done ? 'border-success/40 bg-success/15 text-success' : 'border-border-strong text-faint'
        )}
      >
        {done ? <Check className="h-2.5 w-2.5" /> : <span className="h-1 w-1 rounded-full bg-current" />}
      </span>
      <span className={done ? 'text-muted' : 'text-text'}>{children}</span>
    </div>
  )
}
