import { create } from 'zustand'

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
  paletteOpen: boolean
  shortcutsOpen: boolean
  contextMenu: ContextMenuState | null
  toasts: ToastItem[]
  navigate: (route: Route) => void
  openProjectStep: (projectId: string, step: number) => void
  toggleCollapsed: () => void
  setCollapsed: (value: boolean) => void
  setPaletteOpen: (value: boolean) => void
  setShortcutsOpen: (value: boolean) => void
  openContextMenu: (menu: ContextMenuState) => void
  closeContextMenu: () => void
  addToast: (input: ToastInput) => number
  removeToast: (id: number) => void
}

export const useUi = create<UiState>((set, get) => ({
  route: loadRoute(),
  collapsed: loadCollapsed(),
  paletteOpen: false,
  shortcutsOpen: false,
  contextMenu: null,
  toasts: [],
  navigate: (route) => {
    persistRoute(route)
    set({ route, paletteOpen: false, contextMenu: null })
  },
  openProjectStep: (projectId, step) => {
    const route: Route = { name: 'project', projectId, step }
    persistRoute(route)
    set({ route, paletteOpen: false, contextMenu: null })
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
  setPaletteOpen: (value) => set({ paletteOpen: value }),
  setShortcutsOpen: (value) => set({ shortcutsOpen: value }),
  openContextMenu: (menu) => set({ contextMenu: menu }),
  closeContextMenu: () => set({ contextMenu: null }),
  addToast: (input) => {
    const id = toastId++
    const kind = input.kind ?? 'info'
    const duration = input.duration ?? (kind === 'error' ? 9000 : kind === 'warning' ? 7000 : 5000)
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
