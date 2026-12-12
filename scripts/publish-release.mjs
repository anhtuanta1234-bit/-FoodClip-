import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const distDir = path.join(root, 'dist')

function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const version = String(pkg.version ?? '').trim()
  if (!version) throw new Error('Không đọc được số phiên bản trong package.json')
  // Quy tắc tên phiên bản: số cuối 1..10, số giữa 0..10 (xem scripts/bump-version.mjs).
  const parts = version.split('.').map((part) => Number(part))
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part) || part < 0)) {
    throw new Error(`Số phiên bản không hợp lệ: ${version}`)
  }
  if (parts[2] < 1 || parts[2] > 10 || parts[1] > 10) {
    throw new Error(
      `Số phiên bản ${version} vượt quy tắc (số cuối chỉ đến 10). Hãy chạy "npm run bump-version" để chuẩn hoá rồi phát hành lại.`
    )
  }
  return version
}

function readRepoFromBuilder() {
  try {
    const yml = fs.readFileSync(path.join(root, 'electron-builder.yml'), 'utf8')
    const owner = yml.match(/^\s*owner:\s*(.+)$/m)?.[1]?.trim()
    const repo = yml.match(/^\s*repo:\s*(.+)$/m)?.[1]?.trim()
    if (owner && repo && owner !== 'ten-tai-khoan') return `${owner}/${repo}`
  } catch {
    // ignore
  }
  return ''
}

function readLocalConfig() {
  const candidates = [
    path.join(root, 'CauHinh', 'publish.local.json'),
    path.join(root, '.publish.local.json')
  ]
  for (const file of candidates) {
    try {
      if (!fs.existsSync(file)) continue
      return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    } catch {
      // ignore
    }
  }
  return {}
}

function resolveRepo() {
  const local = readLocalConfig()
  return (
    process.env.GITHUB_REPO ||
    process.env.GITHUB_REPOSITORY ||
    local.githubRepo ||
    readRepoFromBuilder() ||
    'anhtuanta1234-bit/-FoodClip-'
  )
}

function resolveToken() {
  const local = readLocalConfig()
  return process.env.GITHUB_TOKEN || local.githubToken || ''
}

async function githubFetch(url, init = {}) {
  const token = resolveToken()
  if (!token) throw new Error('Thiếu GITHUB_TOKEN. Đặt biến môi trường GITHUB_TOKEN hoặc tạo file CauHinh/publish.local.json.')
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'FoodClip-release',
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {})
    }
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`GitHub API ${response.status}: ${body.slice(0, 600)}`)
  }
  if (response.status === 204) return null
  return response.json()
}

function uploadAssetWithCurl(uploadUrl, assetPath, token) {
  // Dùng curl.exe để tải file nhị phân lớn lên GitHub Releases một cách ổn định trên Windows.
  const args = [
    '-sS',
    '-X',
    'PUT',
    '-H',
    'Accept: application/vnd.github+json',
    '-H',
    `Authorization: Bearer ${token}`,
    '-H',
    'Content-Type: application/octet-stream',
    '--data-binary',
    `@${assetPath}`,
    '-o',
    '-',
    '-w',
    '\n__HTTP_STATUS__:%{http_code}',
    uploadUrl
  ]
  const out = execFileSync('curl.exe', args, { encoding: 'utf8', windowsHide: true, maxBuffer: 20 * 1024 * 1024 })
  const m = out.match(/__HTTP_STATUS__:(\d+)/)
  const status = m ? Number(m[1]) : 0
  const body = out.replace(/\n__HTTP_STATUS__:\d+\s*$/, '')
  if (status < 200 || status >= 300) {
    throw new Error(`Không tải lên được ${path.basename(assetPath)} (HTTP ${status}): ${body.slice(0, 400)}`)
  }
  return body
}

async function main() {
  const token = resolveToken()
  if (!token) throw new Error('Thiếu GITHUB_TOKEN. Đặt biến môi trường GITHUB_TOKEN hoặc tạo file CauHinh/publish.local.json.')

  const version = readVersion()
  const tag = `v${version}`
  const artifacts = [
    { name: `FoodClip-${version}-setup.exe`, path: path.join(distDir, `FoodClip-${version}-setup.exe`) },
    { name: `FoodClip-${version}-win.zip`, path: path.join(distDir, `FoodClip-${version}-win.zip`) }
  ]
  for (const artifact of artifacts) {
    if (!fs.existsSync(artifact.path)) {
      throw new Error(`Thiếu tệp đóng gói: ${artifact.path}. Hãy chạy "npm run pack" trước.`)
    }
  }

  const repo = resolveRepo()
  const releaseBody = process.env.RELEASE_NOTES?.trim() || `FoodClip phiên bản ${version}.`

  const releases = await githubFetch(`https://api.github.com/repos/${repo}/releases?per_page=20`)
  let existing = (Array.isArray(releases) ? releases : []).find((item) => item?.tag_name === tag)

  const existingNames = new Set((existing?.assets ?? []).map((a) => a?.name))
  const hasAll = existing && artifacts.every((a) => existingNames.has(a.name))
  if (hasAll) {
    console.log(`Đã có bản phát hành ${tag} với đủ tệp. Không cần làm lại.`)
    console.log(`Link: ${existing.html_url}`)
    return
  }

  if (existing) {
    console.log(`Bản phát hành ${tag} đã tồn tại nhưng thiếu tệp. Tạo lại...`)
    await githubFetch(`https://api.github.com/repos/${repo}/releases/${existing.id}`, { method: 'DELETE' })
  }

  const release = await githubFetch(`https://api.github.com/repos/${repo}/releases`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tag_name: tag,
      target_commitish: 'main',
      name: `FoodClip v${version}`,
      body: releaseBody,
      draft: false,
      prerelease: false,
      generate_release_notes: true
    })
  })
  console.log(`Đã tạo bản phát hành ${tag}.`)

  const base = String(release.upload_url).split('{')[0]
  for (const artifact of artifacts) {
    const size = fs.statSync(artifact.path).size
    const uploadUrl = `${base}?name=${encodeURIComponent(artifact.name)}`
    console.log(`Đang tải lên ${artifact.name} (${Math.round(size / 1024 / 1024)} MB)...`)
    uploadAssetWithCurl(uploadUrl, artifact.path, token)
    console.log(`Đã gắn ${artifact.name} vào bản ${tag}.`)
  }

  console.log(`Đã phát hành FoodClip phiên bản ${version} lên GitHub.`)
  console.log(`Link: ${release.html_url}`)
  console.log('Người dùng chỉ cần mở FoodClip → Cài đặt → Cập nhật phiên bản → bấm “Cập nhật ngay”.')
}

main().catch((error) => {
  console.error('Lỗi phát hành bản mới: ' + (error instanceof Error ? error.message : String(error)))
  process.exit(1)
})
