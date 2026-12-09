import { useEffect, useState, type ReactNode } from 'react'
import * as Tabs from '@radix-ui/react-tabs'
import {
  Compass,
  Database,
  FolderOpen,
  Gauge,
  HardDrive,
  MonitorCog,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  SlidersHorizontal,
  Volume2,
  Wand2
} from 'lucide-react'
import { Page, PageHeader } from '@/components/layout/Page'
import {
  Button,
  FieldLabel,
  Input,
  NumberInput,
  Select,
  Skeleton,
  SwitchRow
} from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/Dialog'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { DEFAULT_SETTINGS, APP_VERSION } from '@shared/constants'
import type { AppSettings } from '@shared/types'
import { cn } from '@/lib/cn'

type GroupKey = keyof AppSettings

const SECTIONS = [
  { id: 'data', label: 'Dữ liệu', icon: Database },
  { id: 'browser', label: 'Trình duyệt', icon: Compass },
  { id: 'speed', label: 'Tốc độ & chờ', icon: Gauge },
  { id: 'media', label: 'Ảnh & video', icon: Wand2 },
  { id: 'system', label: 'Hệ thống', icon: MonitorCog }
] as const

const APP_MANAGED_KEYS: GroupKey[] = ['dataRoot', 'onboardingStep', 'onboardingDone']
const USER_KEYS = (Object.keys(DEFAULT_SETTINGS) as GroupKey[]).filter((key) => !APP_MANAGED_KEYS.includes(key))

