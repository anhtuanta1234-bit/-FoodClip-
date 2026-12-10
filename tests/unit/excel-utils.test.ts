import { describe, expect, it } from 'vitest'
import { buildExcelRow, dailyExcelFileName, dayFolderName, emptyStatus, separateAdjacentSameProduct, statusAfterFetchScenes, statusAfterExport, toSheetModel, vietnamDateKey, isValidStatus } from '@shared/excel-utils'

describe('excel daily row', () => {
  it('tao duong dan file theo ngay Viet Nam', () => {
    expect(dailyExcelFileName(new Date(2026, 10, 7))).toBe('foodclip - 07-11-2026.xlsx')
    expect(dayFolderName(new Date(2026, 10, 7))).toBe('07-11-2026')
    expect(vietnamDateKey(new Date(2026, 10, 7))).toBe('2026-11-07')
  })

  it('xoa trang thai khong hop le ve trang thai cho', () => {
    expect(emptyStatus()).toBe('ch\u1edd')
    expect(statusAfterFetchScenes()).toBe('\u0111\u00e3 l\u1ea5y c\u1ea3nh')
    expect(statusAfterExport()).toBe('\u0111\u00e3 xu\u1ea5t')
    expect(isValidStatus('ch\u1edd')).toBe(true)
    expect(isValidStatus('khong phai trang thai')).toBe(false)
  })

  it('tinh STT tu so luong ban dau', () => {
    const row = buildExcelRow({
      stt: 1,
      createdAt: Date.now(),
      projectName: 'Banh trang bo',
      sourceUrl: 'https://tiktok.com/@user/video/123',
      caption: 'Anh vat nhi',
      hashtags: '#AnVat',
      productName: 'Banh trang bo',
      productInfo: 'Goi lon 200g',
      sourceFileName: 'source.mp4',
      status: '\u0111\u00e3 l\u1ea5y c\u1ea3nh',
      note: null
    })
    expect(row.stt).toBe(1)
    expect(row.status).toBe('\u0111\u00e3 l\u1ea5y c\u1ea3nh')
    expect(row.caption).toBe('Anh vat nhi')
    expect(row.hashtags).toBe('#AnVat')
  })

  it('doi trang thai le khi khong hop le', () => {
    const row = buildExcelRow({
      stt: 3,
      createdAt: Date.now(),
      projectName: 'Banh trang bo',
      sourceUrl: null,
      caption: null,
      hashtags: null,
      productName: null,
      productInfo: null,
      sourceFileName: null,
      status: 'khong phai trang thai',
      note: null
    })
    expect(row.status).toBe('ch\u1edd')
  })

  it('to ban ghi doi ve moc hop le', () => {
    const model = toSheetModel(
      [
        {
          stt: 2,
          createdAt: Date.now(),
          projectName: 'Banh trang bo',
          sourceUrl: null,
          caption: '  ',
          hashtags: '',
          productName: null,
          productInfo: null,
          sourceFileName: null,
          status: 'trang thai le',
          note: null
        }
      ],
      'Excel\\20261107.xlsx',
      'Du an'
    )
    expect(model.columns).toHaveLength(11)
    expect(model.rows[0]!.status).toBe('ch\u1edd')
    expect(model.rows[0]!.caption).toBeNull()
  })

  it('tach hai dong cung ten san pham khong dung canh nhau', () => {
    const rows = [
      { name: 'Banh dua nuong - video 1', product: 'Banh dua nuong' },
      { name: 'Banh dua nuong - video 2', product: 'Banh dua nuong' },
      { name: 'Banh trang - video 1', product: 'Banh trang' }
    ]
    const separated = separateAdjacentSameProduct(rows, (row) => row.product)
    expect(separated.map((row) => row.name)).toEqual([
      'Banh dua nuong - video 1',
      'Banh trang - video 1',
      'Banh dua nuong - video 2'
    ])
  })

  it('giua nguyen thu tu khi khong co cap nao cung ten san pham', () => {
    const rows = [
      { name: 'A - video 1', product: 'A' },
      { name: 'B - video 1', product: 'B' },
      { name: 'A - video 2', product: 'a' }
    ]
    expect(separateAdjacentSameProduct(rows, (row) => row.product)).toEqual(rows)
  })

  it('khong dao khi tat ca deu cung mot ten san pham', () => {
    const rows = [
      { name: 'A - video 1', product: 'A' },
      { name: 'A - video 2', product: 'A' }
    ]
    expect(separateAdjacentSameProduct(rows, (row) => row.product)).toEqual(rows)
  })
})
