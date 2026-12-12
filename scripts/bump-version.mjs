import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Quy tắc đặt tên phiên bản của FoodClip:
 * - Số cuối (patch) chỉ chạy 1..10.
 * - Hết 10 ở số cuối thì tăng số giữa lên 1 và số cuối về 1 (0.4.10 -> 0.5.1).
 * - Số giữa cũng chỉ chạy 0..10; hết 10 ở số giữa thì tăng số đầu lên 1 và số giữa về 0.
 * Chạy: npm run bump-version
 */
const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

function normalize([major, minor, patch]) {
  let [x, y, z] = [major, minor, patch]
  while (z > 10) {
    z -= 10
    y += 1
  }
  while (y > 10) {
    y -= 10
    x += 1
  }
  if (z < 1) z = 1
  return [x, y, z]
}

function bumpVersion(version) {
  const parts = String(version)
    .trim()
    .replace(/^v/, '')
    .split('.')
    .map((part) => Number.parseInt(part, 10))
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part) || part < 0)) {
    throw new Error(`Số phiên bản không hợp lệ: ${version}`)
  }
  let [x, y, z] = normalize(parts)
  if (z < 10) {
    z += 1
  } else {
    z = 1
    y += 1
    if (y > 10) {
      y = 0
      x += 1
    }
  }
  return `${x}.${y}.${z}`
}

const pkgPath = path.join(root, 'package.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, ''))
const current = String(pkg.version ?? '').trim()
const next = bumpVersion(current)

pkg.version = next
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')

const constantsPath = path.join(root, 'src/shared/constants.ts')
const constants = fs.readFileSync(constantsPath, 'utf8')
const updated = constants.replace(/export const APP_VERSION = '[^']*'/, `export const APP_VERSION = '${next}'`)
if (updated === constants) throw new Error('Không tìm thấy APP_VERSION trong src/shared/constants.ts')
fs.writeFileSync(constantsPath, updated)

console.log(`Đã tăng phiên bản: ${current} -> ${next}`)
