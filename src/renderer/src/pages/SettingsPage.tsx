import { useEffect, useState, type ReactNode } from 'react'
import {
  CheckCircle2,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
  Sparkles
} from 'lucide-react'
import { Page, PageHeader } from '@/components/layout/Page'
import { Button, Chip, FieldLabel, Input, Skeleton } from '@/components/ui/primitives'
import { useSaveSettings, useSettings } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { toast } from '@/stores/ui'
import { useUpdateStore } from '@/stores/update'
import { APP_VERSION } from '@shared/constants'
import type { AppSettings } from '@shared/types'

export function SettingsPage(): JSX.Element {
  const settings = useSettings()
  const save = useSaveSettings()
  const [draft, setDraft] = useState<AppSettings | null>(null)
  const [dataRoot, setDataRoot] = useState('')
  const update = useUpdateStore((state) => state.info)
  const checking = useUpdateStore((state) => state.checking)
  const updating = useUpdateStore((state) => state.updating)
  const checkUpdate = useUpdateStore((state) => state.check)
  const updateNow = useUpdateStore((state) => state.updateNow)

  useEffect(() => {
    if (settings.data) {
      setDraft(settings.data)
      setDataRoot(settings.data.dataRoot)
    }
  }, [settings.data])

  const saveRepo = async (): Promise<void> => {
    if (!draft) return
    try {
      await save.mutateAsync({ updateRepo: draft.updateRepo.trim() })
      toast({ kind: 'success', message: 'Đã lưu kho cập nhật' })
    } catch (error) {
      toast({ kind: 'error', message: errorText(error) })
    }
  }

  const checkVersion = async (): Promise<void> => {
    if (draft) await saveRepo()
    await checkUpdate(false)
  }

  if (settings.isLoading || !draft) {
    return (
      <Page>
        <Skeleton className="mb-6 h-16 w-[480px]" />
        <Skeleton className="h-[320px] w-full rounded-card" />
      </Page>
    )
  }

  const state = update?.state ?? 'chua_kiem_tra'

  return (
    <Page>
      <PageHeader
        eyebrow="Thiết lập chung"
        title="Cài đặt"
        description="Chỉ những thiết lập dùng chung nằm ở đây. Thông số từng dịch vụ và câu lệnh Gem đã được đặt ngay trong bước làm việc tương ứng."
        actions={
          <Button variant="primary" leftIcon={RefreshCw} loading={checking} onClick={() => void checkVersion()}>
            Kiểm tra phiên bản mới
          </Button>
        }
      />

      <div className="space-y-4">
        <SettingsCard
          title="Cập nhật phiên bản"
          hint="FoodClip tự báo khi có bản mới. Bạn cũng có thể kiểm tra tay bất cứ lúc nào, hoặc bấm Ctrl+R."
        >
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
            <div>
              <FieldLabel hint="dạng ten-tai-khoan/FoodClip">Kho phát hành GitHub</FieldLabel>
              <Input
                value={draft.updateRepo}
                placeholder="vi-du: ten-tai-khoan/FoodClip"
                onChange={(event) => setDraft({ ...draft, updateRepo: event.target.value })}
                onBlur={() => void saveRepo()}
              />
            </div>
            <div className="flex flex-col justify-end">
              <FieldLabel hint="bản đang chạy">Phiên bản hiện tại</FieldLabel>
              <div className="flex h-10 items-center rounded-control border border-border bg-input px-3 text-[13px] font-medium text-text">
                {APP_VERSION}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={checking ? Loader2 : RefreshCw}
              loading={checking}
              onClick={() => void checkVersion()}
            >
              Kiểm tra ngay
            </Button>
            <Button
              size="sm"
              variant="primary"
              leftIcon={updating ? Loader2 : Download}
              loading={updating}
              disabled={state !== 'co_ban_moi'}
              onClick={() => void updateNow()}
              disabledHint="Chưa có bản mới. Bấm kiểm tra phiên bản trước."
              title="Tải bản mới, tự đóng FoodClip sau 3 giây rồi mở lại bằng phiên bản mới."
            >
              Cập nhật ngay
            </Button>
            <Button size="sm" variant="ghost" leftIcon={Save} loading={save.isPending} onClick={() => void saveRepo()}>
              Lưu kho
            </Button>
            {state === 'co_ban_moi' && <Chip tone="accent" icon={Sparkles}>Có bản {update?.latestVersion}</Chip>}
            {state === 'moi_nhat' && <Chip tone="success" icon={CheckCircle2}>Đang là bản mới nhất</Chip>}
            {state === 'dang_tai' && <Chip tone="info" icon={Download}>Đang tải {update?.percent ?? 0}%</Chip>}
          </div>

          {update?.messageVi && (
            <div className="mt-3 rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2 text-[11.5px] leading-relaxed text-muted">
              {update.messageVi}
            </div>
          )}
          {update?.notes && state === 'co_ban_moi' && (
            <div className="mt-2 max-h-28 overflow-y-auto whitespace-pre-line rounded-lg border border-border/70 bg-text/[0.01] px-3 py-2 text-[11px] leading-relaxed text-faint">
              {update.notes}
            </div>
          )}
        </SettingsCard>

        <SettingsCard title="Thư mục dữ liệu" hint="Toàn bộ dự án, ảnh và video nằm ở đây. Không đặt trên ổ C.">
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
            <Button variant="ghost" leftIcon={FolderOpen} onClick={() => void api.app.openPath(dataRoot)}>
              Mở
            </Button>
          </div>
          <div className="mt-3 rounded-lg border border-info/20 bg-info/[0.05] px-3 py-2 text-[11px] leading-relaxed text-muted">
            FoodClip chỉ ghi một tệp nhỏ trên ổ C để nhớ đường dẫn. Mọi dữ liệu nặng đều nằm trong thư mục bạn chọn.
          </div>
        </SettingsCard>

        <SettingsCard title="Về FoodClip" hint="Miễn phí, không đăng nhập, không gửi dữ liệu đi đâu.">
          <div className="grid gap-2 text-[11.5px] text-muted sm:grid-cols-2">
            <span>Phiên bản {APP_VERSION}</span>
            <span className="truncate">Dữ liệu: {dataRoot}</span>
            <span>Giấy phép MIT</span>
            <span>Chạy trên Windows 10/11</span>
          </div>
        </SettingsCard>
      </div>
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
          <h3 className="flex items-center gap-2 text-[12.5px] font-medium text-text">
            <Settings2 className="h-3.5 w-3.5 text-faint" />
            {title}
          </h3>
          {hint && <p className="mt-1 text-[11px] leading-relaxed text-faint">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}
