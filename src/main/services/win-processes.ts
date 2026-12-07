import { execFile } from 'node:child_process'

export interface WindowsProcess {
  pid: number
  parentPid: number
  commandLine: string
}

function run(file: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { encoding: 'utf8', windowsHide: true, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && !stdout) {
          resolve('')
          return
        }
        resolve(`${stdout ?? ''}${stderr ?? ''}`)
      }
    )
  })
}

/** Danh sách tiến trình Chrome kèm dòng lệnh. Chỉ đọc, không tác động. */
export async function listChromeProcesses(timeoutMs = 10_000): Promise<WindowsProcess[]> {
  const script =
    "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress"
  const output = (await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], timeoutMs)).trim()
  if (!output) return []
  try {
    const parsed = JSON.parse(output) as
      | { ProcessId?: number; ParentProcessId?: number; CommandLine?: string | null }
      | Array<{ ProcessId?: number; ParentProcessId?: number; CommandLine?: string | null }>
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows
      .filter((row) => typeof row.ProcessId === 'number')
      .map((row) => ({
        pid: row.ProcessId as number,
        parentPid: typeof row.ParentProcessId === 'number' ? row.ParentProcessId : 0,
        commandLine: typeof row.CommandLine === 'string' ? row.CommandLine : ''
      }))
  } catch {
    return []
  }
}

/** Bản đồ cổng TCP đang LISTENING → PID. Không tạo kết nối mạng. */
export async function listTcpListeners(timeoutMs = 8000): Promise<string> {
  return run('netstat.exe', ['-ano', '-p', 'tcp'], timeoutMs)
}

export async function killPidTree(pid: number): Promise<boolean> {
  if (!Number.isInteger(pid) || pid <= 0) return false
  const output = await run('taskkill.exe', ['/PID', String(pid), '/T', '/F'], 8000)
  if (/not found|không tìm thấy|no running instance/i.test(output)) return false
  return !/^ERROR:/im.test(output.trim())
}
