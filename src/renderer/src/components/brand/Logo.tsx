import { useId } from 'react'
import { cn } from '@/lib/cn'

interface LogoMarkProps {
  size?: number
  withText?: boolean
  className?: string
}

export function LogoMark({ size = 40, withText = false, className }: LogoMarkProps): JSX.Element {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradientId = `lg-${rawId}`
  const maskId = `lm-${rawId}`
  const showText = withText && size > 40
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn('shrink-0', className)}
      role="img"
      aria-label="Food Tool"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF7A1A" />
          <stop offset="1" stopColor="#FF3D6E" />
        </linearGradient>
        <mask id={maskId}>
          <rect x="0" y="0" width="64" height="64" fill="white" />
          <circle cx="46.5" cy="31.5" r="8.2" fill="black" />
        </mask>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${gradientId})`} />
      <path d="M22.5 18.6c0-1.5 1.6-2.4 2.9-1.7l19.3 11.2c1.3.8 1.3 2.6 0 3.4L25.4 42.7c-1.3.8-2.9-.1-2.9-1.7V18.6Z" fill="white" mask={`url(#${maskId})`} />
      <path d="M50.4 10.2c.4 2.4 1.2 3.2 3.6 3.6-2.4.4-3.2 1.2-3.6 3.6-.4-2.4-1.2-3.2-3.6-3.6 2.4-.4 3.2-1.2 3.6-3.6Z" fill="white" opacity=".92" />
      {showText && (
        <text
          x="32"
          y="58.5"
          textAnchor="middle"
          fill="white"
          fontSize="12.5"
          fontWeight="700"
          letterSpacing="-.4"
          fontFamily="'Be Vietnam Pro', Segoe UI, sans-serif"
        >
          food
        </text>
      )}
    </svg>
  )
}

interface LogoLockupProps {
  collapsed?: boolean
  className?: string
}

export function LogoLockup({ collapsed = false, className }: LogoLockupProps): JSX.Element {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <LogoMark size={34} />
      {!collapsed && (
        <span className="flex flex-col leading-none">
          <span className="text-[17px] tracking-[-0.02em]">
            <span className="text-gradient font-bold">food</span>{' '}
            <span className="font-medium text-text">tool</span>
          </span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.14em] text-faint">xưởng video</span>
        </span>
      )}
    </span>
  )
}
