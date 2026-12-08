import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const dataRoot = path.join(root, '.verify-step1-data')
const appData = path.join(root, '.verify-step1-appdata')
const ffmpeg = process.env.FFMPEG_PATH || 'C:\\Users\\TA ANH TUAN\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.0.2-full_build\\bin\\ffmpeg.exe'

function clean(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 })
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true })
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`)
}

async function main() {
  if (!fs.existsSync(path.join(root, 'out', 'main', 'index.js'))) {
    throw new Error('Chưa có bản dựng. Chạy npm run build trước.')
  }
  clean(dataRoot)
  clean(appData)
  fs.mkdirSync(dataRoot, { recursive: true })

  const sample = path.join(dataRoot, 'sample.mp4')
  // Tạo video 6 giây có 2 cảnh khác nhau để ffmpeg scene detect có thể nhận ra.
  run(ffmpeg, [
    '-y',
    '-f', 'lavfi', '-i', 'color=c=orange:s=720x1280:d=2',
    '-f', 'lavfi', '-i', 'color=c=blue:s=720x1280:d=2',
    '-f', 'lavfi', '-i', 'color=c=green:s=720x1280:d=2',
    '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]',
    '-map', '[v]',
    '-pix_fmt', 'yuv420p',
    sample
  ])

  const app = await electron.launch({
    args: ['.'],
    cwd: root,
    env: {
      ...process.env,
      APPDATA: appData,
      LOCALAPPDATA: appData,
      FOODTOOL_DATA_ROOT: dataRoot,
      ELECTRON_ENABLE_LOGGING: '1'
    }
  })
  const page = await app.firstWindow({ timeout: 30000 })
  const errors = []
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  page.on('pageerror', (err) => errors.push(String(err)))

  try {
    await page.waitForTimeout(1500)
    const project = await page.evaluate(async () => {
      const r = await window.foodTool.projects.create({ name: 'Bánh tráng test GĐ2' })
      if (!r.ok) throw new Error(r.error.messageVi)
      return r.data
    })

    const imported = await page.evaluate(async ({ projectId, sample }) => {
      const r = await window.foodTool.scenes.importSource({
        projectId,
        localPath: sample,
        caption: 'Bánh tráng ngon #doanvat #snack #doanvat',
        hashtags: '',
        productName: 'Bánh tráng',
        productInfo: 'Gói 200g'
      })
      if (!r.ok) throw new Error(r.error.messageVi + ' | ' + (r.error.fixHint || ''))
      return r.data
    }, { projectId: project.id, sample })

    console.log(`Đã tạo ${imported.scenes.length} cảnh, thời lượng ${imported.durationSeconds}s`)
    if (!imported.scenes.length) throw new Error('Không tạo được cảnh')
    if (!imported.project.caption || !imported.project.caption.includes('Bánh tráng ngon')) throw new Error('Caption chưa lưu')
    if (!imported.project.hashtags || !imported.project.hashtags.includes('#doanvat')) throw new Error('Hashtag chưa lưu')

    const excelDir = path.join(dataRoot, 'Excel')
    const excelFiles = fs.existsSync(excelDir) ? fs.readdirSync(excelDir).filter((n) => n.endsWith('.xlsx')) : []
    console.log(`Excel: ${excelFiles.join(', ') || '(không có)'}`)
    if (!excelFiles.length) throw new Error('Chưa tạo file Excel theo ngày')

    const scenesOnDisk = fs.existsSync(path.join(dataRoot, 'DuAn')) 
      ? fs.readdirSync(path.join(dataRoot, 'DuAn'))
      : []
    console.log(`Dự án: ${scenesOnDisk.join(', ')}`)

    if (errors.length) {
      console.log('Console errors:')
      for (const e of errors.slice(0, 10)) console.log(' - ' + e)
    }
    console.log('SMOKE GĐ2 OK')
  } finally {
    await app.close().catch(() => {})
    // giữ data để debug nếu cần
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
