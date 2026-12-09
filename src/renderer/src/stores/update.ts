import { create } from 'zustand'
import { api, errorText } from '@/lib/bridge'
import { toast } from './ui'
import type { UpdateInfo } from '@shared/types'

interface UpdateStore {
  info: UpdateInfo | null
  checking: boolean
  updating: boolean
  setInfo: (info: UpdateInfo) => void
  check: (silent?: boolean) => Promise<UpdateInfo | null>
  updateNow: () => Promise<void>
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
      // Đếm ngược 3 -> 1 rồi mới đóng app để cập nhật.
      for (let s = 3; s >= 1; s -= 1) {
        toast({
          kind: 'success',
          message: `Tải xong & cập nhật rồi${target ? ` (phiên bản ${target})` : ''}`,
          detail: `Sẽ đóng app sau ${s}s...`,
          duration: 1200
        })
        await new Promise((resolve) => setTimeout(resolve, 1000))
      }
      toast({
        kind: 'info',
        message: 'Đang đóng app để cập nhật...',
        detail: 'App sẽ tự mở lại trong giây lát.',
        duration: 2000
      })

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
