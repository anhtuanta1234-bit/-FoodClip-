import * as RadixTooltip from '@radix-ui/react-tooltip'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export function TooltipProvider({ children }: { children: ReactNode }): JSX.Element {
  return (
    <RadixTooltip.Provider delayDuration={250} skipDelayDuration={120}>
      {children}
    </RadixTooltip.Provider>
  )
}

interface TooltipProps {
  content: ReactNode
  children: ReactNode
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  className?: string
  disabled?: boolean
}

export function Tooltip({
  content,
  children,
  side = 'bottom',
  align = 'center',
  className,
  disabled = false
}: TooltipProps): JSX.Element {
  if (disabled || !content) return <>{children}</>
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          align={align}
          sideOffset={7}
          collisionPadding={10}
          className={cn(
            'z-[120] max-w-[280px] rounded-[9px] border border-border-strong bg-raised px-2.5 py-1.5 text-[12px] font-medium leading-snug text-text shadow-float',
            'popover-content select-none',
            className
          )}
        >
          {content}
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  )
}
