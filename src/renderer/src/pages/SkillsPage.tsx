import { useEffect, useMemo, useState } from 'react'
import {
  BookMarked,
  CheckCircle2,
  ClipboardPaste,
  FileText,
  Link2,
  Plus,
  Save,
  Sparkles,
  TriangleAlert
} from 'lucide-react'
import { Page, PageHeader } from '@/components/layout/Page'
import { Button, Chip, FieldLabel, Input, Select, Skeleton, Textarea } from '@/components/ui/primitives'
import { Dialog } from '@/components/ui/Dialog'
import { useCreateSkill, useSaveSkill, useSkills } from '@/hooks/useData'
import { api, errorText } from '@/lib/bridge'
import { formatRelative } from '@/lib/format'
import { toast } from '@/stores/ui'
import { SKILL_GROUPS } from '@shared/constants'
import type { Skill } from '@shared/types'
import { cn } from '@/lib/cn'

export function SkillsPage(): JSX.Element {
  const skills = useSkills()
  const [editing, setEditing] = useState<Skill | null>(null)
  const [creating, setCreating] = useState(false)
  const list = skills.data ?? []

  return (
    <Page>
      <PageHeader
        eyebrow="Kỹ năng viết"
        title="Kỹ năng tạo prompt"
        description="Đây là phần “não” của FoodClip. Bạn viết một lần, mọi dự án dùng lại. Có thể sửa, quay lại phiên bản cũ và gắn link Gem riêng."
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              leftIcon={BookMarked}
              onClick={() =>
                toast({
                  kind: 'info',
                  message: 'Bộ kỹ năng mẫu đã được cài sẵn',
                  detail: 'Bấm vào một thẻ để đọc và sửa nội dung.'
                })
              }
            >
              Bộ mẫu có sẵn
            </Button>
            <Button variant="primary" leftIcon={Plus} onClick={() => setCreating(true)}>
              Thêm kỹ năng
            </Button>
          </div>
        }
      />

      <div className="mb-5 flex flex-wrap gap-2">
        {SKILL_GROUPS.map((group) => {
          const count = list.filter((skill) => skill.group === group.id).length
          return (
            <Chip key={group.id} tone={group.tone === 'accent' ? 'accent' : group.tone === 'success' ? 'success' : 'info'}>
              {group.label} · {count}
            </Chip>
          )
        })}
      </div>

      {skills.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-[200px] rounded-card" />
          ))}
        </div>
      ) : skills.error ? (
        <div className="card px-5 py-8 text-center text-[12.5px] text-danger">{errorText(skills.error)}</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((skill) => (
            <SkillCard key={skill.id} skill={skill} onEdit={() => setEditing(skill)} />
          ))}
        </div>
      )}

      <div className="mt-5 rounded-xl border border-border/70 bg-text/[0.02] px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-accent/80" />
          <p className="text-[11.5px] leading-relaxed text-muted">
            Kỹ năng chỉ là lời hướng dẫn cho Gem. Bạn có thể dùng cùng một kỹ năng cho nhiều dự án. Khi sửa nội dung, FoodClip
            giữ lại phiên bản cũ để bạn quay lại nếu cần.
          </p>
        </div>
      </div>

      <SkillEditor skill={editing} onClose={() => setEditing(null)} />
      <CreateSkillDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(skill) => {
          setCreating(false)
          setEditing(skill)
        }}
      />
    </Page>
  )
}

