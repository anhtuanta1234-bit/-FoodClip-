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

  it('giữ cả ảnh trùng đúng thứ tự Gem trả', () => {
    expect(parseImageRefs('ảnh 2 + ảnh 3 + ảnh 2')).toEqual([2, 3, 2])
    expect(parseImageRefs('Đính kèm: ảnh 2 + ảnh 2 (nền có bày túi)')).toEqual([2, 2])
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
    expect(result.rows[0]!.prompt).toBeNull()
    expect(result.rows[0]!.name).toBe('Ly trà sữa')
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

  it('đọc định dạng "Ảnh N:" có dòng Đính kèm', () => {
    const text = [
      'ảnh 1: Gắp khô mực trên vỉ nướng (vỉ nướng và đĩa sứ xám) – three-quarter side angle',
      'Đính kèm: Ảnh 1 + Ảnh 2 (nền có bày túi khô mực)',
      'Vertical 9:16 photo. Replace the entire original background...',
      '',
      'ảnh 2: Đổ khô mực từ túi ra đĩa (túi zipper trong suốt và đĩa sứ viền xanh) – 45-degree high angle',
      'Đính kèm: Ảnh 2',
      'Vertical 9:16 photo. Another prompt...'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows.map((r) => r.sceneNo)).toEqual([1, 2])
    expect(result.rows[0]!.images).toEqual([1, 2])
    expect(result.rows[0]!.prompt).toContain('Vertical 9:16 photo')
    expect(result.rows[0]!.prompt).not.toContain('Đính kèm')
  })

  it('đọc đúng khung Gem: Cảnh N, Đính kèm và ô Plaintext', () => {
    const text = [
      'Cảnh 1: Bày mẹt bánh dừa nướng và bao bì (mẹt tre) – eye-level straight-on',
      'Đính kèm: ảnh 2 + ảnh 2 (nền có bày túi)',
      'Plaintext',
      'Vertical 9:16 photo. Replace the entire original background, keep the same wicker tray.',
      '',
      'Cảnh 2: Bẻ đôi bánh dừa nướng khoe nhân dẻo (tay cầm) – first-person POV holding',
      'Đính kèm: ảnh 1 + ảnh 2',
      'Vertical 9:16 photo. Close-up of two hands breaking a coconut cake.'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows.map((row) => row.sceneNo)).toEqual([1, 2])
    expect(result.rows[0]!.name).toBe('Bày mẹt bánh dừa nướng và bao bì (mẹt tre)')
    expect(result.rows[0]!.angle).toBe('eye-level straight-on')
    expect(result.rows[0]!.images).toEqual([2, 2])
    expect(result.rows[0]!.prompt).toBe(
      'Vertical 9:16 photo. Replace the entire original background, keep the same wicker tray.'
    )
    expect(result.rows[0]!.prompt).not.toContain('Đính kèm')
    expect(result.rows[0]!.prompt).not.toContain('Plaintext')
    expect(result.rows[1]!.images).toEqual([1, 2])
    expect(result.rows[1]!.angle).toBe('first-person POV holding')
  })

  it('đọc Cảnh 4 với Đính kèm ảnh 7 + ảnh 4 và ô Plaintext dài như Gem trả thật', () => {
    const prompt =
      'Vertical 9:16 photo. Replace the entire original background and remove the shop button bar at the bottom. Keep the same hand pouring clear water from a ribbed glass into the blue pot of fish steaks.'
    const text = [
      'Cảnh 4: Rót nước vào nồi cá kho đang ướp sốt (nồi xanh và ly thủy tinh) – low angle looking slightly up',
      'Đính kèm: ảnh 7 + ảnh 4 (nền có bày hũ)',
      'Plaintext',
      prompt
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.sceneNo).toBe(4)
    expect(result.rows[0]!.images).toEqual([7, 4])
    expect(result.rows[0]!.prompt).toBe(prompt)
  })

  it('không lấy tên cảnh làm prompt khi cảnh chưa có ô Plaintext', () => {
    const text = [
      'Cảnh 1: Bày mẹt bánh dừa nướng và bao bì (mẹt tre) – eye-level straight-on',
      'Đính kèm: ảnh 2 + ảnh 2 (nền có bày túi)',
      'Cảnh 2: Bẻ đôi bánh dừa nướng khoe nhân dẻo (tay cầm) – first-person POV holding',
      'Đính kèm: ảnh 1'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows[0]!.name).toBe('Bày mẹt bánh dừa nướng và bao bì (mẹt tre)')
    expect(result.rows[0]!.images).toEqual([2, 2])
    expect(result.rows[0]!.prompt).toBeNull()
    expect(result.rows[1]!.prompt).toBeNull()
  })

  it('đọc dòng "Cảnh N" dạng cột tab, ảnh đính kèm nằm trên tiêu đề', () => {
    const text = [
      'Cảnh 1:\tLy trà sữa\t45-degree high angle\tẢnh 2 + Ảnh 2',
      'Vertical 9:16 photo. Giữ nguyên ly trà sữa và topping.'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows[0]!.name).toBe('Ly trà sữa')
    expect(result.rows[0]!.angle).toBe('45-degree high angle')
    expect(result.rows[0]!.images).toEqual([2, 2])
    expect(result.rows[0]!.prompt).toBe('Vertical 9:16 photo. Giữ nguyên ly trà sữa và topping.')
  })

  it('bỏ khối nền chung và mục mẹo sau ô Plaintext cuối', () => {
    const text = [
      'bright open-air Vietnamese specialty shop veranda flooded with natural daylight',
      '',
      'Cảnh 1: Bày mẹt bánh dừa nướng và bao bì (mẹt tre) – eye-level straight-on',
      'Đính kèm: ảnh 2 + ảnh 2 (nền có bày túi)',
      'Plaintext',
      'Vertical 9:16 photo. Replace the entire original background, keep the same wicker tray.',
      '',
      'Mẹo chỉnh nhanh (thêm vào cuối prompt nếu cần chỉnh):',
      'Sản phẩm nhỏ: the product fills 90% of the frame',
      '',
      'thumb_up',
      'thumb_down',
      'more_horiz'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.sceneNo).toBe(1)
    expect(result.rows[0]!.images).toEqual([2, 2])
    expect(result.rows[0]!.prompt).toBe(
      'Vertical 9:16 photo. Replace the entire original background, keep the same wicker tray.'
    )
  })

  it('trả rỗng khi câu trả lời chưa có dữ liệu', () => {
    expect(parseGemResponse('Mình chưa hiểu yêu cầu.').rows).toEqual([])
  })

  it('đọc đủ 7 cảnh liên tiếp, không mất cảnh cuối', () => {
    const parts = []
    for (let i = 1; i <= 7; i++) {
      parts.push(`Cảnh ${i}: Tên cảnh ${i} – angle`)
      parts.push(`Đính kèm: ảnh ${i} + ảnh 2`)
      parts.push('Plaintext')
      parts.push(`Prompt cảnh ${i} nội dung đủ dài để vượt ngưỡng.`)
      parts.push('')
    }
    const result = parseGemResponse(parts.join('\n'))
    expect(result.rows.map((r) => r.sceneNo)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(result.rows[6]!.prompt).toContain('Prompt cảnh 7')
    expect(result.rows[6]!.images).toEqual([7, 2])
  })

  it('đọc đủ 6 cảnh khi Gem đánh số riêng và có khối nền chung', () => {
    const text = [
      'bright open-air Vietnamese specialty shop veranda flooded with natural daylight',
      '',
      'Cảnh 1: Bao bì sản phẩm – eye-level straight-on',
      'Đính kèm: ảnh 2',
      'Plaintext',
      'Prompt scene 1 full text.',
      '',
      'Cảnh 2: Bày đầy trên đĩa – 45-degree high angle',
      'Đính kèm: ảnh 3 + ảnh 2',
      'Plaintext',
      'Prompt scene 2 full text.',
      '',
      'Cảnh 3: Cầm ba cây – POV',
      'Đính kèm: ảnh 4 + ảnh 2',
      'Plaintext',
      'Prompt scene 3 full text.',
      '',
      'Cảnh 4: Bẻ đôi lộ nhân – macro detail',
      'Đính kèm: ảnh 5 + ảnh 2',
      'Plaintext',
      'Prompt scene 4 full text.',
      '',
      'Cảnh 5: Chiên trên chảo – side angle',
      'Đính kèm: ảnh 1 + ảnh 2',
      'Plaintext',
      'Prompt scene 5 full text.',
      '',
      'Cảnh 6: Cơm lạp xưởng – top-down',
      'Đính kèm: ảnh 6 + ảnh 2',
      'Plaintext',
      'Prompt scene 6 full text.',
      '',
      'Mẹo chỉnh nhanh: thêm chi tiết nếu cần.'
    ].join('\n')
    const result = parseGemResponse(text)
    expect(result.rows.map((r) => r.sceneNo)).toEqual([1, 2, 3, 4, 5, 6])
    expect(result.rows.map((r) => r.images)).toEqual([[2], [3, 2], [4, 2], [5, 2], [1, 2], [6, 2]])
    expect(result.rows.map((r) => r.prompt)).toEqual([
      'Prompt scene 1 full text.',
      'Prompt scene 2 full text.',
      'Prompt scene 3 full text.',
      'Prompt scene 4 full text.',
      'Prompt scene 5 full text.',
      'Prompt scene 6 full text.'
    ])
  })
})

describe('matchPromptCard', () => {
  const rows = [
    { sceneNo: 1, name: 'Vớt cá cơm chiên giòn', angle: null, prompt: null, images: [1, 3], raw: '' },
    { sceneNo: 2, name: 'Đĩa cá cơm rim mặn ngọt', angle: null, prompt: null, images: [2, 3], raw: '' },
    { sceneNo: 7, name: 'Chấm khô mực vào nước mắm ớt', angle: null, prompt: null, images: [7, 2], raw: '' }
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
