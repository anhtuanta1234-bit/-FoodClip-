import { useEffect, useState } from 'react'
import { FolderPlus, Sparkles } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button, FieldLabel, Input } from '@/components/ui/primitives'
import { useCreateProject } from '@/hooks/useData'
import { errorText } from '@/lib/bridge'
import { toast, useUi } from '@/stores/ui'
import { normalizeProjectName, validateProjectName } from '@shared/name-utils'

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
  const [error, setError] = useState<string | null>(null)
  const createProject = useCreateProject()
  const navigate = useUi((state) => state.navigate)

  useEffect(() => {
    if (!open) {
      setName('')
      setProduct('')
      setError(null)
    }
  }, [open])

  const submit = async (): Promise<void> => {
    const validation = validateProjectName(name)
    if (!validation.ok) {
      setError(NAME_HINTS[validation.reason] ?? 'Tên dự án chưa hợp lệ')
      return
    }
    setError(null)
    try {
      const project = await createProject.mutateAsync({
        name: validation.value,
        productName: product.trim() || undefined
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
      description="Mỗi dự án là một video sản phẩm, có thư mục riêng trong ổ dữ liệu."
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
            invalid={Boolean(error)}
            placeholder="Ví dụ: Bánh tráng trộn — video 1"
            onChange={(event) => {
              setName(event.target.value)
              setError(null)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
          />
          {error && <p className="mt-1.5 text-[11.5px] text-danger">{error}</p>}
        </div>

        <div>
          <FieldLabel hint="không bắt buộc">Tên sản phẩm</FieldLabel>
          <Input
            value={product}
            placeholder="Ví dụ: Bánh tráng trộn vị bò"
            onChange={(event) => setProduct(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit()
            }}
          />
          <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-faint">
            <Sparkles className="h-3 w-3" />
            Tên sản phẩm sẽ được dùng khi viết prompt ảnh và lời bán hàng.
          </p>
        </div>
      </div>
    </Dialog>
  )
}
