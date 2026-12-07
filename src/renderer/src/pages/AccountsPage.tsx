import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  BadgeCheck,
  ChevronRight,
  Compass,
  ExternalLink,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserRound,
  Users
} from 'lucide-react'
import { Page, PageHeader } from '@/components/layout/Page'
import { Button, Chip, FieldLabel, Input, NumberInput, Skeleton, Switch } from '@/components/ui/primitives'
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog'
import { qk, useAccounts, useBrowserSessions, useCreateAccount, useRemoveAccount } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { SERVICES } from '@shared/constants'
import type { Account, ServiceId } from '@shared/types'
import { cn } from '@/lib/cn'

export function AccountsPage(): JSX.Element {
  const accounts = useAccounts()
  const queryClient = useQueryClient()
  const [createFor, setCreateFor] = useState<ServiceId | null>(null)
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null)
  const [active, setActive] = useState<Account | null>(null)
  const list = accounts.data ?? []

  const openLogin = async (account: Account, serviceName: string): Promise<void> => {
    try {
      const result = await api.accounts.openLogin(account.id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      toast({
        kind: 'success',
        message: `Đang mở ${serviceName} cho “${result.data.label}”`,
        detail: 'Đăng nhập trong cửa sổ Chrome riêng, rồi quay lại kiểm tra.'
      })
      void queryClient.invalidateQueries({ queryKey: qk.sessions })
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    }
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Phiên trình duyệt riêng"
        title="Tài khoản cho từng dịch vụ"
        description="Mỗi tài khoản có một thư mục Chrome riêng, không dùng chung với Chrome bạn đang mở. Food Tool không tạo tài khoản, không vượt xác minh và không đụng vào phiên khác."
        actions={
          <Chip tone="info" icon={ShieldCheck}>
            Cách ly tuyệt đối
          </Chip>
        }
      />

      {accounts.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((service) => (
            <Skeleton key={service.id} className="h-[230px] rounded-card" />
          ))}
        </div>
      ) : accounts.error ? (
        <div className="card px-5 py-8 text-center text-[12.5px] text-danger">{errorText(accounts.error)}</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {SERVICES.map((service) => {
            const serviceAccounts = list.filter((account) => account.service === service.id)
            return (
              <div key={service.id} className="card flex flex-col overflow-hidden">
                <div className="border-b border-border/70 px-3.5 py-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-[9px] border text-[11px] font-bold"
                        style={{
                          color: service.color,
                          borderColor: `${service.color}44`,
                          backgroundColor: `${service.color}14`
                        }}
                      >
                        {service.name.slice(0, 2).toUpperCase()}
                      </span>
                      <div>
                        <div className="text-[12.5px] font-semibold text-text">{service.name}</div>
                        <div className="text-[10px] text-faint">
                          {serviceAccounts.length === 0
                            ? 'chưa có tài khoản'
                            : `${serviceAccounts.length} tài khoản · ${serviceAccounts.filter((a) => a.loggedIn).length} đã đăng nhập`}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreateFor(service.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-border text-faint transition-colors hover:border-accent/40 hover:text-accent"
                      aria-label={`Thêm tài khoản ${service.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-1.5 p-2">
                  {serviceAccounts.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => setCreateFor(service.id)}
                      className="flex h-[120px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-border text-faint transition-colors hover:border-border-strong hover:text-muted"
                    >
                      <UserRound className="mb-2 h-5 w-5" />
                      <span className="text-[11.5px]">Thêm tài khoản đầu tiên</span>
                    </button>
                  ) : (
                    serviceAccounts.map((account) => (
                      <div
                        key={account.id}
                        className="group flex items-center rounded-lg border border-border/70 bg-white/[0.02] transition-colors hover:border-border-strong"
                      >
                        <button
                          type="button"
                          onClick={() => setActive(account)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left"
                          aria-label={`Mở chi tiết tài khoản ${account.label}`}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                              account.loggedIn ? 'bg-success/15 text-success' : 'bg-white/[0.06] text-faint'
                            )}
                          >
                            {account.loggedIn ? (
                              <BadgeCheck className="h-3.5 w-3.5" />
                            ) : (
                              <UserRound className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11.5px] font-medium text-text">{account.label}</span>
                            <span className="flex items-center gap-1 text-[9.5px] text-faint">
                              {account.loggedIn ? 'đã đăng nhập' : 'chưa đăng nhập'}
                              {account.service === 'muse' && ` · ${account.sessionCount} phiên`}
                              {account.isPro && ' · Pro'}
                            </span>
                          </span>
                          <ChevronRight className="h-3 w-3 shrink-0 text-faint opacity-0 transition-opacity group-hover:opacity-100" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRemoveTarget(account)}
                          className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
                          aria-label={`Xoá ${account.label}`}
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <div className="border-t border-border/70 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const first = serviceAccounts[0]
                      if (!first) {
                        setCreateFor(service.id)
                        return
                      }
                      void openLogin(first, service.name)
                    }}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-white/[0.03] py-1.5 text-[10.5px] font-medium text-muted transition-colors hover:border-border-strong hover:text-text"
                  >
                    <Compass className="h-3 w-3" />
                    Mở để đăng nhập
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="mt-5 grid gap-3 lg:grid-cols-3">
        <div className="card px-4 py-4 lg:col-span-2">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-text">
            <KeyRound className="h-4 w-4 text-accent" />
            Food Tool giữ tài khoản của bạn thế nào
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {[
              { title: 'Thư mục riêng', body: 'Mỗi tài khoản một thư mục Chrome riêng trong ổ dữ liệu.' },
              { title: 'Không dùng cổng lạ', body: 'Chỉ kết nối trình duyệt do chính Food Tool mở.' },
              { title: 'Không xoá dữ liệu', body: 'Không bao giờ đụng tới Chrome bạn đang dùng.' }
            ].map((item) => (
              <div key={item.title} className="rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2.5">
                <div className="text-[11.5px] font-medium text-text">{item.title}</div>
                <div className="mt-1 text-[10.5px] leading-relaxed text-faint">{item.body}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card border-warning/20 bg-warning/[0.04] px-4 py-4">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-warning">
            <Users className="h-4 w-4" />
            Đăng nhập thủ công
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
            Lần đầu, bạn tự đăng nhập trong cửa sổ Chrome riêng. Food Tool chỉ nhớ phiên đó cho lần sau và chỉ đọc dấu hiệu
            đăng nhập, không bao giờ nhận mật khẩu của bạn.
          </p>
        </div>
      </div>

      <CreateAccountDialog service={createFor} onClose={() => setCreateFor(null)} />
      <RemoveAccountDialog account={removeTarget} onClose={() => setRemoveTarget(null)} />
      <AccountSessionDialog
        key={active?.id ?? 'empty'}
        account={active}
        onClose={() => setActive(null)}
      />
    </Page>
  )
}

function AccountSessionDialog({ account, onClose }: { account: Account | null; onClose: () => void }): JSX.Element {
  const queryClient = useQueryClient()
  const sessionsQuery = useBrowserSessions(Boolean(account))
  const [busy, setBusy] = useState<'open' | 'check' | 'confirm' | 'close' | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const accountSessions = (sessionsQuery.data ?? []).filter((session) => session.accountId === account?.id)
  const session = accountSessions[0]

  const refresh = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.sessions }),
      queryClient.invalidateQueries({ queryKey: qk.accounts }),
      queryClient.invalidateQueries({ queryKey: qk.status })
    ])
  }

  const runOpen = async (): Promise<void> => {
    if (!account) return
    setBusy('open')
    try {
      const result = await api.accounts.openLogin(account.id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      toast({
        kind: 'success',
        message: `Đã mở cửa sổ Chrome cho “${account.label}”`,
        detail: 'Đăng nhập trong cửa sổ đó, rồi quay lại bấm “Kiểm tra đăng nhập”.'
      })
      await refresh()
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  const runCheck = async (): Promise<void> => {
    if (!account) return
    setBusy('check')
    try {
      const result = await api.accounts.check(account.id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      setHint(result.data.messageVi)
      if (result.data.state === 'da_dang_nhap') {
        toast({ kind: 'success', message: result.data.messageVi })
      } else if (result.data.state === 'chua_dang_nhap') {
        toast({ kind: 'warning', message: result.data.messageVi })
      } else {
        toast({ kind: 'info', message: 'Chưa tự xác nhận được', detail: result.data.messageVi })
      }
      await refresh()
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  const runConfirm = async (): Promise<void> => {
    if (!account) return
    setBusy('confirm')
    try {
      const result = await api.accounts.confirmLogin(account.id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi })
        return
      }
      toast({ kind: 'success', message: `Đã ghi nhận “${account.label}” đã đăng nhập` })
      await refresh()
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  const runClose = async (): Promise<void> => {
    if (!session) return
    setBusy('close')
    try {
      const result = await api.browser.close(session.id)
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      toast({ kind: 'success', message: 'Đã đóng phiên Chrome của tài khoản này' })
      setHint(null)
      await refresh()
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setBusy(null)
    }
  }

  const status = session && !session.isOurs
    ? { tone: 'warning' as const, label: 'cần mở lại', icon: RefreshCw }
    : account?.loggedIn
      ? { tone: 'success' as const, label: 'đã đăng nhập', icon: BadgeCheck }
      : { tone: 'warning' as const, label: 'chưa đăng nhập', icon: UserRound }

  return (
    <Dialog
      open={Boolean(account)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Tài khoản ${account?.label ?? ''}`}
      description="Mỗi lần mở là một cửa sổ Chrome riêng, dùng đúng thư mục của tài khoản này."
      footer={
        <Button variant="ghost" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-border bg-white/[0.02] px-3 py-2.5">
          <span className="text-[11.5px] text-muted">Trạng thái đăng nhập</span>
          <Chip tone={status.tone} icon={status.icon}>
            {status.label}
          </Chip>
        </div>

        <div>
          <div className="text-[11px] text-faint">Thư mục Chrome riêng</div>
          <div
            className="mt-1 truncate rounded-lg border border-border bg-black/20 px-3 py-2 font-mono text-[10px] text-muted"
            title={account?.profileDir}
          >
            {account?.profileDir ?? '—'}
          </div>
        </div>

        <div className="space-y-1.5 rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-faint">Cửa sổ Chrome</span>
            <span className="text-muted">
              {session ? `đang mở · mã tiến trình ${session.pid} · cổng ${session.port}` : 'chưa mở'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-faint">Kiểm tra cách ly</span>
            <span className={session && !session.isOurs ? 'text-warning' : 'text-muted'}>
              {session ? (session.isOurs ? 'đúng tiến trình Food Tool' : 'không còn khớp') : 'chưa có phiên'}
            </span>
          </div>
        </div>

        {hint && (
          <div className="rounded-lg border border-info/20 bg-info/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-muted">
            {hint}
          </div>
        )}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="primary" size="sm" leftIcon={Compass} loading={busy === 'open'} onClick={() => void runOpen()}>
            Mở cửa sổ Chrome
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={RefreshCw}
            loading={busy === 'check'}
            onClick={() => void runCheck()}
          >
            Kiểm tra đăng nhập
          </Button>
          <Button
            variant="success"
            size="sm"
            leftIcon={BadgeCheck}
            loading={busy === 'confirm'}
            onClick={() => void runConfirm()}
          >
            Tôi đã đăng nhập xong
          </Button>
          <Button
            variant="outlineDanger"
            size="sm"
            leftIcon={Power}
            loading={busy === 'close'}
            disabled={!session}
            onClick={() => void runClose()}
          >
            Đóng phiên
          </Button>
        </div>

        <p className="text-[10.5px] leading-relaxed text-faint">
          Food Tool không lưu mật khẩu và không đọc nội dung trò chuyện. Nếu chưa tự nhận ra trạng thái, bạn xác nhận bằng
          nút “Tôi đã đăng nhập xong”.
        </p>
      </div>
    </Dialog>
  )
}

function CreateAccountDialog({
  service,
  onClose
}: {
  service: ServiceId | null
  onClose: () => void
}): JSX.Element {
  const create = useCreateAccount()
  const meta = SERVICES.find((item) => item.id === service)
  const [label, setLabel] = useState('')
  const [sessions, setSessions] = useState(2)
  const [isPro, setIsPro] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (): Promise<void> => {
    if (!service) return
    try {
      await create.mutateAsync({
        service,
        label,
        sessionCount: service === 'muse' ? sessions : 1,
        isPro: service === 'firefly' ? isPro : false
      })
      toast({ kind: 'success', message: `Đã thêm tài khoản vào ${meta?.name}` })
      setLabel('')
      setSessions(2)
      setIsPro(false)
      setError(null)
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog
      open={Boolean(service)}
      onOpenChange={(open) => {
        if (!open) {
          setError(null)
          onClose()
        }
      }}
      title={`Thêm tài khoản ${meta?.name ?? ''}`}
      description="Đặt tên dễ nhớ để bạn phân biệt các Gmail. Không cần nhập mật khẩu ở đây."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Để sau
          </Button>
          <Button variant="primary" loading={create.isPending} onClick={() => void submit()}>
            Thêm tài khoản
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel required>Tên gợi nhớ</FieldLabel>
          <Input
            autoFocus
            value={label}
            invalid={Boolean(error)}
            placeholder={service === 'flow' ? 'Ví dụ: Gmail chính' : 'Ví dụ: Tài khoản bán hàng'}
            onChange={(event) => {
              setLabel(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
          />
          {error && <p className="mt-1.5 text-[11.5px] text-danger">{error}</p>}
        </div>

        {service === 'muse' && (
          <div className="flex items-center justify-between rounded-lg border border-border bg-white/[0.02] px-3 py-2.5">
            <div>
              <div className="text-[12px] font-medium text-text">Số phiên song song</div>
              <div className="mt-0.5 text-[10.5px] text-faint">Mỗi phiên là một làn riêng, tối đa 2 phiên.</div>
            </div>
            <NumberInput value={sessions} min={1} max={2} onChange={setSessions} aria-label="Số phiên Muse" />
          </div>
        )}

        {service === 'firefly' && (
          <div className="flex items-center justify-between rounded-lg border border-border bg-white/[0.02] px-3 py-2.5">
            <div>
              <div className="text-[12px] font-medium text-text">Tài khoản Adobe Pro</div>
              <div className="mt-0.5 text-[10.5px] text-faint">Bật nếu tài khoản có gói trả phí.</div>
            </div>
            <Switch checked={isPro} onCheckedChange={setIsPro} label="Tài khoản Adobe Pro" />
          </div>
        )}

        <div className="rounded-lg border border-info/20 bg-info/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          Food Tool sẽ tạo thư mục Chrome riêng cho tài khoản này. Bạn đăng nhập một lần trong cửa sổ đó, các lần sau dùng
          lại.
        </div>
      </div>
    </Dialog>
  )
}

function RemoveAccountDialog({ account, onClose }: { account: Account | null; onClose: () => void }): JSX.Element {
  const remove = useRemoveAccount()
  return (
    <ConfirmDialog
      open={Boolean(account)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Xoá tài khoản “${account?.label ?? ''}”?`}
      body={
        <>
          Phiên đăng nhập và thư mục Chrome riêng của tài khoản này sẽ bị xoá khỏi ổ dữ liệu. Bạn sẽ cần đăng nhập lại nếu
          thêm lại sau.
        </>
      }
      confirmLabel="Xoá tài khoản"
      tone="danger"
      loading={remove.isPending}
      onConfirm={() => {
        if (!account) return
        remove.mutate(account.id, {
          onSuccess: () => {
            toast({ kind: 'success', message: `Đã xoá “${account.label}”` })
            onClose()
          },
          onError: (error) => toast({ kind: 'error', message: errorText(error) })
        })
      }}
    />
  )
}
