import { useId } from 'react'
import { cn } from '@/lib/cn'

interface LogoMarkProps {
  size?: number
  className?: string
}

export function LogoMark({ size = 40, className }: LogoMarkProps): JSX.Element {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const gradientId = `lg-${rawId}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn('shrink-0', className)}
      role="img"
      aria-label="FoodClip"
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FF8A1F" />
          <stop offset="1" stopColor="#FF3D6E" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${gradientId})`} />
      <path d="M16.5 35C16.5 24.5 23.4 18 32 18C40.6 18 47.5 24.5 47.5 35Z" fill="#FFF4E3" />
      <ellipse cx="26" cy="27" rx="1.5" ry="1.05" fill="#F2B57A" fillOpacity="0.85" />
      <ellipse cx="32" cy="24.8" rx="1.5" ry="1.05" fill="#F2B57A" fillOpacity="0.85" />
      <ellipse cx="38.4" cy="27.4" rx="1.5" ry="1.05" fill="#F2B57A" fillOpacity="0.85" />
      <ellipse cx="29" cy="30.5" rx="1.5" ry="1.05" fill="#F2B57A" fillOpacity="0.85" />
      <path d="M16 36Q20 33.5 24 35.75Q28 38 32 35.75Q36 33.5 40 35.75Q44 38 48 35.75L48 38.5Q44 40.5 40 38.5Q36 36.5 32 38.75Q28 41 24 38.75Q20 36.5 16 38.5Z" fill="#7BD88F" />
      <rect x="19.5" y="38.25" width="25" height="3.75" rx="1.2" fill="#FFC94D" />
      <rect x="18" y="42.5" width="28" height="5.75" rx="2.75" fill="#7A4327" />
      <path d="M18 48.75H46V50.25C46 53.29 43.54 55.75 40.5 55.75H23.5C20.46 55.75 18 53.29 18 50.25V48.75Z" fill="#FFF4E3" />
      <path d="M50.5 14.5C51.1 16.55 51.85 17.3 53.9 17.9C51.85 18.5 51.1 19.25 50.5 21.3C49.9 19.25 49.15 18.5 47.1 17.9C49.15 17.3 49.9 16.55 50.5 14.5Z" fill="white" fillOpacity="0.9" />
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
            <span className="text-gradient font-medium">Food</span>
            <span className="font-medium text-text">Clip</span>
          </span>
          <span className="mt-1 text-[9px] font-medium uppercase tracking-[0.14em] text-faint">xưởng video</span>
        </span>
      )}
    </span>
  )
}
