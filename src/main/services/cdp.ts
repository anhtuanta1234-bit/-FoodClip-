interface PendingCall {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

interface CdpEvent {
  id?: number
  method?: string
  params?: Record<string, unknown>
  sessionId?: string
  result?: unknown
  error?: { message?: string; code?: number }
}

type EventHandler = (params: Record<string, unknown>, sessionId: string | undefined) => void

function textOf(data: unknown): string {
  if (typeof data === 'string') return data
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8')
  if (ArrayBuffer.isView(data)) return Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8')
  return String(data)
}

/**
 * Kết nối DevTools tối giản tới đúng cổng đã được xác minh thuộc Chrome của
 * FoodClip. Đóng kết nối chỉ ngắt WebSocket, không tắt trình duyệt.
 */
export class CdpConnection {
  private readonly socket: WebSocket
  private nextId = 1
  private readonly pending = new Map<number, PendingCall>()
  private readonly handlers = new Map<string, Set<EventHandler>>()
  private closed = false

  private constructor(socket: WebSocket) {
    this.socket = socket
    this.socket.addEventListener('message', (event) => {
      this.handleMessage(textOf(event.data))
    })
    this.socket.addEventListener('close', () => {
      this.closed = true
      for (const call of this.pending.values()) {
        clearTimeout(call.timer)
        call.reject(new Error('Kết nối trình duyệt đã đóng'))
      }
      this.pending.clear()
    })
  }

  static connect(url: string, timeoutMs = 10_000): Promise<CdpConnection> {
    return new Promise((resolve, reject) => {
      let settled = false
      const socket = new WebSocket(url)
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try {
          socket.close()
        } catch {
          // ignore
        }
        reject(new Error('Không kết nối được vào trình duyệt'))
      }, timeoutMs)
      socket.addEventListener(
        'open',
        () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(new CdpConnection(socket))
        },
        { once: true }
      )
      socket.addEventListener(
        'error',
        () => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          reject(new Error('Không kết nối được vào trình duyệt'))
        },
        { once: true }
      )
    })
  }

  private handleMessage(raw: string): void {
    let message: CdpEvent
    try {
      message = JSON.parse(raw) as CdpEvent
    } catch {
      return
    }
    if (typeof message.id === 'number') {
      const call = this.pending.get(message.id)
      if (!call) return
      this.pending.delete(message.id)
      clearTimeout(call.timer)
      if (message.error) call.reject(new Error(message.error.message ?? 'Trình duyệt trả lỗi'))
      else call.resolve(message.result)
      return
    }
    if (message.method) {
      const set = this.handlers.get(message.method)
      if (!set) return
      for (const handler of set) handler(message.params ?? {}, message.sessionId)
    }
  }

  send<T = Record<string, unknown>>(
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
    timeoutMs = 15_000
  ): Promise<T> {
    if (this.closed) return Promise.reject(new Error('Kết nối trình duyệt đã đóng'))
    const id = this.nextId
    this.nextId += 1
    const message: CdpEvent = { id, method, params }
    if (sessionId) message.sessionId = sessionId
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Trình duyệt không trả lời lệnh ${method}`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      })
      try {
        this.socket.send(JSON.stringify(message))
      } catch (error) {
        clearTimeout(timer)
        this.pending.delete(id)
        reject(error instanceof Error ? error : new Error('Không gửi được lệnh tới trình duyệt'))
      }
    })
  }

  /** Đăng ký nghe sự kiện CDP (Runtime.exceptionThrown, Log.entryAdded, ...). */
  on(method: string, handler: EventHandler): () => void {
    const set = this.handlers.get(method) ?? new Set<EventHandler>()
    set.add(handler)
    this.handlers.set(method, set)
    return () => {
      set.delete(handler)
    }
  }

  waitFor(method: string, sessionId?: string, timeoutMs = 20_000): Promise<void> {
    return new Promise((resolve, reject) => {
      const set = this.handlers.get(method) ?? new Set<EventHandler>()
      const timer = setTimeout(() => {
        set.delete(handler)
        reject(new Error(`Không nhận được phản hồi ${method}`))
      }, timeoutMs)
      const handler: EventHandler = (_params, incomingSession) => {
        if (sessionId && incomingSession !== sessionId) return
        clearTimeout(timer)
        set.delete(handler)
        resolve()
      }
      set.add(handler)
      this.handlers.set(method, set)
    })
  }

  close(): void {
    this.closed = true
    try {
      this.socket.close()
    } catch {
      // ignore
    }
  }
}
