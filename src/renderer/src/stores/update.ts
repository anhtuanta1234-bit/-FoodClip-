import { create } from 'zustand'
import { api, errorText } from '@/lib/bridge'
import { toast, useUi } from './ui'
import type { UpdateInfo } from '@shared/types'

interface UpdateStore {
  info: UpdateInfo | null
  checking: boolean
  updating: boolean
  setInfo: (info: UpdateInfo) => void
  check: (silent?: boolean) => Promise<UpdateInfo | null>
  updateNow: () => Promise<void>
}

function setCountdownToast(id: number, target: string, secondsLeft: number): void {
  // Cập nhật đúng 1 dòng thông báo đang hiển thị (không tạo thông báo mới).
  useUi.setState((state) => ({
    toasts: state.toasts.map((t) =>
      t.id === id
        ? {
            ...t,
            kind: 'success' as const,
            message: `Tải xong & cập nhật rồi${target ? ` (phiên bản ${target})` : ''}`,
            detail:
              secondsLeft > 0
                ? `Sẽ đóng app sau ${secondsLeft} giây...`
                : 'Đang đóng app để cập nhật...',
            duration: 60000
          }
        : t
    )
  }))
}

export const useUpdateStore = create<UpdateStore>((set, get) => ({
  info: null,
  checking: false,
  updating: false,

  setInfo: (info) => set({ info }),

  check: async (silent = true) => {
    if (get().checking) return get().info
    set({ checking: true })
    try {
      const result = await api.updates.check()
      if (!result.ok) {
        if (!silent) toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return null
      }
      set({ info: result.data })
      if (!silent) {
        if (result.data.state === 'co_ban_moi') {
          toast({
            kind: 'info',
            message: 'Đã có phiên bản mới',
            detail: result.data.messageVi,
            action: { label: 'Cập nhật ngay', onClick: () => void get().updateNow() }
          })
        } else if (result.data.state === 'moi_nhat') {
          toast({ kind: 'success', message: 'Bạn đang dùng phiên bản mới nhất', detail: result.data.messageVi })
        } else {
          toast({ kind: 'info', message: 'Chưa kiểm tra được phiên bản', detail: result.data.messageVi })
        }
      }
      return result.data
    } catch (error) {
      if (!silent) toast({ kind: 'error', message: `Cập nhật: ${errorText(error)}` })
      return null
    } finally {
      set({ checking: false })
    }
  },

  updateNow: async () => {
    if (get().updating) return
    set({ updating: true })
    try {
      let info = get().info
      if (!info || (info.state !== 'co_ban_moi' && info.state !== 'san_sang')) {
        const checked = await get().check(true)
        info = checked
      }
      if (!info || (info.state !== 'co_ban_moi' && info.state !== 'san_sang')) {
        toast({ kind: 'info', message: 'Chưa có bản mới để cập nhật', detail: info?.messageVi })
        return
      }

      let ready = info
      if (info.state === 'co_ban_moi') {
        const downloaded = await api.updates.download()
        if (!downloaded.ok) {
          toast({ kind: 'error', message: `Cập nhật: ${downloaded.error.messageVi}`, detail: downloaded.error.fixHint })
          return
        }
        ready = downloaded.data
        set({ info: ready })
      }

      const target = (ready.latestVersion ?? info.latestVersion ?? '').replace(/^v/i, '')
      // Một dòng thông báo duy nhất, tự đếm ngược 3 -> 2 -> 1.
      const toastId = toast({
        kind: 'success',
        message: `Tải xong & cập nhật rồi${target ? ` (phiên bản ${target})` : ''}`,
        detail: 'Sẽ đóng app sau 3 giây...',
        duration: 60000
      })
      for (let s = 3; s >= 1; s -= 1) {
        setCountdownToast(toastId, target, s)
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      setCountdownToast(toastId, target, 0)

      const installed = await api.updates.install()
      if (!installed.ok) {
        toast({ kind: 'error', message: `Cập nhật: ${installed.error.messageVi}`, detail: installed.error.fixHint })
      } else {
        set({ info: installed.data })
      }
    } catch (error) {
      toast({ kind: 'error', message: `Cập nhật: ${errorText(error)}` })
    } finally {
      set({ updating: false })
    }
  }
}))
