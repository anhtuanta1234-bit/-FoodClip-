import { describe, expect, it } from 'vitest'
import { buildScenes, dHashKey, groupDuplicates, grayscaleDownsample, hammingDistance, parseFfmpegSceneLog, similarity, splitCaption } from '@shared/scene-utils'

describe('split caption', () => {
  it('tach hashtag giu thu tu, bo trung', () => {
    const result = splitCaption('An khao #AnVat #anVat #AnVat')
    expect(result.tags).toEqual(['AnVat', 'anVat'])
    expect(result.caption).toBe('An khao')
  })

  it('thay hashtag bang khoang trang', () => {
    const result = splitCaption('#AnVat   An khao   #anVat')
    expect(result.caption).toBe('An khao')
  })

  it('chuoi rong deu tra ve rong', () => {
    expect(splitCaption('')).toEqual({ caption: '', tags: [] })
  })
})

describe('dHash', () => {
  it('hai anh giong nhau co hamming = 0', () => {
    const pixels = new Uint8ClampedArray(16 * 16 * 4)
    const hash = dHashKey(pixels, 16, 16)
    expect(hammingDistance(hash, hash)).toBe(0)
    expect(similarity(hash, hash)).toBe(1)
  })

  it('giam sang 16x16', () => {
    const { data, width, height } = grayscaleDownsample(new Uint8ClampedArray(4 * 4 * 4), 4, 4, 16)
    expect(width).toBe(16)
    expect(height).toBe(16)
    expect(data.length).toBe(256)
  })

  it('anh khac nhau se co similarity < 1', () => {
    const gradient = new Uint8ClampedArray(64 * 64 * 4)
    for (let i = 0; i < gradient.length; i += 4) {
      gradient[i] = (i / 4) % 256
      gradient[i + 1] = 255 - (i / 4) % 256
      gradient[i + 2] = 128
      gradient[i + 3] = 255
    }
    const noise = new Uint8ClampedArray(64 * 64 * 4)
    for (let i = 0; i < noise.length; i += 4) {
      noise[i] = Math.floor(Math.random() * 256)
      noise[i + 1] = Math.floor(Math.random() * 256)
      noise[i + 2] = Math.floor(Math.random() * 256)
      noise[i + 3] = 255
    }
    const hashA = dHashKey(gradient, 64, 64)
    const hashB = dHashKey(noise, 64, 64)
    expect(similarity(hashA, hashB)).toBeLessThan(1)
  })
})

describe('group duplicates', () => {
  it('gom canh trung vao nhom giu canh dau', () => {
    const groups = groupDuplicates(
      [
        { id: 'c1', hash: 'aaaaaaaa' },
        { id: 'c2', hash: 'aaaaaaaa' },
        { id: 'c3', hash: 'bbbbbbbb' }
      ],
      0.9
    )
    expect(groups).toHaveLength(1)
    expect(groups[0]!.map((item) => item.id)).toEqual(['c1', 'c2'])
  })

  it('khong gom anh khac nhau', () => {
    const groups = groupDuplicates(
      [
        { id: 'c1', hash: '00000000' },
        { id: 'c2', hash: 'ffffffff' }
      ],
      0.9
    )
    expect(groups).toHaveLength(0)
  })
})

describe('ffmpeg scene parsing', () => {
  it('doc moc frame tu log showinfo', () => {
    const log = 'frame= 3 fps=0.3 q=28.0 size=1234kB time=00:00:00.00 bitrate=0.1kbits/s\n[libx264 @ 1] frame= 5 fps=0.5 q=28.0 size=1234kB time=00:00:00.40 bitrate=0.1kbits/s\nn:    1 pts_time:00:00:00.400 scene:0\nn:    2 pts_time:00:00:00.800 scene:1\n'
    expect(parseFfmpegSceneLog(log)).toEqual([0.4, 0.8])
  })

  it('boi cac moc nho hon 0', () => {
    expect(parseFfmpegSceneLog('no timestamps here')).toEqual([])
  })

  it('tach cac doan canh dai hon 0.6 giay', () => {
    const scenes = buildScenes([1, 3], 10, 0.6)
    expect(scenes).toEqual([
      { tStart: 0, tEnd: 1 },
      { tStart: 1, tEnd: 3 },
      { tStart: 3, tEnd: 10 }
    ])
  })

  it('gom doan ngan vao doan lon ke tiep', () => {
    const scenes = buildScenes([0.5, 2.5, 3.1, 9.9], 12, 0.6)
    expect(scenes).toEqual([
      { tStart: 0.5, tEnd: 2.5 },
      { tStart: 2.5, tEnd: 3.1 },
      { tStart: 3.1, tEnd: 9.9 },
      { tStart: 9.9, tEnd: 12 }
    ])
  })
})
