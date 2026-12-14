import { create } from 'zustand'
import { api, errorText } from '@/lib/bridge'

export type Route =
  | { name: 'onboarding' }
  | { name: 'home' }
  | { name: 'project'; projectId: string; step: number }
  | { name: 'skills' }
  | { name: 'accounts' }
  | { name: 'guide'; section?: string }
  | { name: 'settings'; section?: string }
  | { name: 'diagnostics' }

export type ToastKind = 'success' | 'warning' | 'error' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
  detail?: string
  action?: ToastAction
  duration: number
}

interface ToastInput {
  kind?: ToastKind
  message: string
  detail?: string
  action?: ToastAction
  duration?: number
}

export interface ContextMenuState {
  x: number
  y: number
  editable: boolean
}

const ROUTE_KEY = 'foodtool.route.v1'
const COLLAPSE_KEY = 'foodtool.sidebar.collapsed.v1'
const THEME_KEY = 'foodclip.theme.v1'

export type ThemeMode = 'dark' | 'light'

function loadTheme(): ThemeMode {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

/** Gắn class sáng/tối lên thẻ html; toàn bộ màu đọc từ biến CSS. */
export function applyTheme(theme: ThemeMode): void {
  const root = document.documentElement
  root.classList.toggle('light', theme === 'light')
  root.classList.toggle('dark', theme === 'dark')
  root.dataset.theme = theme
}

function isRoute(value: unknown): value is Route {
  if (!value || typeof value !== 'object') return false
  const name = (value as { name?: unknown }).name
  return ['onboarding', 'home', 'project', 'skills', 'accounts', 'guide', 'settings', 'diagnostics'].includes(
    String(name)
  )
}

function loadRoute(): Route {
  try {
    const raw = localStorage.getItem(ROUTE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isRoute(parsed)) return parsed
    }
  } catch {
    // ignore broken state
  }
  return { name: 'home' }
}

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

function persistRoute(route: Route): void {
  try {
    localStorage.setItem(ROUTE_KEY, JSON.stringify(route))
  } catch {
    // ignore
  }
}

let toastId = 1

interface UiState {
  route: Route
  collapsed: boolean
  theme: ThemeMode
  shortcutsOpen: boolean
  contextMenu: ContextMenuState | null
  toasts: ToastItem[]
  navigate: (route: Route) => void
  openProjectStep: (projectId: string, step: number) => void
  toggleCollapsed: () => void
  setCollapsed: (value: boolean) => void
  setTheme: (theme: ThemeMode) => void
  toggleTheme: () => void
  setShortcutsOpen: (value: boolean) => void
  openContextMenu: (menu: ContextMenuState) => void
  closeContextMenu: () => void
  addToast: (input: ToastInput) => number
  removeToast: (id: number) => void
}

const initialTheme = loadTheme()
applyTheme(initialTheme)

export const useUi = create<UiState>((set, get) => ({
  route: loadRoute(),
  collapsed: loadCollapsed(),
  theme: initialTheme,
  shortcutsOpen: false,
  contextMenu: null,
  toasts: [],
  navigate: (route) => {
    persistRoute(route)
    set({ route, contextMenu: null })
  },
  openProjectStep: (projectId, step) => {
    const route: Route = { name: 'project', projectId, step }
    persistRoute(route)
    set({ route, contextMenu: null })
  },
  toggleCollapsed: () => {
    const next = !get().collapsed
    try {
      localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
    } catch {
      // ignore
    }
    set({ collapsed: next })
  },
  setCollapsed: (value) => {
    try {
      localStorage.setItem(COLLAPSE_KEY, value ? '1' : '0')
    } catch {
      // ignore
    }
    set({ collapsed: value })
  },
  setTheme: (theme) => {
    applyTheme(theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // ignore
    }
    set({ theme })
    // Ghi vào cài đặt để lần mở sau dùng cùng lựa chọn.
    void api.settings.set({ theme }).catch(() => undefined)
  },
  toggleTheme: () => {
    get().setTheme(get().theme === 'light' ? 'dark' : 'light')
  },
  setShortcutsOpen: (value) => set({ shortcutsOpen: value }),
  openContextMenu: (menu) => set({ contextMenu: menu }),
  closeContextMenu: () => set({ contextMenu: null }),
  addToast: (input) => {
    const id = toastId++
    const kind = input.kind ?? 'info'
    const duration = input.duration ?? 8000
    const item: ToastItem = {
      id,
      kind,
      message: input.message,
      detail: input.detail,
      action: input.action,
      duration
    }
    set((state) => ({ toasts: [...state.toasts, item].slice(-4) }))
    window.setTimeout(() => {
      get().removeToast(id)
    }, duration)
    return id
  },
  removeToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }))
}))

export function toast(input: ToastInput): number {
  return useUi.getState().addToast(input)
}

export function navigate(route: Route): void {
  useUi.getState().navigate(route)
}

/**
 * Định dạng lỗi chuẩn toàn tool:
 * có cảnh thì "Bước <số>, Cảnh <số>: <lỗi>", không có cảnh thì "Bước <số>: <lỗi>".
 */
export function formatStepError(step: number, sceneIdx: number | null | undefined, message: string): string {
  const clean = message
    .replace(/^Bước\s+\d+\s*,\s*Cảnh\s+\d+\s*:\s*/i, '')
    .replace(/^Bước\s+\d+\s*:\s*/i, '')
    .trim()
  return sceneIdx ? `Bước ${step}, Cảnh ${sceneIdx}: ${clean}` : `Bước ${step}: ${clean}`
}

/** Báo lỗi theo định dạng chuẩn, kèm nút "Xem" nhảy tới đúng bước (và dự án) đó. */
export function toastStepError(input: {
  step: number
  sceneIdx?: number | null
  projectId?: string
  error: unknown
  detail?: string
}): void {
  const message = formatStepError(input.step, input.sceneIdx ?? null, errorText(input.error))
  toast({
    kind: 'error',
    message,
    detail: input.detail,
    action: input.projectId
      ? {
          label: 'Xem',
          onClick: () => navigate({ name: 'project', projectId: input.projectId!, step: input.step })
        }
      : undefined
  })
}
