import type { ApiResult, AppError } from '@shared/types'

export class UiError extends Error {
  readonly code: string
  readonly fixHint?: string
  readonly actionLabel?: string
  readonly details?: Record<string, unknown>

  constructor(error: AppError) {
    super(error.messageVi)
    this.name = 'UiError'
    this.code = error.code
    this.fixHint = error.fixHint
    this.actionLabel = error.actionLabel
    this.details = error.details
  }
}

export function unwrap<T>(result: ApiResult<T>): T {
  if (result.ok) return result.data
  throw new UiError(result.error)
}

export function errorText(error: unknown): string {
  if (error instanceof UiError) return error.message
  if (error instanceof Error) return error.message
  return 'Có lỗi xảy ra. Hãy thử lại.'
}

export const api = window.foodTool
