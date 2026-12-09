import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const shots = path.join(root, '.verify-shots')
const dataRoot = path.join(root, '.verify-data')
const realPointerDir = path.join(process.env.APPDATA ?? '', 'FoodTool')
const realPointerFile = path.join(realPointerDir, 'goc.json')
const originalPointer = fs.existsSync(realPointerFile) ? fs.readFileSync(realPointerFile, 'utf8') : null

function restorePointer() {
  if (originalPointer === null) {
    fs.rmSync(realPointerFile, { force: true })
    try {
      fs.rmdirSync(realPointerDir)
    } catch {
      // thư mục còn tệp khác thì để nguyên
    }
    return
  }
  fs.mkdirSync(realPointerDir, { recursive: true })
  fs.writeFileSync(realPointerFile, originalPointer, 'utf8')
}

process.on('exit', restorePointer)
const appData = path.join(root, '.verify-appdata')

function clean(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
}

async function launch() {
  const app = await electron.launch({
    args: ['.'],
    cwd: root,
    env: {
      ...process.env,
      APPDATA: appData,
      LOCALAPPDATA: appData,
      FOODCLIP_DATA_ROOT: dataRoot,
      ELECTRON_ENABLE_LOGGING: '1'
    }
  })
  const page = await app.firstWindow({ timeout: 30000 })
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  await page.setViewportSize({ width: 1400, height: 900 }).catch(() => {})
  return { app, page, errors }
}

async function main() {
  if (!fs.existsSync(path.join(root, 'out', 'main', 'index.js'))) {
    throw new Error('Chưa có bản dựng. Chạy "npm run build" trước.')
  }
  clean(shots)
  clean(dataRoot)
  fs.mkdirSync(shots, { recursive: true })

  const errors = []
  const overflow = []
  let first

  try {
    first = await launch()
    errors.push(...first.errors)
    const { page } = first

    const shot = async (name) => {
      await page.waitForTimeout(450)
      const file = path.join(shots, `${name}.png`)
      await page.screenshot({ path: file })
      const layout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth
      }))
      if (layout.scrollWidth > layout.innerWidth + 1) {
        overflow.push(`${name}: rộng ${layout.scrollWidth}px trên khung ${layout.innerWidth}px`)
      }
      console.log(`Ảnh: ${path.relative(root, file)}`)
    }

    const clickText = async (text, timeout = 12000) => {
      const target = page.getByRole('button', { name: text, exact: true }).first()
      await target.waitFor({ state: 'visible', timeout })
      await target.click()
      await page.waitForTimeout(400)
    }

    await page.waitForTimeout(1800)
    await shot('01-onboarding-chao')

    await clickText('Bắt đầu thiết lập')
    await shot('02-onboarding-du-lieu')

    await clickText('Tiếp tục')
    await shot('03-onboarding-chrome')

    await clickText('Tiếp tục')
    await shot('04-onboarding-ky-nang')

    await clickText('Vào xưởng làm video')
    await page.waitForTimeout(1200)
    await shot('05-trang-chu')

    await clickText('Kỹ năng')
    await shot('06-ky-nang')

    await clickText('Tài khoản')
    await shot('07-tai-khoan')

    await clickText('Hướng dẫn')
    await shot('08-huong-dan')

    await clickText('Cài đặt')
    await shot('09-cai-dat')

    await clickText('Chẩn đoán')
    await shot('10-chan-doan')

    await clickText('Trang chủ')
    await clickText('Tạo dự án mới')
    await shot('11-hop-tao-du-an')

    await page.getByPlaceholder(/Bánh tráng trộn/).first().fill('Dự án kiểm tra')
    await page.getByRole('button', { name: 'Tạo dự án', exact: true }).click()
    await page.getByText('Lấy cảnh từ video nguồn', { exact: false }).first().waitFor({ timeout: 12000 })
    await shot('12-du-an-moi')

    const now = new Date()
    const dayKey = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`
    const dayDir = path.join(dataRoot, 'output', 'video', dayKey)
    const projects = fs.existsSync(dayDir)
      ? fs.readdirSync(dayDir).filter((name) => fs.statSync(path.join(dayDir, name)).isDirectory())
      : []
    if (!projects.some((name) => name === 'Dự án kiểm tra')) {
      throw new Error(`Không thấy thư mục dự án mới. Hiện có: ${projects.join(', ') || '(trống)'}`)
    }
    const files = fs.readdirSync(path.join(dayDir, 'Dự án kiểm tra'))
    for (const folder of ['01_nguon', '02_canh', '08_xuat']) {
      if (!files.includes(folder)) throw new Error(`Dự án thiếu thư mục ${folder}`)
    }

    await first.app.close()
    first = null

    // Mở lại để chắc rằng thiết lập và dự án đã được lưu thật.
    const second = await launch()
    errors.push(...second.errors)
    await second.page.waitForTimeout(1500)
    const onboardingVisible = await second.page.getByText('Bắt đầu thiết lập', { exact: false }).count()
    if (onboardingVisible > 0) throw new Error('Mở lại vẫn hiện phần thiết lập lần đầu')
    const navVisible = await second.page.getByText('Trang chủ', { exact: true }).count()
    if (navVisible === 0) throw new Error('Mở lại không thấy thanh điều hướng')
    await second.page.screenshot({ path: path.join(shots, '13-mo-lai.png') })
    console.log('Ảnh: .verify-shots\\13-mo-lai.png')
    await second.app.close()
  } finally {
    if (first) await first.app.close().catch(() => {})
  }

  restorePointer()

  if (overflow.length) {
    console.error('\nCó màn hình bị tràn ngang:')
    for (const item of overflow) console.error(` - ${item}`)
  }
  if (errors.length) {
    console.error('\nCó lỗi trong giao diện:')
    for (const error of errors) console.error(` - ${error}`)
  }
  if (errors.length || overflow.length) {
    process.exitCode = 1
  } else {
    console.log('\nGiao diện ổn: không lỗi, không tràn ngang. Ảnh lưu trong .verify-shots')
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
