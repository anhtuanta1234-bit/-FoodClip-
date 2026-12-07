import { describe, expect, it } from 'vitest'
import {
  commandLineOwnsProfile,
  foreignDebugPorts,
  parseDevToolsActivePort,
  parseNetstatListeners
} from '../../src/main/services/chrome-utils'

describe('đọc tệp DevToolsActivePort', () => {
  it('nhận đúng định dạng Chrome ghi ra', () => {
    const raw = '52439\r\n/devtools/browser/0a936695-0e9e-4dd4-ace0-943c3c435aad\r\n'
    expect(parseDevToolsActivePort(raw)).toEqual({
      port: 52439,
      wsPath: '/devtools/browser/0a936695-0e9e-4dd4-ace0-943c3c435aad'
    })
  })

  it('từ chối tệp thiếu dòng, cổng sai hoặc đường dẫn lạ', () => {
    expect(parseDevToolsActivePort('')).toBeNull()
    expect(parseDevToolsActivePort('1234')).toBeNull()
    expect(parseDevToolsActivePort('80\n/devtools/browser/x')).toBeNull()
    expect(parseDevToolsActivePort('abc\n/devtools/browser/x')).toBeNull()
    expect(parseDevToolsActivePort('52439\n/devtools/page/x')).toBeNull()
  })
})

describe('đọc netstat để tìm chủ cổng', () => {
  it('lấy được cổng đang nghe và PID giữ cổng', () => {
    const output = [
      '  TCP    127.0.0.1:9222         0.0.0.0:0              LISTENING       4321',
      '  TCP    [::1]:9223             [::]:0                 LISTENING       5678',
      '  TCP    127.0.0.1:9222         127.0.0.1:51000        ESTABLISHED     4321'
    ].join('\r\n')
    const listeners = parseNetstatListeners(output)
    expect(listeners.get(9222)).toBe(4321)
    expect(listeners.get(9223)).toBe(5678)
    expect(listeners.size).toBe(2)
  })

  it('bỏ qua cổng hệ thống và dòng không hợp lệ', () => {
    const listeners = parseNetstatListeners('  TCP    127.0.0.1:80    0.0.0.0:0    LISTENING    4')
    expect(listeners.size).toBe(0)
  })
})

describe('xác định chủ thư mục Chrome', () => {
  it('so khớp đúng thư mục dù khác dấu gạch và chữ hoa', () => {
    const command = '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --user-data-dir=E:\\FoodTool\\TrinhDuyet\\gemini\\tk1 --remote-debugging-port=0'
    expect(commandLineOwnsProfile(command, 'E:\\FoodTool\\TrinhDuyet\\gemini\\tk1')).toBe(true)
    expect(commandLineOwnsProfile(command, 'e:/foodtool/trinhduyet/gemini/tk1/')).toBe(true)
  })

  it('không nhận nhầm thư mục khác', () => {
    const command = 'chrome.exe --user-data-dir=E:\\FoodTool\\TrinhDuyet\\gemini\\tk1'
    expect(commandLineOwnsProfile(command, 'E:\\FoodTool\\TrinhDuyet\\gemini\\tk10')).toBe(false)
    expect(commandLineOwnsProfile(command, 'E:\\FoodTool\\TrinhDuyet\\gemini\\tk2')).toBe(false)
    expect(commandLineOwnsProfile('', 'E:\\FoodTool')).toBe(false)
  })
})

describe('báo cổng gỡ lỗi lạ', () => {
  it('chỉ báo cổng không thuộc Food Tool', () => {
    const listeners = new Map([
      [9222, 111],
      [9223, 222],
      [9450, 333]
    ])
    expect(foreignDebugPorts(listeners, [9223])).toEqual([9222])
    expect(foreignDebugPorts(listeners, [9222, 9223])).toEqual([])
  })
})
