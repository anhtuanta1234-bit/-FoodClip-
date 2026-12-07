import { create } from 'zustand'
import type { SystemTick } from '@shared/types'

interface TickState {
  tick: SystemTick | null
  setTick: (tick: SystemTick) => void
}

export const useTickStore = create<TickState>((set) => ({
  tick: null,
  setTick: (tick) => set({ tick })
}))
