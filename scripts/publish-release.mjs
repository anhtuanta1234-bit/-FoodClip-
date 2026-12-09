import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const distDir = path.join(root, 'dist')

function readVersion() {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const version = String(pkg.version ?? '').trim()
  if (!version) throw new Error('Không đọc được số phiên bản trong package.json')
  return version
}

async function githubFetch(url, init = {}) {
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'FoodClip-release',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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

async function uploadAsset(release, asset) {
  const base = String(release.upload_url).split('{')[0]
  const uploadUrl = `${base}?name=${encodeURIComponent(asset.name)}&size=${encodeURIComponent(String(asset.size))}`
  const stream = fs.createReadStream(asset.path)
  const buffer = fs.readFileSync(asset.path)
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    body: buffer
  })
  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Không tải lên GitHub ${asset.name}: ${response.status} ${body.slice(0, 300)}`)
  }
}

async function main() {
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

  const repo = process.env.GITHUB_REPO ?? process.env.GITHUB_REPOSITORY ?? 'ten-tai-khoan/FoodClip'
  const releaseBody = process.env.RELEASE_NOTES?.trim() || `FoodClip phiên bản ${version}.`

  const releases = await githubFetch(`https://api.github.com/repos/${repo}/releases?per_page=10`)
  const existing = (Array.isArray(releases) ? releases : releases?.releases ?? []).find((item) => item?.tag_name === tag)
  if (existing && (existing.assets?.length ?? 0) > 0) {
    console.log(`Đã có bản phát hành ${tag}, dùng lại.`)
    for (const artifact of artifacts) {
      if (artifact.name !== existing.assets?.[0]?.name) continue
      await uploadAsset(existing, { name: artifact.name, size: fs.statSync(artifact.path).size, path: artifact.path })
      console.log(`Đã gắn ${artifact.name} vào bản ${tag}`)
    }
    return
  }

  if (existing) {
    // Bản cũ không có file đính kèm thì xoá để tạo bản mới đầy đủ.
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

  for (const artifact of artifacts) {
    await uploadAsset(release, { name: artifact.name, size: fs.statSync(artifact.path).size, path: artifact.path })
    console.log(`Đã gắn ${artifact.name} vào bản ${tag}`)
  }
}

main()
  .then(() => {
    console.log(`Đã phát hành FoodClip phiên bản ${readVersion()} lên GitHub. Người dùng chỉ cần bấm “Cập nhật ngay”.`)
  })
  .catch((error) => {
    console.error('Lỗi phát hành bản mới: ' + (error instanceof Error ? error.message : String(error)))
    process.exit(1)
  })
