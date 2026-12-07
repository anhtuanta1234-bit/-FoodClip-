import path from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import { logger } from './services/logger'

export type WorkerName = 'browserWorker' | 'mediaWorker'

interface WorkerEntry {
  name: WorkerName
  child: UtilityProcess | null
  pid: number | null
  startedAt: number | null
  restarts: number
  status: 'starting' | 'ready' | 'stopped' | 'crashed'
}

const workers = new Map<WorkerName, WorkerEntry>()

function entryFor(name: WorkerName): WorkerEntry {
  let entry = workers.get(name)
  if (!entry) {
    entry = { name, child: null, pid: null, startedAt: null, restarts: 0, status: 'stopped' }
    workers.set(name, entry)
  }
  return entry
}

export function startWorker(name: WorkerName): void {
  const entry = entryFor(name)
  if (entry.child) return
  const script = path.join(__dirname, `${name}.js`)
  const child = utilityProcess.fork(script, [], {
    serviceName: `foodtool-${name}`,
    stdio: 'inherit'
  })
  entry.child = child
  entry.pid = child.pid ?? null
  entry.startedAt = Date.now()
  entry.status = 'starting'
  child.on('message', (message: unknown) => {
    const data = message as { type?: string } | null
    if (data?.type === 'ready') {
      entry.status = 'ready'
      logger.info('worker', `${name} đã sẵn sàng`, { pid: entry.pid })
    }
    if (data?.type === 'log') {
      logger.debug('worker', `${name}: ${JSON.stringify(data)}`)
    }
  })
  child.on('exit', (code) => {
    logger.warn('worker', `${name} dừng`, { code })
    entry.child = null
    entry.status = 'crashed'
    if (code !== 0 && entry.restarts < 5) {
      entry.restarts += 1
      const delay = Math.min(5000, 500 * entry.restarts)
      setTimeout(() => {
        if (!entry.child) startWorker(name)
      }, delay)
    }
  })
  logger.info('worker', `khởi động ${name}`, { pid: entry.pid })
}

export function startWorkers(): void {
  startWorker('browserWorker')
  startWorker('mediaWorker')
}

export function stopWorkers(): void {
  for (const entry of workers.values()) {
    entry.child?.kill()
    entry.child = null
    entry.status = 'stopped'
  }
}

export function workerStatus(): Array<{ name: string; status: string; pid: number | null; uptimeMs: number }> {
  return Array.from(workers.values()).map((entry) => ({
    name: entry.name,
    status: entry.status,
    pid: entry.pid,
    uptimeMs: entry.startedAt ? Date.now() - entry.startedAt : 0
  }))
}
