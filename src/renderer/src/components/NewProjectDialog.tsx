import { useEffect, useMemo, useState } from 'react'
import { FolderPlus, Hash, Sparkles } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button, FieldLabel, Input, Textarea } from '@/components/ui/primitives'
import { useCreateProject } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { toast, useUi } from '@/stores/ui'
import { normalizeProjectName, validateProjectName } from '@shared/name-utils'
import { splitCaption } from '@shared/scene-utils'

const NAME_HINTS: Record<string, string> = {
  length: 'Tên cần từ 3 đến 60 ký tự',
  invalid: 'Tên không được chứa \\ / : * ? " < > |',
  reserved: 'Tên này không dùng được trên Windows'
}

export function NewProjectDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): JSX.Element {
  const [name, setName] = useState('')
  const [product, setProduct] = useState('')
  const [productInfo, setProductInfo] = useState('')
  const [captionRaw, setCaptionRaw] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [nameCheck, setNameCheck] = useState<{ ok: boolean; message: string | null } | null>(null)
  const [checkingName, setCheckingName] = useState(false)
  const createProject = useCreateProject()
  const navigate = useUi((state) => state.navigate)

  useEffect(() => {
    if (!open) {
      setName('')
      setProduct('')
      setProductInfo('')
      setCaptionRaw('')
      setError(null)
      setNameCheck(null)
      setCheckingName(false)
    }
  }, [open])

  // Tự động kiểm tra tên khi người dùng đang nhập, báo lỗi ngay dưới ô tên dự án.
  useEffect(() => {
    if (!open) return
    const raw = name
    if (raw.trim().length === 0) {
      setNameCheck(null)
      setCheckingName(false)
      return
    }
    const validation = validateProjectName(raw)
    if (!validation.ok) {
      setNameCheck({ ok: false, message: NAME_HINTS[validation.reason] ?? 'Tên dự án chưa hợp lệ' })
      setCheckingName(false)
      return
    }
    let cancelled = false
    setNameCheck(null)
    setCheckingName(true)
    const timer = setTimeout(() => {
      void api.projects
        .checkName(raw)
        .then((result) => {
          if (cancelled) return
          setCheckingName(false)
          if (result.ok) {
            setNameCheck({ ok: result.data.ok, message: result.data.messageVi })
          } else {
            setNameCheck({ ok: false, message: result.error.messageVi })
          }
        })
        .catch(() => {
          if (!cancelled) setCheckingName(false)
        })
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [name, open])

  const split = useMemo(() => splitCaption(captionRaw), [captionRaw])

  const nameError = nameCheck && !nameCheck.ok ? nameCheck.message : null
  const shownError = nameError ?? error

  const submit = async (): Promise<void> => {
    const validation = validateProjectName(name)
    if (!validation.ok) {
      setError(NAME_HINTS[validation.reason] ?? 'Tên dự án chưa hợp lệ')
      return
    }
    if (nameError) {
      setError(nameError)
      return
    }
    setError(null)
    try {
      const project = await createProject.mutateAsync({
        name: validation.value,
        productName: product.trim() || undefined,
        productInfo: productInfo.trim() || undefined,
        caption: split.caption || undefined,
        hashtags: split.tags.length > 0 ? split.tags.map((tag) => `#${tag}`).join(' ') : undefined
      })
      toast({ kind: 'success', message: `Đã tạo dự án “${project.name}”`, detail: 'Bắt đầu từ bước 1: Lấy cảnh.' })
      onOpenChange(false)
      navigate({ name: 'project', projectId: project.id, step: 1 })
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Tạo dự án mới"
      description="Mỗi dự án là một video sản phẩm, có thư mục riêng trong ổ dữ liệu. Bạn có thể bổ sung sau ở bước 1."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Để sau
          </Button>
          <Button variant="primary" leftIcon={FolderPlus} loading={createProject.isPending} onClick={() => void submit()}>
            Tạo dự án
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel required hint={`${normalizeProjectName(name).length}/60`}>
            Tên dự án
          </FieldLabel>
          <Input
            autoFocus
            value={name}
            invalid={Boolean(shownError)}
            placeholder="Ví dụ: Bánh tráng trộn — video 1"
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
            Tên này cũng là tên thư mục dự án, không được trùng với dự án khác.
          </p>
          {shownError ? (
            <p className="mt-1.5 text-[11.5px] text-danger">{shownError}</p>
          ) : checkingName ? (
            <p className="mt-1.5 text-[11.5px] text-faint">Đang kiểm tra tên…</p>
          ) : nameCheck?.ok ? (
            <p className="mt-1.5 text-[11.5px] text-muted">Tên hợp lệ, có thể tạo dự án.</p>
          ) : null}
        </div>

        <div>
          <FieldLabel hint="không bắt buộc">Tên sản phẩm</FieldLabel>
          <Input
            value={product}
            placeholder="Ví dụ: Bánh tráng trộn vị bò"
            onChange={(event) => setProduct(event.target.value)}
          />
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-faint">
            <Sparkles className="h-3 w-3" />
            Dùng khi viết prompt ảnh và lời bán hàng.
          </p>
        </div>

        <div>
          <FieldLabel hint="không bắt buộc">Thông tin sản phẩm</FieldLabel>
          <Textarea
            value={productInfo}
            className="min-h-[72px]"
            placeholder="Ví dụ: Gói 200g, vị bò cay nhẹ, hạn dùng 6 tháng, giá 35.000đ"
            onChange={(event) => setProductInfo(event.target.value)}
          />
          <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
            Mô tả càng rõ thì ảnh và lời bán hàng càng đúng sản phẩm.
          </p>
        </div>

        <div>
          <FieldLabel hint="dán cả caption và hashtag">Caption &amp; hashtag</FieldLabel>
          <Textarea
            value={captionRaw}
            className="min-h-[96px]"
            placeholder={'Dán nguyên đoạn caption kèm hashtag vào đây…\nVí dụ: Bánh tráng trộn siêu ngon #anvat #foodtok'}
            onChange={(event) => setCaptionRaw(event.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-faint">
            <Hash className="h-3 w-3" />
            {split.caption ? (
              <span>
                Caption: <span className="text-muted">{split.caption.slice(0, 60)}{split.caption.length > 60 ? '…' : ''}</span>
              </span>
            ) : (
              <span>Tự tách riêng caption và hashtag khi bạn dán vào.</span>
            )}
            {split.tags.length > 0 && (
              <span className="rounded-full border border-border bg-text/[0.04] px-2 py-0.5 text-muted">
                {split.tags.length} hashtag
              </span>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  )
}