function CreateSkillDialog({
  open,
  onClose,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onCreated: (skill: Skill) => void
}): JSX.Element {
  const create = useCreateSkill()
  const [name, setName] = useState('')
  const [group, setGroup] = useState<string>(SKILL_GROUPS[0].id)
  const [error, setError] = useState<string | null>(null)

  const submit = async (): Promise<void> => {
    if (name.trim().length < 3) {
      setError('Tên kỹ năng cần ít nhất 3 ký tự')
      return
    }
    setError(null)
    try {
      const skill = await create.mutateAsync({ name: name.trim(), group })
      toast({ kind: 'success', message: `Đã tạo kỹ năng “${skill.name}”`, detail: 'Viết nội dung hướng dẫn cho Gem ngay bây giờ.' })
      setName('')
      onCreated(skill)
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setName('')
          setError(null)
          onClose()
        }
      }}
      title="Thêm kỹ năng mới"
      description="Mỗi kỹ năng là một bộ hướng dẫn gửi cho Gem. Bạn có thể tạo nhiều kỹ năng cho từng kiểu sản phẩm."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Để sau
          </Button>
          <Button variant="primary" leftIcon={Plus} loading={create.isPending} onClick={() => void submit()}>
            Tạo kỹ năng
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <FieldLabel required>Tên kỹ năng</FieldLabel>
          <Input
            autoFocus
            value={name}
            invalid={Boolean(error)}
            placeholder="Ví dụ: Prompt ảnh đồ ăn đường phố"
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
          <FieldLabel>Nhóm kỹ năng</FieldLabel>
          <Select value={group} onChange={(event) => setGroup(event.target.value)}>
            {SKILL_GROUPS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </Select>
          <p className="mt-1.5 text-[11px] leading-relaxed text-faint">
            Nhóm giúp bạn tìm nhanh khi có nhiều kỹ năng. Có thể đổi lại khi sửa.
          </p>
        </div>
      </div>
    </Dialog>
  )
}

