// Utility process: owns Chrome/CDP automation so the UI stays responsive.
// Phase 0 only wires the lifecycle and a ping/pong health check.
const parentPort = (process as unknown as { parentPort?: { postMessage: (msg: unknown) => void; on: (event: string, cb: (event: { data: unknown }) => void) => void } }).parentPort

parentPort?.postMessage({ type: 'ready', role: 'browserWorker', pid: process.pid, node: process.versions.node })

parentPort?.on('message', (event) => {
  const data = event.data as { type?: string; id?: string } | null
  if (!data) return
  if (data.type === 'ping') {
    parentPort?.postMessage({
      type: 'pong',
      id: data.id,
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024)
    })
  }
})

export {}
