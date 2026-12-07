import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react'
import { Loader2, RefreshCw } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { TitleBar } from '@/components/layout/TitleBar'
import { Sidebar } from '@/components/layout/Sidebar'
import { TopBar } from '@/components/layout/TopBar'
import { CommandPalette } from '@/components/CommandPalette'
import { ContextMenu } from '@/components/ContextMenu'
import { Toasts } from '@/components/ui/Toasts'
import { TooltipProvider } from '@/components/ui/Tooltip'
import { HomePage } from '@/pages/HomePage'
import { ProjectPage } from '@/pages/ProjectPage'
import { SkillsPage } from '@/pages/SkillsPage'
import { AccountsPage } from '@/pages/AccountsPage'
import { GuidePage } from '@/pages/GuidePage'
import { SettingsPage } from '@/pages/SettingsPage'
import { DiagnosticsPage } from '@/pages/DiagnosticsPage'
import { OnboardingPage } from '@/pages/OnboardingPage'
import { useOnboarding } from '@/hooks/useData'
import { useTickStore } from '@/stores/tick'
import { useUi } from '@/stores/ui'
import { api } from '@/lib/bridge'
import { Button } from '@/components/ui/primitives'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Food Tool renderer error', error, info)
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-app px-8 text-center">
          <div className="text-[16px] font-semibold text-text">Giao diện gặp lỗi</div>
          <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
            Có gì đó không ổn khi vẽ màn hình. Bạn thử tải lại giao diện. Dữ liệu dự án vẫn an toàn.
          </p>
          <Button variant="primary" leftIcon={RefreshCw} onClick={() => void api.app.reload()}>
            Tải lại giao diện
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}

function AppShell(): JSX.Element {
  const route = useUi((state) => state.route)
  const onboarding = useOnboarding()
  const queryClient = useQueryClient()

  useEffect(() => {
    const unsubscribeTick = api.system.onTick((tick) => useTickStore.getState().setTick(tick))
    const unsubscribeAttention = api.system.onAttention(() => {
      void queryClient.invalidateQueries({ queryKey: ['attention'] })
    })
    return () => {
      unsubscribeTick()
      unsubscribeAttention()
    }
  }, [queryClient])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const ctrl = event.ctrlKey || event.metaKey
      if (ctrl && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        useUi.getState().setPaletteOpen(!useUi.getState().paletteOpen)
      }
      if (event.key === 'Escape') {
        useUi.getState().setPaletteOpen(false)
        useUi.getState().closeContextMenu()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const onContextMenu = (event: MouseEvent): void => {
      event.preventDefault()
      const target = event.target as HTMLElement | null
      const editable = Boolean(
        target?.closest('input, textarea, [contenteditable="true"], [contenteditable=""]')
      )
      useUi.getState().openContextMenu({ x: event.clientX, y: event.clientY, editable })
    }
    window.addEventListener('contextmenu', onContextMenu)
    return () => window.removeEventListener('contextmenu', onContextMenu)
  }, [])

  if (onboarding.isLoading) {
    return (
      <div className="flex h-full flex-col bg-app">
        <TitleBar />
        <div className="flex flex-1 items-center justify-center">
          <div className="flex items-center gap-2.5 text-[12px] text-muted">
            <Loader2 className="h-4 w-4 animate-spin text-accent" />
            Đang mở xưởng làm video…
          </div>
        </div>
      </div>
    )
  }

  const needsOnboarding = route.name === 'onboarding' || (onboarding.data ? !onboarding.data.done : true)

  if (needsOnboarding) {
    return (
      <div className="flex h-full flex-col bg-app">
        <TitleBar />
        <div className="min-h-0 flex-1">
          <OnboardingPage />
        </div>
        <Toasts />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col bg-app">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main className="min-h-0 flex-1">
            <RouteView />
          </main>
        </div>
      </div>
      <CommandPalette />
      <ContextMenu />
      <Toasts />
    </div>
  )
}

function RouteView(): JSX.Element {
  const route = useUi((state) => state.route)
  switch (route.name) {
    case 'project':
      return <ProjectPage projectId={route.projectId} step={route.step} />
    case 'skills':
      return <SkillsPage />
    case 'accounts':
      return <AccountsPage />
    case 'guide':
      return <GuidePage />
    case 'settings':
      return <SettingsPage />
    case 'diagnostics':
      return <DiagnosticsPage />
    case 'home':
    default:
      return <HomePage />
  }
}

export default function App(): JSX.Element {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <AppShell />
      </TooltipProvider>
    </ErrorBoundary>
  )
}
