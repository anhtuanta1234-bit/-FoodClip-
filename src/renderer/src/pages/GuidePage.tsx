import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Film,
  FolderOpen,
  Image,
  Mic2,
  Scissors,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  type LucideIcon
} from 'lucide-react'
import { Page, PageHeader, SectionTitle } from '@/components/layout/Page'
import { Button, Chip } from '@/components/ui/primitives'
import { cn } from '@/lib/cn'
import { api } from '@/lib/bridge'
import { useUi } from '@/stores/ui'
import { STEPS } from '@shared/constants'

const STEP_ICONS: LucideIcon[] = [Scissors, Sparkles, Image, Film, Wand2, Mic2, Upload]

const STEP_HELP: string[] = [
  'Dán link TikTok là FoodClip tự tải video về; bấm “Lấy cảnh” để tách cảnh và bỏ cảnh trùng. Bạn xem lại và bỏ những cảnh không dùng.',
  'Bấm “Viết prompt ảnh”. Gem đọc mô tả sản phẩm và trả về prompt cho từng cảnh. Bạn có thể sửa từng prompt.',
  'FoodClip mở Chrome riêng, tạo ảnh cho mỗi cảnh. Bạn chọn ảnh ưng nhất. Ngay trong bước này có công tắc Xoá logo.',
  'Kỹ năng “Đạo diễn video” viết chuyển động máy quay cho từng ảnh đã chọn.',
  'Firefly và Muse chạy song song theo làn. Máy tự chuyển làn khi hết lượt và dừng khi cần bạn xác minh.',
  'Ghép cảnh, thêm giọng đọc tiếng Việt và nhạc nền. Bạn nghe thử và chỉnh từng đoạn.',
  'Chọn chất lượng, kiểm tra dung lượng rồi xuất video dọc 9:16. Caption và hashtag được lưu kèm.'
]

const FAQ = [
  {
    q: 'FoodClip có tự tạo tài khoản không?',
    a: 'Không. Bạn tự đăng nhập trong cửa sổ Chrome riêng. FoodClip chỉ dùng lại phiên bạn đã đăng nhập.'
  },
  {
    q: 'Dữ liệu của tôi nằm ở đâu?',
    a: 'Mặc định ở E:\\FoodClip. Ổ C chỉ giữ một tệp nhỏ để nhớ đường dẫn. Bạn có thể đổi sang ổ khác trong Cài đặt.'
  },
  {
    q: 'Có cần mạng không?',
    a: 'Có, cho các bước dùng Gemini, Flow, Firefly và Muse. Tách cảnh, dựng video và xuất video chạy hoàn toàn trên máy.'
  },
  {
    q: 'Vì sao máy dừng và hỏi tôi?',
    a: 'Khi dịch vụ yêu cầu xác minh, hết lượt hoặc không thấy nút cần bấm, FoodClip dừng an toàn thay vì đoán. Bạn xử lý rồi bấm tiếp tục.'
  },
  {
    q: 'Xoá logo hay watermark có làm mất ảnh gốc không?',
    a: 'Không. Bước Xoá logo là bước thêm do bạn bật trong Bước 3, dùng công cụ quét vùng logo bạn chỉnh (theo toạ độ % trong ảnh dọc 9:16) để tạo ảnh sạch logo cho riêng từng cảnh. FoodClip không can thiệp vào watermark vô hình hay logo bản quyền; bạn chỉ dùng ảnh và video theo quyền của mình.'
  },
  {
    q: 'Chạy được mấy dự án cùng lúc?',
    a: 'Tuỳ RAM và giới hạn từng dịch vụ. FoodClip xếp hàng theo làn và tự giảm tải khi máy yếu.'
  }
]

