// Pure helpers shared by the "Lay Canh" (extract scenes) step.

export interface CaptionSplit {
  caption: string
  tags: string[]
}

const TAG = /#[\p{L}\p{N}_]+/gu

/**
 * Split a raw caption into hashtag tokens and a clean caption string.
 * Hashtags keep first-seen order and are de-duplicated.
 * The caption replaces hashtags with a space, collapses repeated spaces and
 * keeps emoji plus line breaks.
 */
export function splitCaption(raw: string): CaptionSplit {
  const safe = raw ?? ''
  const matches = [...safe.matchAll(TAG)].map((m) => m[0].slice(1))
  const tags = [...new Set(matches.filter((tag) => tag.length > 0))].slice(0, 30)
  const caption = safe
    .replace(TAG, ' ')
    .replace(/ {2,}/g, ' ')
    .replace(/[ \t]*\r?\n[ \t]*/g, '\n')
    .trim()
  return { caption, tags }
}

/** Downscale an RGBA buffer to a square grayscale grid (default 16x16). */
export function grayscaleDownsample(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  outSize = 16
): { data: Float32Array; width: number; height: number } {
  const data = new Float32Array(outSize * outSize)
  const factorX = width / outSize
  const factorY = height / outSize
  for (let y = 0; y < outSize; y += 1) {
    for (let x = 0; x < outSize; x += 1) {
      let sum = 0
      let count = 0
      const yStart = Math.floor(y * factorY)
      const yEnd = Math.min(height, Math.ceil((y + 1) * factorY))
      const xStart = Math.floor(x * factorX)
      const xEnd = Math.min(width, Math.ceil((x + 1) * factorX))
      for (let sy = yStart; sy < yEnd; sy += 1) {
        for (let sx = xStart; sx < xEnd; sx += 1) {
          const idx = (sy * width + sx) * 4
          sum += 0.299 * pixels[idx]! + 0.587 * pixels[idx + 1]! + 0.114 * pixels[idx + 2]!
          count += 1
        }
      }
      data[y * outSize + x] = count > 0 ? sum / count / 255 : 0
    }
  }
  return { data, width: outSize, height: outSize }
}

/** Compute a 16x16 dHash key (256-bit) as a 32-character hex string. */
export function dHashKey(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  outSize = 16
): string {
  const { data } = grayscaleDownsample(pixels, width, height, outSize)
  const bits: string[] = []
  for (let i = 0; i < outSize; i += 1) {
    for (let j = 0; j < outSize; j += 1) {
      const left = data[i * outSize + j] ?? 0
      const right = data[i * outSize + (j + 1)] ?? 0
      bits.push(right > left ? '1' : '0')
    }
  }
  let hex = ''
  for (let i = 0; i < bits.length; i += 4) {
    hex += parseInt(bits.slice(i, i + 4).join(''), 2).toString(16).padStart(4, '0')
  }
  return hex
}

/** Hamming distance between two dHash keys (32 hex chars, one nibble per char). */
export function hammingDistance(a: string, b: string): number {
  if (a.length !== b.length) return 256
  let distance = 0
  for (let i = 0; i < a.length; i += 1) {
    const bitA = parseInt(a[i]!, 16).toString(2).padStart(4, '0')
    const bitB = parseInt(b[i]!, 16).toString(2).padStart(4, '0')
    for (let j = 0; j < 4; j += 1) {
      if (bitA[j] !== bitB[j]) distance += 1
    }
  }
  return distance
}

/** Similarity between two dHash keys: 1 - hamming/256. */
export function similarity(a: string, b: string): number {
  const distance = hammingDistance(a, b)
  return Math.max(0, Math.min(1, 1 - distance / 256))
}

/**
 * Group duplicate frames. The first frame of a run is kept; later frames with a
 * similarity >= threshold are marked as duplicates of the kept frame.
 */
export function groupDuplicates(
  frames: Array<{ id: string; hash: string }>,
  threshold: number
): Array<Array<{ id: string; hash: string }>> {
  const groups: Array<Array<{ id: string; hash: string }>> = []
  const used = new Set<string>()
  const pending = [...frames.filter((frame) => !used.has(frame.id))]
  for (const first of pending) {
    if (used.has(first.id)) continue
    const group = [first]
    used.add(first.id)
    const rest = pending.filter((frame) => frame.id !== first.id && !used.has(frame.id))
    for (const frame of rest) {
      const other = group[0]
      if (similarity(other.hash, frame.hash) >= threshold) {
        group.push(frame)
        used.add(frame.id)
      }
      if (group.length >= 2) break
    }
    if (group.length > 1) groups.push(group)
  }
  return groups
}

export interface SceneSegment {
  tStart: number
  tEnd: number
}

/** Parse ffmpeg showinfo log text into frame timestamps (seconds). */
export function parseFfmpegSceneLog(log: string): number[] {
  const timestamps: number[] = []
  const pattern = /pts_time:([0-9:.]+)/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(log)) !== null) {
    const raw = match[1]!
    const seconds = raw.includes(':') ? Number(raw.split(':')[0]) * 3600 + Number(raw.split(':')[1]) * 60 + Number(raw.split(':')[2]) : Number(raw)
    timestamps.push(Math.round(seconds * 1000) / 1000)
  }
  return timestamps.filter((value) => Number.isFinite(value) && value > 0)
}

/** Build scene segments from frame timestamps plus the source duration. */
export function buildScenes(timestamps: number[], duration: number, minDuration = 0.6): SceneSegment[] {
  const points = new Set<number>([0, duration])
  for (const value of timestamps) {
    if (value > 0 && value < duration) points.add(value)
  }
  const sorted = [...points].sort((a, b) => a - b)
  const segments: SceneSegment[] = []
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const start = sorted[i]!
    const end = sorted[i + 1]!
    if (end - start < minDuration) continue
    segments.push({ tStart: start, tEnd: end })
  }
  let merged = true
  while (merged) {
    merged = false
    for (let i = 0; i < segments.length; i += 1) {
      const segment = segments[i]!
      if (segment.tEnd - segment.tStart >= minDuration) continue
      if (i + 1 < segments.length) {
        segments[i + 1]!.tStart = segment.tStart
        segments.splice(i, 1)
        merged = true
        break
      }
      if (i - 1 >= 0) {
        segments[i - 1]!.tEnd = segment.tEnd
        segments.splice(i, 1)
        merged = true
        break
      }
    }
  }
  return segments
}
