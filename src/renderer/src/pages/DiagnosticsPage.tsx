import { useState, type ReactNode } from 'react'
import {
  Activity,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  FolderOpen,
  HardDrive,
  MemoryStick,
  Play,
  Power,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle
} from 'lucide-react'
import { Page, PageHeader, SectionTitle } from '@/components/layout/Page'
import { Button, Chip, Skeleton } from '@/components/ui/primitives'
import { useBrowserSessions, useSystemStatus } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { formatBytes } from '@/lib/format'
import { toast } from '@/stores/ui'
import type { BrowserIsolationReport, DiagReport, SystemCheck } from '@shared/types'
import { cn } from '@/lib/cn'

export function DiagnosticsPage(): JSX.Element {
  const status = useSystemStatus()
  const sessionsQuery = useBrowserSessions()
  const [report, setReport] = useState<DiagReport | null>(null)
  const [isolation, setIsolation] = useState<BrowserIsolationReport | null>(null)
  const [running, setRunning] = useState(false)
  const [checking, setChecking] = useState(false)
  const [closingId, setClosingId] = useState<string | null>(null)

  const runDiag = async (): Promise<void> => {
    setRunning(true)
    try {
      const result = await api.diag.run()
      if (result.ok) {
        setReport(result.data)
        toast({ kind: 'success', message: 'Đã kiểm tra xong máy' })
      } else {
        toast({ kind: 'error', message: result.error.messageVi })
      }
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setRunning(false)
    }
  }

  const checkIsolation = async (): Promise<void> => {
    setChecking(true)
    try {
      const result = await api.diag.browserIsolation()
      if (result.ok) setIsolation(result.data)
      else toast({ kind: 'error', message: result.error.messageVi })
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setChecking(false)
    }
  }

  const closeSession = async (id: string): Promise<void> => {
    setClosingId(id)
    try {
      const result = await api.browser.close(id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      toast({ kind: 'success', message: 'Đã đóng phiên Chrome của Food Tool' })
      setIsolation(null)
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setClosingId(null)
    }
  }

  const data = report ?? (status.data ? toReport(status.data) : null)
  const sessions = sessionsQuery.data ?? isolation?.sessions ?? []

  return (
    <Page>
      <PageHeader
        eyebrow="Sức khoẻ hệ thống"
        title="Chẩn đoán"
        description="Kiểm tra nhanh máy có đủ điều kiện chạy các bước tự động không. Không có thao tác nào đụng vào dữ liệu dự án."
        actions={
          <>
            <Button
              variant="ghost"
              leftIcon={FolderOpen}
              onClick={() => void api.diag.openLogFolder()}
            >
              Mở nhật ký
            </Button>
            <Button variant="primary" leftIcon={Play} loading={running} onClick={() => void runDiag()}>
              Kiểm tra lại
            </Button>
          </>
        }
      />

      {!data ? (
        <div className="grid gap-3 md:grid-cols-2">
          <Skeleton className="h-40 rounded-card" />
          <Skeleton className="h-40 rounded-card" />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <CheckCard label="Google Chrome" check={{ ok: data.chrome.ok, detail: data.chrome.path ?? 'chưa tìm thấy' }} icon={ShieldAlert} />
            <CheckCard label="ffmpeg" check={data.ffmpeg} icon={Terminal} />
            <CheckCard label="ffprobe" check={data.ffprobe} icon={Terminal} />
            <CheckCard label="yt-dlp" check={data.ytdlp} icon={Activity} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
            <div className="card px-4 py-4">
              <SectionTitle title="Tài nguyên máy" hint="Số liệu đọc trực tiếp từ máy của bạn." />
              <div className="space-y-3">
                <ResourceRow
                  icon={<MemoryStick className="h-4 w-4" />}
                  label="RAM"
                  value={`${data.ram.usedPercent}% đã dùng`}
                  hint={`${formatBytes(data.ram.freeBytes)} còn trống trên ${formatBytes(data.ram.totalBytes)}`}
                  percent={data.ram.usedPercent}
                  warn={data.ram.low}
                />
                <ResourceRow
                  icon={<Cpu className="h-4 w-4" />}
                  label="CPU"
                  value={`${data.cpu.usagePercent}%`}
                  hint={`${data.cpu.cores} nhân`}
                  percent={data.cpu.usagePercent}
                />
                <ResourceRow
                  icon={<HardDrive className="h-4 w-4" />}
                  label="Ổ dữ liệu"
                  value={data.disk ? `${formatBytes(data.disk.freeBytes)} trống` : 'chưa rõ'}
                  hint={data.disk ? `tổng ${formatBytes(data.disk.totalBytes)}` : 'không đọc được ổ'}
                  percent={data.disk ? 100 - Math.round((data.disk.freeBytes / data.disk.totalBytes) * 100) : 0}
                  warn={data.disk?.low}
                />
              </div>
            </div>

            <div className="card px-4 py-4">
              <SectionTitle title="Đường dẫn & phiên bản" hint="Dùng khi bạn cần báo lỗi hoặc sao lưu." />
              <dl className="space-y-2 text-[11.5px]">
                <PathRow label="Ứng dụng" value={`${data.app.version} · Electron ${data.app.electron}`} />
                <PathRow label="Nhân trình duyệt" value={data.app.chrome} />
                <PathRow label="Dữ liệu" value={data.dataRoot ?? 'chưa chọn'} mono />
                <PathRow label="Cấu hình máy" value={data.userDataDir} mono />
                <PathRow label="Tài nguyên" value={data.resourcesDir} mono />
              </dl>
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={ClipboardCopy}
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(JSON.stringify(data, null, 2))
                      .then(() => toast({ kind: 'success', message: 'Đã sao chép báo cáo' }))
                      .catch(() => toast({ kind: 'warning', message: 'Không sao chép được' }))
                  }}
                >
                  Sao chép báo cáo
                </Button>
              </div>
            </div>
          </div>

          <div className="card px-4 py-4">
            <SectionTitle
              title="Tách biệt trình duyệt"
              hint="Chỉ kết nối Chrome do Food Tool tự mở, đúng thư mục và đúng tiến trình."
              action={
                <Button size="sm" variant="secondary" loading={checking} onClick={() => void checkIsolation()}>
                  Kiểm tra ngay
                </Button>
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              <Chip
                tone={sessions.length === 0 ? 'warning' : isolation?.ok ? 'success' : 'danger'}
                icon={isolation?.ok ? ShieldCheck : ShieldAlert}
              >
                {sessions.length === 0
                  ? 'Chưa có phiên nào mở'
                  : isolation?.ok
                    ? 'Cách ly đúng'
                    : 'Có phiên cần kiểm tra lại'}
              </Chip>
              <span className="text-[11px] text-faint">
                {`${sessions.length} phiên của Food Tool · ${isolation?.foreignPorts.length ?? 0} cổng lạ`}
              </span>
            </div>
            {sessions.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[11.5px] font-medium text-text">
                        {session.label}
                        {!session.alive || !session.isOurs ? (
                          <Chip tone="warning">cần mở lại</Chip>
                        ) : (
                          <Chip tone="success">đúng tiến trình</Chip>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-faint" title={session.profileDir}>
                        mã tiến trình {session.pid} · cổng {session.port} · {session.profileDir}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outlineDanger"
                      leftIcon={Power}
                      loading={closingId === session.id}
                      disabled={!session.isOurs}
                      onClick={() => void closeSession(session.id)}
                    >
                      Đóng phiên
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {isolation?.notes.length ? (
              <ul className="mt-3 space-y-1.5">
                {isolation.notes.map((note) => (
                  <li key={note} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-faint" />
                    {note}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="card px-4 py-4">
            <SectionTitle title="Tiến trình nền" hint="Hai tiến trình giữ giao diện mượt khi máy đang chạy nặng." />
            <div className="grid gap-2 sm:grid-cols-2">
              {(data.workers ?? []).map((worker) => (
                <div key={worker.name} className="flex items-center justify-between rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        worker.status === 'ready' ? 'bg-success' : worker.status === 'crashed' ? 'bg-danger' : 'bg-warning'
                      )}
                    />
                    <span className="text-[11.5px] font-medium text-text">
                      {worker.name === 'browserWorker' ? 'Tiến trình trình duyệt' : 'Tiến trình xử lý video'}
                    </span>
                  </div>
                  <span className="text-[10.5px] text-faint">
                    {worker.status === 'ready' ? `chạy ${Math.round(worker.uptimeMs / 1000)}s` : worker.status}
                  </span>
                </div>
              ))}
              {(!data.workers || data.workers.length === 0) && (
                <div className="text-[11.5px] text-faint">Chưa có thông tin tiến trình nền.</div>
              )}
            </div>
          </div>

          {data.notes.length > 0 && (
            <div className="rounded-xl border border-warning/20 bg-warning/[0.05] px-4 py-3">
              <div className="mb-1.5 flex items-center gap-2 text-[12px] font-semibold text-warning">
                <ShieldAlert className="h-4 w-4" />
                Cần lưu ý
              </div>
              <ul className="space-y-1">
                {data.notes.map((note) => (
                  <li key={note} className="text-[11.5px] leading-relaxed text-muted">
                    • {note}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-center text-[10.5px] leading-relaxed text-faint">
            Food Tool không gửi báo cáo đi đâu. Tệp nhật ký chỉ nằm trong thư mục dữ liệu của bạn.
          </p>
        </div>
      )}
    </Page>
  )
}

function toReport(status: NonNullable<ReturnType<typeof useSystemStatus>['data']>): DiagReport {
  return {
    app: { version: status.appVersion, electron: '', node: '', chrome: '' },
    dataRoot: status.dataRoot,
    userDataDir: '',
    resourcesDir: '',
    chrome: { ok: status.chrome.ok, path: status.chrome.path },
    ffmpeg: status.ffmpeg,
    ffprobe: status.ffprobe,
    ytdlp: status.ytdlp,
    disk: status.disk,
    ram: status.ram,
    cpu: status.cpu,
    workers: [],
    settings: {} as DiagReport['settings'],
    notes: []
  }
}

function CheckCard({
  label,
  check,
  icon: Icon
}: {
  label: string
  check: SystemCheck
  icon: typeof ShieldAlert
}): JSX.Element {
  return (
    <div className="card flex items-start gap-3 px-3.5 py-3">
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border',
          check.ok ? 'border-success/25 bg-success/[0.09] text-success' : 'border-danger/25 bg-danger/[0.09] text-danger'
        )}
      >
        {check.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-text">
          <Icon className="h-3 w-3 shrink-0 text-faint" />
          {label}
        </div>
        <div className="mt-0.5 truncate text-[10.5px] text-faint" title={check.detail}>
          {check.detail || (check.ok ? 'sẵn sàng' : 'chưa có')}
        </div>
        {check.version && <div className="text-[9.5px] text-faint/80">bản {check.version}</div>}
      </div>
    </div>
  )
}

function ResourceRow({
  icon,
  label,
  value,
  hint,
  percent,
  warn
}: {
  icon: ReactNode
  label: string
  value: string
  hint: string
  percent: number
  warn?: boolean
}): JSX.Element {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)))
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11.5px]">
        <span className="flex items-center gap-1.5 text-muted">
          <span className="text-faint">{icon}</span>
          {label}
        </span>
        <span className={warn ? 'font-medium text-warning' : 'font-medium text-text'}>{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
        <div
          className={cn('h-full rounded-full transition-all', warn ? 'bg-warning' : clamped > 80 ? 'bg-danger' : 'bg-accent-gradient')}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <div className="mt-1 text-[10px] text-faint">{hint}</div>
    </div>
  )
}

function PathRow({ label, value, mono }: { label: string; value: string; mono?: boolean }): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-faint">{label}</dt>
      <dd className={cn('min-w-0 truncate text-right text-muted', mono && 'font-mono text-[10px]')} title={value}>
        {value || '—'}
      </dd>
    </div>
  )
}