export function GuidePage(): JSX.Element {
  const navigate = useUi((state) => state.navigate)
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  return (
    <Page>
      <PageHeader
        eyebrow="Cầm tay chỉ việc"
        title="Hướng dẫn làm một video"
        description="Lần đầu hơi nhiều bước, nhưng chỉ cần làm quen một lần. Sau đó mỗi video chỉ còn vài cú bấm."
        actions={
          <Button
            variant="secondary"
            leftIcon={FolderOpen}
            onClick={() =>
              void api.app.info().then((result) => {
                if (result.ok && result.data.dataRoot) void api.app.openPath(result.data.dataRoot)
              })
            }
          >
            Mở thư mục dữ liệu
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 md:grid-cols-3">
        {[
          { icon: ShieldCheck, title: 'Không đăng nhập FoodClip', body: 'Không tài khoản, không gửi dữ liệu, không quảng cáo.' },
          { icon: BookOpen, title: 'Kỹ năng viết một lần', body: 'Prompt ảnh, prompt video và giọng đọc dùng lại cho mọi dự án.' },
          { icon: Clapperboard, title: 'Dừng khi cần bạn', body: 'Có xác minh hoặc hết lượt, máy dừng và chỉ rõ việc cần làm.' }
        ].map((item) => {
          const Icon = item.icon
          return (
            <div key={item.title} className="card flex items-start gap-3 px-4 py-3.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-accent/20 bg-accent/[0.08] text-accent">
                <Icon className="h-4 w-4" />
              </span>
              <div>
                <div className="text-[12px] font-medium text-text">{item.title}</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.body}</div>
              </div>
            </div>
          )
        })}
      </div>

      <SectionTitle title="Quy trình 7 bước" hint="Bật xoá logo trong Bước 3 để thành 8 bước. Bấm vào bước để mở dự án mẫu, hoặc đọc trước cho quen." />
      <div className="mb-6 space-y-2">
        {STEPS.map((step, index) => {
          const Icon = STEP_ICONS[index]!
          return (
            <div key={step.id} className="card flex items-start gap-3.5 px-4 py-3.5">
              <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-text/[0.03] text-muted">
                <Icon className="h-4 w-4" />
                <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent-gradient text-[9px] font-medium text-white">
                  {step.id}
                </span>
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[12.5px] font-medium text-text">{step.name}</h3>
                  {index === 0 && <Chip tone="success">bắt đầu ở đây</Chip>}
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{STEP_HELP[index]}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ name: 'home' })}
                className="mt-1 flex shrink-0 items-center gap-1 text-[11px] font-medium text-accent hover:underline"
              >
                Mở
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )
        })}
      </div>

      <div className="mb-6 card flex flex-wrap items-center gap-3 px-4 py-3.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-text/[0.03] text-muted">
          <Wand2 className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-medium text-text">Muốn loại bỏ logo của TikTok trên ảnh tạo ra?</div>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted">
            Bật công tắc “Xoá logo” ngay trong Bước 3 để thêm bước thứ tư trong quy trình; lúc đó FoodClip sẽ quét đúng vùng
            logo bạn chỉnh sau khi tạo ảnh.
          </p>
        </div>
        <Chip tone="accent">Thêm bước khi bật</Chip>
      </div>

      <div className="mb-6 card px-4 py-4">
        <SectionTitle title="Một buổi làm việc mẫu" hint="Từ lúc mở app đến lúc có video, khoảng 20–40 phút tuỳ độ dài." />
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            { time: '5 phút', title: 'Chuẩn bị', body: 'Chọn sản phẩm, dán link video mẫu, kiểm tra ổ trống.' },
            { time: '10 phút', title: 'Tạo ảnh', body: 'Viết prompt, tạo ảnh, chọn ảnh đẹp cho từng cảnh.' },
            { time: '10 phút', title: 'Tạo video', body: 'Chạy Firefly và Muse, theo dõi làn và xử lý khi được hỏi.' },
            { time: '10 phút', title: 'Dựng & xuất', body: 'Ghép cảnh, thêm giọng đọc, nghe thử và xuất video.' }
          ].map((item) => (
            <div key={item.time} className="rounded-lg border border-border/70 bg-text/[0.02] px-3 py-2.5">
              <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-accent">{item.time}</div>
              <div className="mt-1 text-[11.5px] font-medium text-text">{item.title}</div>
              <div className="mt-1 text-[10.5px] leading-relaxed text-faint">{item.body}</div>
            </div>
          ))}
        </div>
      </div>

      <SectionTitle title="Câu hỏi thường gặp" />
      <div className="card divide-y divide-border/70 overflow-hidden">
        {FAQ.map((item, index) => {
          const open = openFaq === index
          return (
            <div key={item.q}>
              <button
                type="button"
                onClick={() => setOpenFaq(open ? null : index)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-text/[0.02]"
              >
                <CheckCircle2 className={cn('h-3.5 w-3.5 shrink-0', open ? 'text-accent' : 'text-faint')} />
                <span className="flex-1 text-[12px] font-medium text-text">{item.q}</span>
                <ChevronDown className={cn('h-3.5 w-3.5 text-faint transition-transform', open && 'rotate-180')} />
              </button>
              {open && (
                <div className="px-4 pb-3.5 pl-[42px] text-[11.5px] leading-relaxed text-muted">{item.a}</div>
              )}
            </div>
          )
        })}
      </div>
    </Page>
  )
}
