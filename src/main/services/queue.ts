import { getQueueSummary } from './system'

let paused = false

export function getQueueState(): { running: number; queued: number; paused: boolean } {
  return { ...getQueueSummary(), paused }
}

export function pauseQueue(): { paused: boolean } {
  paused = true
  return { paused }
}

export function resumeQueue(): { paused: boolean } {
  paused = false
  return { paused }
}

export function isQueuePaused(): boolean {
  return paused
}
