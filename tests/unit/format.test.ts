import { describe, expect, it } from 'vitest'
import {
  formatBytes,
  formatDuration,
  formatDurationLong,
  formatGb,
  percent
} from '../../src/renderer/src/lib/format'

describe('định dạng hiển thị', () => {
  it('đổi dung lượng sang đơn vị dễ đọc', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1024)).toBe('1.0 KB')
    expect(formatBytes(1024 ** 2 * 5.5)).toBe('5.5 MB')
    expect(formatBytes(1024 ** 3 * 32.4)).toBe('32.4 GB')
    expect(formatBytes(null)).toBe('—')
    expect(formatGb(1024 ** 3 * 2)).toBe('2.0 GB')
    expect(formatGb(undefined)).toBe('—')
  })

  it('đổi giây sang phút:giây', () => {
    expect(formatDuration(0)).toBe('0:00')
    expect(formatDuration(65)).toBe('1:05')
    expect(formatDuration(3599)).toBe('59:59')
    expect(formatDuration(null)).toBe('—')
    expect(formatDurationLong(0)).toBe('0 phút')
    expect(formatDurationLong(90)).toBe('1 phút')
    expect(formatDurationLong(3720)).toBe('1 giờ 2 phút')
  })

  it('tính phần trăm an toàn', () => {
    expect(percent(0, 100)).toBe(0)
    expect(percent(50, 200)).toBe(25)
    expect(percent(5, 0)).toBe(0)
    expect(percent(300, 100)).toBe(100)
  })
})