export function SettingsPage(): JSX.Element {
  const settings = useSettings()
  const save = useSaveSettings()
  const [draft, setDraft] = useState<AppSettings | null>(null)
  const [resetOpen, setResetOpen] = useState(false)
  const [dataRoot, setDataRoot] = useState('')

  useEffect(() => {
    if (settings.data) {
      setDraft(settings.data)
      setDataRoot(settings.data.dataRoot)
    }
  }, [settings.data])

  const patch = <K extends GroupKey>(key: K, value: AppSettings[K]): void => {
    setDraft((current) => (current ? { ...current, [key]: value } : current))
  }

  const persist = async (keys: GroupKey[], overrides?: Partial<AppSettings>): Promise<void> => {
    if (!draft) return
    const payload: Partial<AppSettings> = {}
    for (const key of keys) {
      ;(payload as Record<string, unknown>)[key] = overrides?.[key] ?? draft[key]
    }
    try {
      await save.mutateAsync(payload)
      toast({ kind: 'success', message: 'Đã lưu cài đặt' })
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    }
  }

  const runIsolationCheck = async (): Promise<void> => {
    try {
      const result = await api.diag.browserIsolation()
      if (!result.ok) {
        toast({ kind: 'error', message: result.error.messageVi, detail: result.error.fixHint })
        return
      }
      const report = result.data
      if (report.foreignPorts.length > 0) {
        toast({
          kind: 'warning',
          message: `Có chương trình khác đang mở cổng ${report.foreignPorts.join(', ')}`,
          detail: 'FoodClip không kết nối và không tắt chương trình đó.'
        })
      } else if (report.ok) {
        toast({ kind: 'success', message: `Cách ly đúng · ${report.sessions.length} phiên của FoodClip` })
      } else {
        toast({ kind: 'warning', message: 'Chưa có phiên Chrome nào để kiểm tra cách ly' })
      }
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    }
  }

  if (settings.isLoading || !draft) {
    return (
      <Page>
        <Skeleton className="mb-6 h-16 w-[480px]" />
        <Skeleton className="h-[520px] w-full rounded-card" />
      </Page>
    )
  }

  return (
    <Page>
      <PageHeader
        eyebrow="Cấu hình máy"
        title="Cài đặt"
        description="Những lựa chọn dưới đây áp dụng cho mọi dự án. Bạn có thể đổi bất cứ lúc nào, không ảnh hưởng dữ liệu đã làm."
        actions={
          <>
            <Button variant="ghost" leftIcon={RotateCcw} onClick={() => setResetOpen(true)}>
              Về mặc định
            </Button>
            <Button variant="primary" leftIcon={Save} loading={save.isPending} onClick={() => void persist(USER_KEYS)}>
              Lưu tất cả
            </Button>
          </>
        }
      />

      <Tabs.Root defaultValue="data" className="grid gap-4 lg:grid-cols-[190px_1fr]">
        <Tabs.List className="flex h-fit flex-row gap-1 rounded-xl border border-border bg-card/60 p-1.5 lg:flex-col">
          {SECTIONS.map((section) => {
            const Icon = section.icon
            return (
              <Tabs.Trigger
                key={section.id}
                value={section.id}
                className={cn(
                  'flex h-9 flex-1 items-center gap-2.5 rounded-lg px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-white/[0.04] hover:text-text lg:flex-none',
                  'data-[state=active]:bg-white/[0.07] data-[state=active]:text-text'
                )}
              >
                <Icon className="h-4 w-4 text-faint" />
                {section.label}
              </Tabs.Trigger>
            )
          })}
        </Tabs.List>

        <div>
          <Tabs.Content value="data" className="space-y-4 outline-none">
            <SettingsCard title="Nơi lưu dữ liệu" hint="Toàn bộ dự án, ảnh, video nằm ở đây. Không đặt trên ổ C.">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[300px] flex-1">
                  <FieldLabel>Thư mục hiện tại</FieldLabel>
                  <Input value={dataRoot} readOnly leading={<HardDrive className="h-3.5 w-3.5" />} />
                </div>
                <Button
                  variant="secondary"
                  leftIcon={FolderOpen}
                  onClick={() => {
                    void api.app.chooseDataRoot().then((result) => {
                      if (result.ok && result.data) {
                        setDataRoot(result.data)
                        toast({
                          kind: 'success',
                          message: 'Đã ghi nhớ thư mục mới',
                          detail: 'Cần mở lại FoodClip để áp dụng hoàn toàn.',
                          action: { label: 'Mở lại ngay', onClick: () => void api.app.relaunch() }
                        })
                      }
                    })
                  }}
                >
                  Chọn thư mục
                </Button>
                <Button
                  variant="ghost"
                  leftIcon={FolderOpen}
                  onClick={() => void api.app.openPath(dataRoot)}
                >
                  Mở
                </Button>
              </div>
              <div className="mt-3 rounded-lg border border-info/20 bg-info/[0.05] px-3 py-2 text-[11px] leading-relaxed text-muted">
                FoodClip chỉ ghi một tệp nhỏ trên ổ C để nhớ đường dẫn. Mọi dữ liệu nặng đều nằm trong thư mục bạn chọn.
              </div>
            </SettingsCard>

            <SettingsCard title="Dung lượng & nhật ký" hint="Giữ máy đủ chỗ trước khi xuất video.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel hint="GB">Cảnh báo khi ổ còn dưới</FieldLabel>
                  <NumberInput value={draft.minFreeGb} min={2} max={100} suffix="GB" onChange={(value) => patch('minFreeGb', value)} />
                </div>
                <div>
                  <FieldLabel hint="ngày">Giữ nhật ký trong</FieldLabel>
                  <NumberInput value={draft.logsDays} min={3} max={90} suffix="ngày" onChange={(value) => patch('logsDays', value)} />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void persist(['minFreeGb', 'logsDays'])} loading={save.isPending}>
                  Lưu mục này
                </Button>
                <Button size="sm" variant="ghost" leftIcon={FolderOpen} onClick={() => void api.diag.openLogFolder()}>
                  Mở nhật ký
                </Button>
              </div>
            </SettingsCard>
          </Tabs.Content>

          <Tabs.Content value="browser" className="space-y-4 outline-none">
            <SettingsCard title="Google Chrome" hint="FoodClip dùng Chrome thật của máy, mỗi tài khoản một thư mục riêng.">
              <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
                <div>
                  <FieldLabel hint="để trống nếu tự tìm">Đường dẫn Chrome</FieldLabel>
                  <Input
                    value={draft.chromePath}
                    placeholder="Tự tìm trong Program Files"
                    onChange={(event) => patch('chromePath', event.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel hint="ví dụ 1440x920">Kích thước cửa sổ</FieldLabel>
                  <Input value={draft.chromeWindowSize} onChange={(event) => patch('chromeWindowSize', event.target.value)} />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void persist(['chromePath', 'chromeWindowSize'])}>
                  Lưu mục này
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void runIsolationCheck()}>
                  Kiểm tra cách ly
                </Button>
              </div>
            </SettingsCard>

            <SettingsCard title="Giữ cửa sổ trình duyệt" hint="Chọn cách FoodClip đóng trình duyệt sau khi làm xong.">
              <SwitchRow
                checked={draft.keepBrowserOpen}
                onCheckedChange={(value) => {
                  patch('keepBrowserOpen', value)
                  void persist(['keepBrowserOpen'])
                }}
                title="Giữ trình duyệt mở sau khi xong"
                description="Tiện cho lần làm tiếp, nhưng tốn RAM hơn."
              />
              <div className="flex items-center justify-between border-t border-border/70 py-3">
                <div>
                  <div className="text-[13px] font-medium text-text">Chế độ Gemini</div>
                  <div className="mt-0.5 text-[12px] text-muted">Dùng Gem trên web là cách miễn phí và ổn định nhất.</div>
                </div>
                <Select
                  value={draft.geminiMode}
                  onChange={(event) => patch('geminiMode', event.target.value as AppSettings['geminiMode'])}
                  className="w-[180px]"
                >
                  <option value="web">Gem trên web</option>
                  <option value="api">Khoá API riêng</option>
                </Select>
              </div>
            </SettingsCard>
          </Tabs.Content>

          <Tabs.Content value="speed" className="space-y-4 outline-none">
            <SettingsCard title="Nhịp thao tác" hint="Chậm một chút sẽ an toàn hơn với dịch vụ. Đừng đặt quá thấp.">
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <FieldLabel hint="mili giây">Chờ tối thiểu</FieldLabel>
                  <NumberInput value={draft.navDelayMin} min={300} max={10000} step={100} suffix="ms" onChange={(value) => patch('navDelayMin', value)} />
                </div>
                <div>
                  <FieldLabel hint="mili giây">Chờ tối đa</FieldLabel>
                  <NumberInput value={draft.navDelayMax} min={500} max={15000} step={100} suffix="ms" onChange={(value) => patch('navDelayMax', value)} />
                </div>
                <div>
                  <FieldLabel hint="mili giây">Chờ một thao tác</FieldLabel>
                  <NumberInput value={draft.actionTimeoutMs} min={5000} max={120000} step={1000} suffix="ms" onChange={(value) => patch('actionTimeoutMs', value)} />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void persist(['navDelayMin', 'navDelayMax', 'actionTimeoutMs'])}>
                  Lưu mục này
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={RefreshCw}
                  onClick={() => {
                    patch('navDelayMin', 1500)
                    patch('navDelayMax', 3500)
                    patch('actionTimeoutMs', 20000)
                  }}
                >
                  Về mặc định
                </Button>
              </div>
            </SettingsCard>

            <SettingsCard title="Câu lệnh cho Gem" hint="FoodClip gửi đúng câu lệnh này sau khi tải ảnh lên Gem.">
              <div className="space-y-3">
                <div>
                  <FieldLabel hint="Bước 2">Lệnh prompt ảnh</FieldLabel>
                  <Input
                    value={draft.geminiImageCommand}
                    onChange={(event) => patch('geminiImageCommand', event.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel hint="bước Prompt video">Lệnh prompt video</FieldLabel>
                  <Input
                    value={draft.geminiVideoCommand}
                    onChange={(event) => patch('geminiVideoCommand', event.target.value)}
                  />
                </div>
                <div>
                  <FieldLabel hint="tuỳ chọn">Lệnh mở đầu</FieldLabel>
                  <Input
                    value={draft.geminiStartCommand}
                    onChange={(event) => patch('geminiStartCommand', event.target.value)}
                  />
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void persist(['geminiImageCommand', 'geminiVideoCommand', 'geminiStartCommand'])}
                >
                  Lưu mục này
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={RotateCcw}
                  onClick={() => {
                    patch('geminiImageCommand', DEFAULT_SETTINGS.geminiImageCommand)
                    patch('geminiVideoCommand', DEFAULT_SETTINGS.geminiVideoCommand)
                    patch('geminiStartCommand', DEFAULT_SETTINGS.geminiStartCommand)
                  }}
                >
                  Về câu lệnh chuẩn
                </Button>
              </div>
            </SettingsCard>
          </Tabs.Content>

          <Tabs.Content value="media" className="space-y-4 outline-none">
            <SettingsCard
              title="Xoá logo bằng Adobe Firefly"
              hint="Bật lên quy trình thành 8 bước, xoá logo là Bước 4. Mặc định tắt để giữ 7 bước."
            >
              <SwitchRow
                checked={draft.removeLogo}
                onCheckedChange={(value) => {
                  patch('removeLogo', value)
                  void persist(['removeLogo'], { removeLogo: value })
                }}
                title="Bật bước xoá logo"
                description="Firefly tự quét đúng vùng logo đã khai báo cho mọi ảnh rồi tải kết quả về."
              />
              <div className="grid gap-4 border-t border-border/70 pt-3 sm:grid-cols-2">
                <div>
                  <FieldLabel hint="vị trí logo trên ảnh">Vùng logo</FieldLabel>
                  <Select
                    value={draft.fireflyLogoPosition}
                    onChange={(event) =>
                      patch('fireflyLogoPosition', event.target.value as AppSettings['fireflyLogoPosition'])
                    }
                    disabled={!draft.removeLogo}
                  >
                    <option value="duoi_phai">Góc dưới bên phải</option>
                    <option value="duoi_trai">Góc dưới bên trái</option>
                    <option value="tren_phai">Góc trên bên phải</option>
                    <option value="tren_trai">Góc trên bên trái</option>
                    <option value="giua">Chính giữa</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel hint="% cạnh ảnh">Cỡ vùng logo</FieldLabel>
                  <NumberInput
                    value={draft.fireflyLogoSize}
                    min={5}
                    max={60}
                    suffix="%"
                    onChange={(value) => patch('fireflyLogoSize', value)}
                  />
                </div>
              </div>
              <div className="mt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void persist(['removeLogo', 'fireflyLogoPosition', 'fireflyLogoSize', 'fireflyUrl'])}
                >
                  Lưu mục này
                </Button>
              </div>
            </SettingsCard>

            <SettingsCard title="Dịch vụ tạo ảnh và video" hint="Giới hạn song song giúp tài khoản không bị khoá tạm thời.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel hint="ảnh">Số ảnh mỗi cảnh (Flow)</FieldLabel>
                  <NumberInput value={draft.flowImagesPerScene} min={1} max={8} onChange={(value) => patch('flowImagesPerScene', value)} />
                </div>
                <div>
                  <FieldLabel hint="tab">Số tab Flow cùng lúc</FieldLabel>
                  <NumberInput value={draft.flowMaxTabs} min={1} max={4} onChange={(value) => patch('flowMaxTabs', value)} />
                </div>
                <div>
                  <FieldLabel hint="lượt/ngày">Giới hạn Firefly mỗi ngày</FieldLabel>
                  <NumberInput value={draft.fireflyDailyLimit} min={1} max={20} onChange={(value) => patch('fireflyDailyLimit', value)} />
                </div>
                <div>
                  <FieldLabel hint="pixel">Cỡ cọ xoá logo (Firefly)</FieldLabel>
                  <NumberInput value={draft.fireflyBrush} min={8} max={64} suffix="px" onChange={(value) => patch('fireflyBrush', value)} />
                </div>
                <div>
                  <FieldLabel hint="video">Số video mỗi làn Muse</FieldLabel>
                  <NumberInput value={draft.museMaxPerLane} min={1} max={4} onChange={(value) => patch('museMaxPerLane', value)} />
                </div>
                <div>
                  <FieldLabel hint="giây">Độ dài mỗi clip Muse</FieldLabel>
                  <NumberInput value={draft.museClipSeconds} min={4} max={8} suffix="giây" onChange={(value) => patch('museClipSeconds', value)} />
                </div>
              </div>
              <div className="mt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void persist(['flowImagesPerScene', 'flowMaxTabs', 'fireflyDailyLimit', 'fireflyBrush', 'museMaxPerLane', 'museClipSeconds'])}
                >
                  Lưu mục này
                </Button>
              </div>
            </SettingsCard>

            <SettingsCard title="Tách cảnh & chống trùng" hint="Dùng khi video nguồn có nhiều cảnh giống nhau.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel hint="0,10 – 0,60">Ngưỡng tách cảnh</FieldLabel>
                  <Input
                    type="number"
                    step={0.05}
                    min={0.1}
                    max={0.6}
                    value={draft.sceneThreshold}
                    onChange={(event) => patch('sceneThreshold', Number(event.target.value))}
                  />
                </div>
                <div>
                  <FieldLabel hint="giây">Cảnh ngắn nhất</FieldLabel>
                  <Input
                    type="number"
                    step={0.1}
                    min={0.2}
                    max={3}
                    value={draft.sceneMinDuration}
                    onChange={(event) => patch('sceneMinDuration', Number(event.target.value))}
                  />
                </div>
              </div>
              <div className="mt-3">
                <Button size="sm" variant="secondary" onClick={() => void persist(['sceneThreshold', 'sceneMinDuration', 'duplicateThreshold'])}>
                  Lưu mục này
                </Button>
              </div>
            </SettingsCard>
          </Tabs.Content>

          <Tabs.Content value="system" className="space-y-4 outline-none">
            <SettingsCard title="Thông báo & khởi động" hint="FoodClip không gửi dữ liệu đi đâu. Thông báo chỉ hiện trên máy.">
              <SwitchRow
                checked={draft.soundOnAttention}
                onCheckedChange={(value) => {
                  patch('soundOnAttention', value)
                  void persist(['soundOnAttention'])
                }}
                title="Phát tiếng khi cần bạn xử lý"
                description="Một tiếng ngắn khi máy dừng chờ bạn đăng nhập hoặc xác minh."
              />
              <SwitchRow
                checked={draft.autoLaunch}
                onCheckedChange={(value) => {
                  patch('autoLaunch', value)
                  void persist(['autoLaunch'])
                }}
                title="Mở cùng Windows"
                description="Tự mở FoodClip khi bạn đăng nhập máy."
              />
            </SettingsCard>

            <SettingsCard title="Xuất video" hint="Chọn cách mã hoá phù hợp với máy của bạn.">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <FieldLabel>Bộ mã hoá</FieldLabel>
                  <Select
                    value={draft.hardwareEncode}
                    onChange={(event) => patch('hardwareEncode', event.target.value as AppSettings['hardwareEncode'])}
                  >
                    <option value="auto">Tự chọn tốt nhất</option>
                    <option value="nvenc">Card NVIDIA</option>
                    <option value="qsv">Card Intel</option>
                    <option value="cpu">Bằng CPU</option>
                  </Select>
                </div>
                <div>
                  <FieldLabel hint="để trống = trong dự án">Thư mục xuất mặc định</FieldLabel>
                  <Input value={draft.exportDir} placeholder="08_xuat trong từng dự án" onChange={(event) => patch('exportDir', event.target.value)} />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => void persist(['hardwareEncode', 'exportDir'])}>
                  Lưu mục này
                </Button>
                <Button size="sm" variant="ghost" leftIcon={Volume2} onClick={() => toast({ kind: 'info', message: 'Âm thanh thử đang bật' })}>
                  Thử âm thanh
                </Button>
              </div>
            </SettingsCard>

            <SettingsCard title="Về FoodClip" hint="Miễn phí, không đăng nhập, không gửi dữ liệu.">
              <div className="grid gap-2 text-[11.5px] text-muted sm:grid-cols-2">
                <span>Phiên bản {APP_VERSION} · Bản thử</span>
                <span className="truncate">Dữ liệu: {dataRoot}</span>
                <span>Giấy phép MIT</span>
                <span>Chạy trên Windows 10/11</span>
              </div>
            </SettingsCard>
          </Tabs.Content>
        </div>
      </Tabs.Root>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Đưa cài đặt về mặc định?"
        body="Các lựa chọn về tốc độ, dịch vụ và xuất video sẽ trở về ban đầu. Dự án và dữ liệu của bạn không bị ảnh hưởng."
        confirmLabel="Về mặc định"
        tone="danger"
        onConfirm={() => {
          void api.settings
            .resetGroup(USER_KEYS)
            .then((result) => {
              if (result.ok) {
                setDraft(result.data)
                toast({ kind: 'success', message: 'Đã đưa cài đặt về mặc định' })
              }
            })
            .finally(() => setResetOpen(false))
        }}
      />
    </Page>
  )
}

function SettingsCard({
  title,
  hint,
  children
}: {
  title: string
  hint?: string
  children: ReactNode
}): JSX.Element {
  return (
    <section className="card px-4 py-4">
      <div className="mb-3.5 flex items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-text">
            <Settings2 className="h-3.5 w-3.5 text-faint" />
            {title}
          </h3>
          {hint && <p className="mt-1 text-[11px] text-faint">{hint}</p>}
        </div>
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-faint/60" />
      </div>
      {children}
    </section>
  )
}
