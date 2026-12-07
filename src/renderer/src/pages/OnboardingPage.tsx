import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowRight,
  Check,
  Compass,
  Database,
  FolderOpen,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Wand2
} from 'lucide-react'
import { LogoMark } from '@/components/brand/Logo'
import { Button, Chip, FieldLabel, Input } from '@/components/ui/primitives'
import { api, errorText } from '@/lib/bridge'
import { formatBytes } from '@/lib/format'
import { toast, useUi } from '@/stores/ui'
import { qk, useOnboarding, useSystemStatus } from '@/hooks/useData'
import { useQueryClient } from '@tanstack/react-query'
import { cn } from '@/lib/cn'
import { APP_VERSION } from '@shared/constants'

const TOTAL = 4

export function OnboardingPage(): JSX.Element {
  const onboarding = useOnboarding()
  const status = useSystemStatus()
  const navigate = useUi((state) => state.navigate)
  const queryClient = useQueryClient()
  const [step, setStep] = useState(1)
  const [dataRoot, setDataRoot] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (onboarding.data) {
      setStep(Math.min(TOTAL, Math.max(1, onboarding.data.step)))
      setDataRoot(onboarding.data.dataRoot ?? '')
    }
  }, [onboarding.data])

  const persistStep = async (next: number): Promise<void> => {
    setStep(next)
    try {
      await api.onboarding.setStep(next)
    } catch {
      // Non-critical; the local step still works for this session.
    }
  }

  const finish = async (): Promise<void> => {
    setSaving(true)
    try {
      await api.onboarding.complete()
      queryClient.setQueryData(qk.onboarding, {
        step: 5,
        done: true,
        dataRoot: dataRoot || null
      })
      void queryClient.invalidateQueries({ queryKey: qk.onboarding })
      toast({ kind: 'success', message: 'Mọi thứ đã sẵn sàng', detail: 'Hãy tạo dự án đầu tiên của bạn.' })
      navigate({ name: 'home' })
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    } finally {
      setSaving(false)
    }
  }

  const chooseRoot = async (): Promise<void> => {
    const result = await api.app.chooseDataRoot()
    if (result.ok && result.data) {
      setDataRoot(result.data)
      toast({ kind: 'success', message: 'Đã chọn nơi lưu dữ liệu' })
    } else if (!result.ok) {
      toast({ kind: 'error', message: result.error.messageVi })
    }
  }

  return (
    <div className="app-glow flex h-full items-stretch bg-app">
      <aside className="relative hidden w-[42%] max-w-[560px] shrink-0 flex-col justify-between overflow-hidden border-r border-border/70 bg-[#0B0D12] p-9 lg:flex">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(520px_420px_at_20%_0%,rgba(255,122,26,.16),transparent_62%),radial-gradient(520px_420px_at_100%_100%,rgba(255,61,110,.13),transparent_60%)]" />
        <div className="relative">
          <div className="flex items-center gap-2.5">
            <LogoMark size={34} />
            <span className="text-[18px] font-bold tracking-[-0.02em]">
              <span className="text-gradient">food</span> <span className="font-medium text-text">tool</span>
            </span>
          </div>
          <h1 className="mt-10 max-w-sm text-[30px] font-bold leading-[1.15] tracking-[-0.03em] text-text">
            Xưởng làm video đồ ăn vặt, ngay trên máy bạn.
          </h1>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-muted">
            Từ một link TikTok đến video dọc hoàn chỉnh: tách cảnh, viết prompt, tạo ảnh, tạo video và lồng giọng đọc.
          </p>
          <div className="mt-8 space-y-3">
            {[
              { icon: ShieldCheck, text: 'Dùng Chrome thật, phiên riêng cho từng tài khoản' },
              { icon: HardDrive, text: 'Dữ liệu nặng nằm trên ổ bạn chọn, không trên ổ C' },
              { icon: Sparkles, text: 'Kỹ năng viết một lần, dùng cho mọi dự án' },
              { icon: Wand2, text: 'Miễn phí, không đăng nhập, không gửi dữ liệu' }
            ].map((item) => {
              const Icon = item.icon
              return (
                <div key={item.text} className="flex items-center gap-3 text-[12px] text-muted">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-white/[0.03] text-accent">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  {item.text}
                </div>
              )
            })}
          </div>
        </div>
        <div className="relative flex items-center gap-2 text-[10.5px] text-faint">
          <span className="h-1.5 w-1.5 rounded-full bg-success" />
          Sẵn sàng trên Windows 10/11 · Bản {APP_VERSION}
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 items-center justify-between border-b border-border/60 px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <LogoMark size={24} />
            <span className="text-[13px] font-semibold text-text">Food Tool</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {Array.from({ length: TOTAL }, (_, index) => (
              <span
                key={index}
                className={cn(
                  'h-1.5 rounded-full transition-all duration-300',
                  index + 1 === step ? 'w-6 bg-accent-gradient' : index + 1 < step ? 'w-3 bg-success/70' : 'w-3 bg-white/10'
                )}
              />
            ))}
            <span className="ml-2 text-[10.5px] text-faint">
              {step}/{TOTAL}
            </span>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-y-auto px-6 py-8">
          <div className="w-full max-w-[560px]">
            {step === 1 && (
              <StepShell
                eyebrow="Chào mừng"
                title="Bắt đầu trong 2 phút"
                body="Food Tool sẽ hướng dẫn bạn chọn chỗ lưu dữ liệu, kiểm tra Chrome và làm quen với kỹ năng viết prompt. Không cần tài khoản Food Tool."
              >
                <div className="space-y-2.5">
                  {[
                    { icon: Database, title: 'Chọn nơi lưu dữ liệu', body: 'Mặc định là E:\\FoodTool. Có thể đổi sang ổ còn nhiều chỗ.' },
                    { icon: Compass, title: 'Kiểm tra Google Chrome', body: 'Chrome thật trên máy bạn, mỗi tài khoản một phiên riêng.' },
                    { icon: Sparkles, title: 'Xem bộ kỹ năng mẫu', body: 'Ba kỹ năng có sẵn để bạn sửa theo phong cách của mình.' }
                  ].map((item) => {
                    const Icon = item.icon
                    return (
                      <div key={item.title} className="flex items-start gap-3 rounded-xl border border-border bg-card/60 px-4 py-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/20 bg-accent/[0.08] text-accent">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div>
                          <div className="text-[12px] font-semibold text-text">{item.title}</div>
                          <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.body}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="mt-7 flex items-center gap-2">
                  <Button variant="primary" size="lg" rightIcon={ArrowRight} onClick={() => void persistStep(2)}>
                    Bắt đầu thiết lập
                  </Button>
                  <Button variant="ghost" size="lg" onClick={() => void finish()}>
                    Bỏ qua, vào luôn
                  </Button>
                </div>
              </StepShell>
            )}

            {step === 2 && (
              <StepShell
                eyebrow="Bước 1 · Dữ liệu"
                title="Chọn nơi lưu dữ liệu"
                body="Mọi dự án, ảnh, video và nhật ký sẽ nằm trong thư mục này. Food Tool chỉ để một tệp nhỏ trên ổ C để nhớ đường dẫn."
              >
                <div className="rounded-xl border border-border bg-card/60 px-4 py-4">
                  <FieldLabel hint="nên chọn ổ còn nhiều chỗ">Thư mục dữ liệu</FieldLabel>
                  <div className="flex items-center gap-2">
                    <Input value={dataRoot} readOnly leading={<HardDrive className="h-3.5 w-3.5" />} />
                    <Button variant="secondary" leftIcon={FolderOpen} onClick={() => void chooseRoot()}>
                      Chọn
                    </Button>
                  </div>
                  <div className="mt-3 rounded-lg border border-info/20 bg-info/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-muted">
                    Nếu chọn thư mục khác, Food Tool cần mở lại để áp dụng. Dữ liệu cũ vẫn giữ nguyên tại chỗ cũ.
                  </div>
                  {status.data?.disk && (
                    <div className="mt-3 flex items-center justify-between rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2 text-[11px]">
                      <span className="text-muted">Ổ hiện tại còn trống</span>
                      <span className={status.data.disk.low ? 'font-semibold text-warning' : 'font-semibold text-text'}>
                        {formatBytes(status.data.disk.freeBytes)}
                      </span>
                    </div>
                  )}
                </div>
                <NavRow onBack={() => void persistStep(1)}>
                  <Button variant="primary" rightIcon={ArrowRight} onClick={() => void persistStep(3)} disabled={!dataRoot}>
                    Tiếp tục
                  </Button>
                </NavRow>
              </StepShell>
            )}

            {step === 3 && (
              <StepShell
                eyebrow="Bước 2 · Trình duyệt"
                title="Kiểm tra Google Chrome"
                body="Food Tool dùng Chrome thật trên máy bạn. Mỗi tài khoản sẽ có một thư mục riêng, không dùng chung với Chrome bạn đang mở."
              >
                <div className="rounded-xl border border-border bg-card/60 px-4 py-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-white/[0.03] text-[#7DD8FA]">
                        <Compass className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-[12.5px] font-semibold text-text">Google Chrome</div>
                        <div className="mt-0.5 max-w-[380px] truncate text-[10.5px] text-faint">
                          {status.data?.chrome.path ?? status.data?.chrome.detail ?? 'đang tìm…'}
                        </div>
                      </div>
                    </div>
                    {status.data?.chrome.ok ? (
                      <Chip tone="success" icon={Check}>
                        đã tìm thấy
                      </Chip>
                    ) : (
                      <Chip tone="warning">chưa tìm thấy</Chip>
                    )}
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-3">
                    {[
                      { title: 'Chrome riêng', body: 'Không đụng Chrome đang mở.' },
                      { title: 'Thư mục riêng', body: 'Mỗi tài khoản một nơi.' },
                      { title: 'Không cổng lạ', body: 'Chỉ nối đúng phiên của app.' }
                    ].map((item) => (
                      <div key={item.title} className="rounded-lg border border-border/70 bg-white/[0.02] px-2.5 py-2">
                        <div className="text-[10.5px] font-medium text-text">{item.title}</div>
                        <div className="mt-0.5 text-[9.5px] text-faint">{item.body}</div>
                      </div>
                    ))}
                  </div>
                  {!status.data?.chrome.ok && (
                    <div className="mt-3 text-[11px] leading-relaxed text-warning">
                      Chưa thấy Chrome. Bạn vẫn có thể vào app, nhưng các bước tự động cần Chrome. Hãy cài Chrome hoặc chọn
                      đường dẫn trong Cài đặt.
                    </div>
                  )}
                </div>
                <NavRow onBack={() => void persistStep(2)}>
                  <Button variant="primary" rightIcon={ArrowRight} onClick={() => void persistStep(4)}>
                    Tiếp tục
                  </Button>
                </NavRow>
              </StepShell>
            )}

            {step === 4 && (
              <StepShell
                eyebrow="Bước 3 · Kỹ năng"
                title="Bộ kỹ năng đã sẵn sàng"
                body="Ba kỹ năng mẫu đã được cài. Bạn có thể đọc, sửa và gắn link Gem riêng bất cứ lúc nào trong mục Kỹ năng."
              >
                <div className="space-y-2">
                  {[
                    { name: 'Biên kịch ảnh sản phẩm', desc: 'Viết prompt ảnh cho từng cảnh, giữ sản phẩm là tâm điểm.' },
                    { name: 'Đạo diễn video', desc: 'Viết chuyển động máy quay và hành động cho từng cảnh.' },
                    { name: 'Biên tập lời bán hàng', desc: 'Viết lời đọc ngắn, tự nhiên, đúng giọng tiếng Việt.' }
                  ].map((item) => (
                    <div key={item.name} className="flex items-center gap-3 rounded-xl border border-border bg-card/60 px-4 py-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-success/25 bg-success/[0.09] text-success">
                        <Check className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold text-text">{item.name}</div>
                        <div className="mt-0.5 text-[11px] text-muted">{item.desc}</div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-xl border border-accent/20 bg-accent-soft px-4 py-3 text-[11.5px] leading-relaxed text-[#F0C9AE]">
                  Bạn có thể sửa kỹ năng sau. Food Tool giữ lại phiên bản cũ để quay lại nếu cần.
                </div>
                <NavRow onBack={() => void persistStep(3)}>
                  <Button variant="primary" size="lg" leftIcon={Wand2} rightIcon={ArrowRight} loading={saving} onClick={() => void finish()}>
                    Vào xưởng làm video
                  </Button>
                </NavRow>
              </StepShell>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

function StepShell({
  eyebrow,
  title,
  body,
  children
}: {
  eyebrow: string
  title: string
  body: string
  children: ReactNode
}): JSX.Element {
  return (
    <div>
      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-accent/85">{eyebrow}</div>
      <h2 className="text-[24px] font-bold leading-tight tracking-[-0.025em] text-text">{title}</h2>
      <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{body}</p>
      <div className="mt-5">{children}</div>
    </div>
  )
}

function NavRow({ onBack, children }: { onBack: () => void; children: ReactNode }): JSX.Element {
  return (
    <div className="mt-7 flex items-center justify-between">
      <Button variant="ghost" onClick={onBack}>
        Quay lại
      </Button>
      {children}
    </div>
  )
}
