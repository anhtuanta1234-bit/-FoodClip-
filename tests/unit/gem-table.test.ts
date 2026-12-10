import { describe, expect, it } from 'vitest'
import { foldVi, matchPromptCard, parseGemResponse, parseImageRefs } from '@shared/gem-table'

describe('parseImageRefs', () => {
  it('đọc đúng thứ tự ảnh khi có chữ "ảnh"', () => {
    expect(parseImageRefs('ảnh 3 + ảnh 2')).toEqual([3, 2])
    expect(parseImageRefs('Ảnh 7, ảnh 2')).toEqual([7, 2])
  })

  it('đọc được ô chỉ có số', () => {
    expect(parseImageRefs('3 + 2')).toEqual([3, 2])
  })

  it('trả rỗng khi không đính ảnh', () => {
    expect(parseImageRefs('không đính ảnh')).toEqual([])
    expect(parseImageRefs('')).toEqual([])
  })

  it('bỏ số trùng nhưng giữ thứ tự', () => {
    expect(parseImageRefs('ảnh 2 + ảnh 3 + ảnh 2')).toEqual([2, 3])
  })
})

describe('foldVi', () => {
  it('bỏ dấu tiếng Việt', () => {
    expect(foldVi('Cảnh')).toBe('canh')
    expect(foldVi('Đính ảnh')).toBe('dinh anh')
  })
})

describe('parseGemResponse', () => {
  it('đọc bảng markdown 3 cột', () => {
    const text = [
      'Đây là kết quả:',
      '| Cảnh | Tên cảnh | Đính ảnh |',
      '| --- | --- | --- |',
      '| 1 | Ly trà sữa | ảnh 2 |',
      '| 2 | Tay cầm ly | ảnh 3 + ảnh 2 |',
      '| 3 | Cận topping | không đính ảnh |'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.tableFound).toBe(true)
    expect(result.rows.map((row) => row.sceneNo)).toEqual([1, 2, 3])
    expect(result.rows[1]!.images).toEqual([3, 2])
    expect(result.rows[0]!.prompt).toBe('Ly trà sữa')
    expect(result.rows[2]!.images).toEqual([])
  })

  it('đọc bảng có cột prompt riêng', () => {
    const text = ['| Cảnh | Prompt | Đính ảnh |', '|---|---|---|', '| 1 | Ảnh sản phẩm trên bàn gỗ | ảnh 2 |'].join(
      '\n'
    )
    const result = parseGemResponse(text)
    expect(result.usedPromptColumn).toBe(true)
    expect(result.rows[0]!.prompt).toBe('Ảnh sản phẩm trên bàn gỗ')
  })

  it('đọc bảng dạng tab do trình duyệt trả về', () => {
    const text = ['Cảnh\tTên cảnh\tĐính ảnh', '1\tLy trà sữa\tảnh 2', '2\tTay cầm ly\tảnh 3 + ảnh 2'].join('\n')
    const result = parseGemResponse(text)
    expect(result.tableFound).toBe(true)
    expect(result.rows).toHaveLength(2)
    expect(result.rows[1]!.images).toEqual([3, 2])
  })

  it('đọc từng mục khi không có bảng', () => {
    const text = [
      'Cảnh 1: Ly trà sữa',
      'Đính ảnh: ảnh 2',
      'Cảnh 2: Tay cầm ly',
      'Đính ảnh: ảnh 3 + ảnh 2'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.tableFound).toBe(false)
    expect(result.rows.map((row) => row.sceneNo)).toEqual([1, 2])
    expect(result.rows[1]!.images).toEqual([3, 2])
  })

  it('trả rỗng khi câu trả lời chưa có dữ liệu', () => {
    expect(parseGemResponse('Mình chưa hiểu yêu cầu.').rows).toEqual([])
  })
})

describe('matchPromptCard', () => {
  const rows = [
    { sceneNo: 1, name: 'Vớt cá cơm chiên giòn', prompt: null, images: [1, 3], raw: '' },
    { sceneNo: 2, name: 'Đĩa cá cơm rim mặn ngọt', prompt: null, images: [2, 3], raw: '' },
    { sceneNo: 7, name: 'Chấm khô mực vào nước mắm ớt', prompt: null, images: [7, 2], raw: '' }
  ]

  it('ưu tiên số cảnh ghi trong khung', () => {
    expect(matchPromptCard({ index: 0, scene: 2, text: 'Cảnh 2: ...' }, rows, 3)).toBe(2)
  })

  it('khớp theo bộ ảnh đính kèm trong khung', () => {
    const text = 'Chấm khô mực vào nước mắm ớt – macro detail. Đính kèm: Ảnh 7 + Ảnh 2 (nền có bày túi khô mực)'
    expect(matchPromptCard({ index: 1, scene: null, text }, rows, 4)).toBe(7)
  })

  it('khớp theo tên cảnh trong khung', () => {
    const text = 'Bối cảnh: Đĩa cá cơm rim mặn ngọt đặt trên bàn gỗ, ánh sáng ấm.'
    expect(matchPromptCard({ index: 1, scene: null, text }, rows, 4)).toBe(2)
  })

  it('gán theo thứ tự khi số khung bằng số cảnh', () => {
    const text = 'Một khung prompt không ghi số cảnh và không nhắc ảnh.'
    expect(matchPromptCard({ index: 2, scene: null, text }, rows, 3)).toBe(7)
  })

  it('không đoán bừa khi không đủ dữ kiện', () => {
    const text = 'Một khung prompt không ghi số cảnh và không nhắc ảnh.'
    expect(matchPromptCard({ index: 2, scene: null, text }, rows, 4)).toBe(null)
  })
})
