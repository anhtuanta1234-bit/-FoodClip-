import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Clapperboard,
  Film,
  FolderOpen,
  Image,
  Layers,
  Mic2,
  Scissors,
  Sparkles,
  Upload,
  Wand2,
  type LucideIcon
} from 'lucide-react'
import { Page, SectionTitle } from '@/components/layout/Page'
import { StepBar } from '@/components/layout/StepBar'
import { Button, Chip, EmptyState, ProgressBar, Skeleton } from '@/components/ui/primitives'
import { useProject } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { formatDateTime, formatRelative } from '@/lib/format'
import { toast, useUi } from '@/stores/ui'
import { STEPS } from '@shared/constants'
import type { Scene } from '@shared/types'

interface StepCopy {
  icon: LucideIcon
  title: string
  body: string
  bullets: string[]
  action: string
}

const STEP_COPY: Record<number, StepCopy> = {
  1: {
    icon: Scissors,
    title: 'Lấy cảnh từ video nguồn',
    body: 'Dán link TikTok hoặc kéo video từ máy vào đây. Food Tool sẽ tải video, tách thành từng cảnh ngắn và bỏ cảnh trùng.',
    bullets: ['Tải video gốc chất lượng cao', 'Tách cảnh theo chuyển động khung hình', 'So sánh và gộp cảnh trùng', 'Xem lại từng cảnh trước khi dùng'],
    action: 'Dán link video'
  },
  2: {
    icon: Sparkles,
    title: 'Viết prompt ảnh cho từng cảnh',
    body: 'Gemini đọc mô tả sản phẩm và viết prompt ảnh riêng cho từng cảnh, đúng phong cách bạn đã chọn trong Kỹ năng.',
    bullets: ['Dùng kỹ năng “Biên kịch ảnh sản phẩm”', 'Giữ sản phẩm là tâm điểm khung hình', 'Sửa prompt ngay nếu chưa ưng', 'Kiểm tra số prompt khớp số cảnh'],
    action: 'Viết prompt ảnh'
  },
  3: {
    icon: Image,
    title: 'Tạo ảnh bằng Google Flow',
    body: 'Ảnh được tạo trong phiên Chrome riêng của bạn. Mỗi cảnh có nhiều phương án để bạn chọn ảnh đẹp nhất.',
    bullets: ['Mở trình duyệt riêng cho từng tài khoản', 'Tạo nhiều ảnh cho mỗi cảnh', 'Chờ đúng lúc ảnh tải xong mới lấy', 'Không đụng vào Chrome bạn đang dùng'],
    action: 'Bắt đầu tạo ảnh'
  },
  4: {
    icon: Film,
    title: 'Viết prompt video',
    body: 'Từ ảnh đã chọn, kỹ năng “Đạo diễn video” viết chuyển động máy quay và hành động cho từng cảnh.',
    bullets: ['Chuyển động nhẹ, hợp món ăn', 'Giữ đúng bố cục ảnh gốc', 'Prompt ngắn, dễ đọc', 'Sửa tay từng prompt'],
    action: 'Viết prompt video'
  },
  5: {
    icon: Wand2,
    title: 'Tạo video bằng Firefly và Muse',
    body: 'Hai dịch vụ chạy song song theo làn riêng. Có làn chờ, có ngắt mạch khi dịch vụ trả lỗi.',
    bullets: ['Mỗi làn một phiên trình duyệt riêng', 'Tự chuyển làn khi hết lượt', 'Dừng an toàn khi cần bạn xử lý', 'Theo dõi tiến độ từng cảnh'],
    action: 'Bắt đầu tạo video'
  },
  6: {
    icon: Mic2,
    title: 'Dựng video và lồng giọng đọc',
    body: 'Ghép các cảnh đã chọn, thêm nhạc và giọng đọc tiếng Việt. Bạn có thể đổi thứ tự và độ dài từng cảnh.',
    bullets: ['Sắp cảnh theo kịch bản', 'Giọng đọc tiếng Việt tự nhiên', 'Nhạc nền tự hạ khi có lời', 'Xem thử ngay trong app'],
    action: 'Mở bàn dựng'
  },
  7: {
    icon: Upload,
    title: 'Xuất video để đăng',
    body: 'Chọn độ phân giải, kiểm tra dung lượng và xuất ra thư mục riêng của dự án. Kèm sẵn caption và hashtag.',
    bullets: ['Xuất dọc 9:16 cho TikTok', 'Chọn nhanh hoặc chất lượng cao', 'Kiểm tra ổ trống trước khi xuất', 'Lưu caption và hashtag'],
    action: 'Xuất video'
  }
}