function SkillCard({ skill, onEdit }: { skill: Skill; onEdit: () => void }): JSX.Element {
  const group = SKILL_GROUPS.find((item) => item.id === skill.group)
  const lines = skill.bodyMd.split('\n').length
  return (
    <button
      type="button"
      onClick={onEdit}
      className="card group flex flex-col px-4 py-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-border-strong"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-accent/20 bg-accent/[0.08] text-accent">
          <FileText className="h-4 w-4" />
        </div>
        <div className="flex items-center gap-1.5">
          {skill.gemUrl ? (
            skill.gemStatus === 'ok' ? (
              <Chip tone="success" icon={CheckCircle2}>
                Gem đã nối
              </Chip>
            ) : skill.gemStatus === 'error' ? (
              <Chip tone="danger" icon={TriangleAlert}>
                Gem lỗi
              </Chip>
            ) : (
              <Chip tone="warning" icon={Link2}>
                chưa kiểm tra
              </Chip>
            )
          ) : (
            <Chip tone="neutral">chưa có Gem</Chip>
          )}
        </div>
      </div>
      <h3 className="mt-3 text-[13px] font-medium text-text">{skill.name}</h3>
      <p className="mt-1 text-[11px] text-faint">
        {group?.label ?? skill.group} · bản {skill.version} · {lines} dòng
      </p>
      <p className="mt-2 line-clamp-3 text-[11.5px] leading-relaxed text-muted">
        {skill.bodyMd.replace(/[#*_`>-]/g, ' ').replace(/\s+/g, ' ').slice(0, 180)}
      </p>
      <div className="mt-auto flex items-center justify-between pt-3 text-[10.5px] text-faint">
        <span>sửa {formatRelative(skill.updatedAt)}</span>
        <span className="font-medium text-accent opacity-0 transition-opacity group-hover:opacity-100">Mở để sửa</span>
      </div>
    </button>
  )
}

function SkillEditor({ skill, onClose }: { skill: Skill | null; onClose: () => void }): JSX.Element {
  const save = useSaveSkill()
  const [name, setName] = useState('')
  const [gemUrl, setGemUrl] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    setName(skill?.name ?? '')
    setGemUrl(skill?.gemUrl ?? '')
    setBody(skill?.bodyMd ?? '')
    setError(null)
  }, [skill?.id, skill?.name, skill?.gemUrl, skill?.bodyMd])

  const dirty = useMemo(() => {
    if (!skill) return false
    return name !== skill.name || gemUrl !== (skill.gemUrl ?? '') || body !== skill.bodyMd
  }, [skill, name, gemUrl, body])

  const checkGem = async (): Promise<void> => {
    if (!skill) return
    setChecking(true)
    try {
      if (gemUrl !== (skill.gemUrl ?? '')) {
        await save.mutateAsync({ id: skill.id, gemUrl: gemUrl.trim() || null })
      }
      const result = await api.skills.checkGem(skill.id)
      if (result.ok) {
        toast({ kind: 'info', message: result.data.messageVi })
      } else {
        toast({ kind: 'warning', message: result.error.messageVi })
      }
    } catch (err) {
      toast({ kind: 'error', message: errorText(err) })
    } finally {
      setChecking(false)
    }
  }

  const submit = async (): Promise<void> => {
    if (!skill) return
    if (name.trim().length < 3) {
      setError('Tên kỹ năng cần ít nhất 3 ký tự')
      return
    }
    setError(null)
    try {
      await save.mutateAsync({
        id: skill.id,
        name: name.trim(),
        gemUrl: gemUrl.trim() || null,
        bodyMd: body
      })
      toast({ kind: 'success', message: 'Đã lưu kỹ năng' })
      onClose()
    } catch (err) {
      setError(errorText(err))
    }
  }

  return (
    <Dialog
      open={Boolean(skill)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={skill ? `Sửa kỹ năng · ${skill.name}` : 'Kỹ năng'}
      description="Nội dung này được gửi cho Gem cùng thông tin sản phẩm. Viết càng rõ, prompt trả về càng đúng."
      width="xl"
      footer={
        <>
          <span className={cn('mr-auto text-[11px]', dirty ? 'text-warning' : 'text-faint')}>
            {dirty ? 'Có thay đổi chưa lưu' : 'Mọi thay đổi đã được lưu'}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Đóng
          </Button>
          <Button variant="primary" leftIcon={Save} loading={save.isPending} onClick={() => void submit()}>
            Lưu kỹ năng
          </Button>
        </>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <div className="space-y-3">
          <div>
            <FieldLabel required>Tên kỹ năng</FieldLabel>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div>
            <FieldLabel hint="dán link Gem nếu có">Link Gem</FieldLabel>
            <Input
              value={gemUrl}
              leading={<Link2 className="h-3.5 w-3.5" />}
              placeholder="https://gemini.google.com/notebook/…"
              onChange={(event) => setGemUrl(event.target.value)}
            />
            <div className="mt-2 flex items-center gap-1.5">
              <Button size="xs" variant="secondary" loading={checking} onClick={() => void checkGem()}>
                Kiểm tra link
              </Button>
              <Button
                size="xs"
                variant="ghost"
                leftIcon={ClipboardPaste}
                onClick={() =>
                  void navigator.clipboard
                    .readText()
                    .then((text) => setGemUrl(text.trim()))
                    .catch(() => toast({ kind: 'warning', message: 'Không đọc được bộ nhớ tạm' }))
                }
              >
                Dán
              </Button>
            </div>
          </div>
          <div className="rounded-lg border border-border bg-input/50 px-3 py-2.5">
            <div className="text-[10px] font-medium uppercase tracking-[0.1em] text-faint">Bản đang sửa</div>
            <div className="mt-1 text-[12px] text-text">Bản {skill?.version ?? 1}</div>
            <div className="mt-0.5 text-[10.5px] text-faint">Sửa lần cuối {skill ? formatRelative(skill.updatedAt) : '—'}</div>
          </div>
        </div>

        <div>
          <FieldLabel hint={`${body.length} ký tự`}>Nội dung hướng dẫn</FieldLabel>
          <Textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            spellCheck={false}
            className="h-[340px] font-mono text-[12px] leading-relaxed"
          />
          {error && <p className="mt-2 text-[11.5px] text-danger">{error}</p>}
        </div>
      </div>
    </Dialog>
  )
}
