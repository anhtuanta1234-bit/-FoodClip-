export interface DevToolsPort {
  port: number
  wsPath: string
}

export function isValidDebugPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1024 && port <= 65535
}

/**
 * Chrome ghi tệp DevToolsActivePort gồm hai dòng: cổng thật và đường dẫn
 * WebSocket của trình duyệt. Chỉ chấp nhận đúng định dạng này.
 */
export function parseDevToolsActivePort(raw: string | null | undefined): DevToolsPort | null {
  if (!raw) return null
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2) return null
  const port = Number(lines[0])
  if (!isValidDebugPort(port)) return null
  const wsPath = lines[1]!
  if (!wsPath.startsWith('/devtools/browser/')) return null
  return { port, wsPath }
}

/**
 * Đọc kết quả `netstat -ano -p tcp` để biết cổng nào đang mở và tiến trình nào
 * giữ cổng. Không mở kết nối tới cổng nào cả.
 */
export function parseNetstatListeners(output: string): Map<number, number> {
  const listeners = new Map<number, number>()
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i.exec(line)
    if (!match) continue
    const local = match[1]!
    const pid = Number(match[2])
    const portMatch = /:(\d+)$/.exec(local)
    if (!portMatch) continue
    const port = Number(portMatch[1])
    if (!isValidDebugPort(port)) continue
    listeners.set(port, pid)
  }
  return listeners
}

/** So khớp dòng lệnh Chrome với đúng thư mục hồ sơ của Food Tool. */
export function commandLineOwnsProfile(commandLine: string, profileDir: string): boolean {
  if (!commandLine || !profileDir) return false
  const normalized = commandLine.replace(/\\/g, '/').replace(/"/g, '').toLowerCase()
  const profile = profileDir.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return normalized.includes(`--user-data-dir=${profile}`)
}

/** Các cổng gỡ lỗi thường gặp cần quan sát khi kiểm tra tách biệt. */
export function debugPortsToWatch(): number[] {
  return Array.from({ length: 11 }, (_, index) => 9222 + index)
}

/**
 * Cổng gỡ lỗi đang mở nhưng không thuộc phiên của Food Tool. Chỉ báo cáo,
 * tuyệt đối không kết nối và không tắt.
 */
export function foreignDebugPorts(listeners: Map<number, number>, ownPorts: Iterable<number>): number[] {
  const own = new Set(ownPorts)
  return debugPortsToWatch().filter((port) => listeners.has(port) && !own.has(port))
}