export function ProjectPage({ projectId, step }: { projectId: string; step: number }): JSX.Element {
  const projectQuery = useProject(projectId)
  const navigate = useUi((state) => state.navigate)

  if (projectQuery.isLoading) {
    return (
      <div className="flex h-full flex-col">
        <div className="h-[116px] shrink-0 border-b border-border/70" />
        <div className="p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-4 h-[220px] w-full rounded-card" />
        </div>
      </div>
    )
  }

  if (projectQuery.error || !projectQuery.data) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <EmptyState
          icon={Clapperboard}
          title="Không mở được dự án"
          body={projectQuery.error ? errorText(projectQuery.error) : 'Dự án này có thể đã bị xoá.'}
          action={
            <Button variant="primary" onClick={() => navigate({ name: 'home' })}>
              Về trang chủ
            </Button>
          }
        />
      </div>
    )
  }

  const { project, scenes } = projectQuery.data
  const current = Math.min(7, Math.max(1, step))
  const copy = STEP_COPY[current]!
  const completed = project.stepStatus.filter((status) => status === 2).length
  const progress = Math.round((completed / 7) * 100)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <StepBar
        current={current}
        statuses={project.stepStatus}
        projectName={project.name}
        onSelect={(next) => navigate({ name: 'project', projectId, step: next })}
        onBack={() => navigate({ name: 'home' })}
      />

      <Page className="min-h-0 flex-1">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2">
              <Chip tone="accent" icon={copy.icon}>Bước {current}</Chip>
              {project.exportedAt && <Chip tone="success">Đã xuất video</Chip>}
              {project.orderLocked && <Chip tone="warning">Đã khoá thứ tự cảnh</Chip>}
            </div>
            <h1 className="text-[21px] font-bold leading-tight tracking-[-0.02em] text-text">{copy.title}</h1>
            <p className="mt-1.5 max-w-2xl text-[12.5px] leading-relaxed text-muted">{copy.body}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={FolderOpen}
              onClick={() => {
                void api.app.openPath(project.projectDir).then((result) => {
                  if (!result.ok) toast({ kind: 'error', message: result.error.messageVi })
                })
              }}
            >
              Mở thư mục
            </Button>
            <Button
              variant="primary"
              rightIcon={ArrowRight}
              onClick={() =>
                toast({
                  kind: 'info',
                  message: `Phần “${copy.action}” chưa mở`,
                  detail: 'Khung giao diện đang được hoàn thiện. Phần này sẽ có ở chặng tiếp theo.'
                })
              }
            >
              {copy.action}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <div className="card overflow-hidden">
              <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
                <div>
                  <div className="text-[12.5px] font-semibold text-text">Khu vực làm việc của bước {current}</div>
                  <div className="mt-0.5 text-[11px] text-faint">
                    {scenes.length > 0 ? `${scenes.length} cảnh đã có trong dự án` : 'Chưa có cảnh nào trong dự án'}
                  </div>
                </div>
                <Chip tone="neutral" icon={CalendarClock}>
                  cập nhật {formatRelative(project.updatedAt)}
                </Chip>
              </div>

              {scenes.length > 0 ? (
                <ScenePreview scenes={scenes} />
              ) : (
                <div className="px-4 py-2">
                  <EmptyState
                    icon={copy.icon}
                    title={`Bước ${current} chưa có dữ liệu`}
                    body="Khung làm việc đã sẵn sàng. Khi bạn thêm cảnh ở bước 1, nội dung sẽ hiện đầy đủ tại đây."
                    compact
                  />
                </div>
              )}

              <div className="border-t border-border/70 bg-white/[0.012] px-4 py-3">
                <div className="mb-1.5 flex items-center justify-between text-[10.5px] text-faint">
                  <span>Tiến độ toàn dự án</span>
                  <span>{completed}/7 bước hoàn thành</span>
                </div>
                <ProgressBar value={progress} className="h-1.5" />
              </div>
            </div>

            <div className="card px-4 py-4">
              <SectionTitle title="Bước này sẽ làm gì" hint="Bạn luôn nhìn thấy máy đang làm gì, không có bước ẩn." />
              <div className="grid gap-2 sm:grid-cols-2">
                {copy.bullets.map((bullet, index) => (
                  <div key={bullet} className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-white/[0.02] px-3 py-2.5">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[9px] font-bold text-accent">
                      {index + 1}
                    </span>
                    <span className="text-[11.5px] leading-relaxed text-muted">{bullet}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <aside className="space-y-3">
            <div className="card px-4 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">Thông tin dự án</div>
              <dl className="mt-3 space-y-2.5 text-[11.5px]">
                <InfoRow label="Tên dự án" value={project.name} />
                <InfoRow label="Sản phẩm" value={project.productName || 'chưa điền'} />
                <InfoRow label="Số cảnh" value={`${project.sceneCount} cảnh`} />
                <InfoRow label="Bắt đầu" value={formatDateTime(project.createdAt)} />
                <InfoRow label="Cập nhật" value={formatDateTime(project.updatedAt)} />
                <InfoRow label="Thư mục" value={project.slug} mono />
              </dl>
            </div>

            <div className="card border-accent/20 bg-accent-soft px-4 py-4">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#FFB27A]">
                <BookOpen className="h-4 w-4" />
                Mẹo nhỏ
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-[#E8C7AD]">
                Làm xong bước nào, bấm “Đánh dấu xong” ở bước đó để mở khoá bước kế tiếp. Bạn có thể quay lại bất cứ lúc
                nào.
              </p>
            </div>

            <div className="card px-4 py-4">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-text">
                <Layers className="h-4 w-4 text-faint" />
                Quy trình 7 bước
              </div>
              <div className="mt-3 space-y-1.5">
                {STEPS.map((item, index) => {
                  const status = project.stepStatus[index] ?? 0
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate({ name: 'project', projectId, step: item.id })}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.04]"
                    >
                      <span
                        className={
                          status === 2
                            ? 'h-1.5 w-1.5 rounded-full bg-success'
                            : item.id === current
                              ? 'h-1.5 w-1.5 rounded-full bg-accent'
                              : 'h-1.5 w-1.5 rounded-full bg-white/20'
                        }
                      />
                      <span className={item.id === current ? 'text-[11.5px] font-medium text-text' : 'text-[11.5px] text-muted'}>
                        {item.name}
                      </span>
                      {status === 2 && <span className="ml-auto text-[9.5px] text-success">xong</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          </aside>
        </div>
      </Page>
    </div>
  )
}

function ScenePreview({ scenes }: { scenes: Scene[] }): JSX.Element {
  return (
    <div className="grid grid-cols-3 gap-2 p-3 sm:grid-cols-4 xl:grid-cols-5">
      {scenes.slice(0, 15).map((scene) => (
        <div key={scene.id} className="group relative overflow-hidden rounded-image border border-border bg-input">
          {scene.thumbUrl ? (
            <img src={scene.thumbUrl} alt={`Cảnh ${scene.idx}`} className="aspect-video w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex aspect-video w-full items-center justify-center text-faint">
              <Image className="h-4 w-4" />
            </div>
          )}
          <div className="absolute left-1 top-1 rounded bg-black/55 px-1 py-0.5 text-[9px] font-semibold text-white">
            {scene.idx}
          </div>
        </div>
      ))}
    </div>
  )
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }): JSX.Element {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-faint">{label}</dt>
      <dd className={`min-w-0 truncate text-right text-text ${mono ? 'font-mono text-[10.5px]' : ''}`}>{value}</dd>
    </div>
  )
}
