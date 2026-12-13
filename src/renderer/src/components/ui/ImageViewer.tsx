import { useEffect, useState } from 'react'
import { ImageOff, ZoomIn, ZoomOut } from 'lucide-react'
import { Dialog } from './Dialog'
import { Button } from './primitives'
import { cn } from '@/lib/cn'

/** Khung xem ảnh lớn: giữ Ctrl + lăn chuột để phóng to/thu nhỏ. */
export function ImageLightbox({
  src,
  alt,
  open,
  onClose
}: {
  src: string | null
  alt: string
  open: boolean
  onClose: () => void
}): JSX.Element {
  const [scale, setScale] = useState(1)
  const clamp = (value: number): number => Math.min(5, Math.max(1, value))
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setScale(1)
          onClose()
        }
      }}
      title={alt || 'Xem ảnh'}
      width="lg"
      footer={
        <>
          <span className="mr-auto text-[11px] text-faint">Giữ Ctrl + lăn chuột để phóng to / thu nhỏ</span>
          <Button variant="secondary" size="sm" leftIcon={ZoomOut} onClick={() => setScale((s) => clamp(s - 0.5))}>
            Thu nhỏ
          </Button>
          <Button variant="secondary" size="sm" leftIcon={ZoomIn} onClick={() => setScale((s) => clamp(s + 0.5))}>
            Phóng to
          </Button>
          <Button variant="primary" size="sm" onClick={() => setScale(1)}>
            Đặt lại 100%
          </Button>
        </>
      }
    >
      {src && (
        <div
          className="overflow-hidden rounded-lg border border-border/70 bg-text/[0.03]"
          onWheel={(event) => {
            if (event.ctrlKey) {
              event.preventDefault()
              setScale((s) => clamp(s - Math.sign(event.deltaY) * 0.25))
            }
          }}
        >
          <img
            src={src}
            alt={alt}
            className="mx-auto max-h-[68vh] w-auto max-w-full object-contain transition-transform duration-150"
            style={{ transform: `scale(${scale})` }}
            draggable={false}
          />
        </div>
      )}
    </Dialog>
  )
}

/** Ảnh kèm nút kính lúp (+) ở góc phải trên để mở xem lớn. */
export function ZoomableImage({
  src,
  alt,
  className,
  imgClassName
}: {
  src: string
  alt: string
  className?: string
  imgClassName?: string
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const [broken, setBroken] = useState(false)
  useEffect(() => {
    setBroken(false)
  }, [src])
  return (
    <>
      <div className={cn('group/zoom relative flex items-center justify-center overflow-hidden', className)}>
        {broken ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-text/[0.03] text-faint">
            <ImageOff className="h-5 w-5" />
            <span className="px-2 text-center text-[10px]">Lỗi tải ảnh</span>
          </div>
        ) : (
          <img
            src={src}
            alt={alt}
            className={imgClassName}
            loading="lazy"
            draggable={false}
            onError={() => setBroken(true)}
          />
        )}
        {!broken && (
          <button
            type="button"
            aria-label="Xem ảnh lớn"
            title="Xem ảnh lớn (Ctrl + lăn chuột để phóng to)"
            onClick={(event) => {
              event.stopPropagation()
              event.preventDefault()
              setOpen(true)
            }}
            className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white opacity-0 transition-all hover:bg-accent focus:opacity-100 group-hover/zoom:opacity-100"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <ImageLightbox src={open ? src : null} alt={alt} open={open} onClose={() => setOpen(false)} />
    </>
  )
}
