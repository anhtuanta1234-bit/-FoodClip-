import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from 'playwright-core'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const dataRoot = path.join(root, '.verify-browser-data')
const appData = path.join(root, '.verify-browser-appdata')
const foreignProfile = path.join(root, '.verify-foreign-chrome')
const FOREIGN_PORT = 9222

const chromeCandidates = [
  process.env.FOODTOOL_CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe')
].filter(Boolean)

function clean(dir) {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 })
}

function findChrome() {
  const found = chromeCandidates.find((file) => fs.existsSync(file))
  if (!found) throw new Error('Không tìm thấy Chrome để chạy kiểm tra')
  return found
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForForeignPort() {
  const deadline = Date.now() + 25000
  while (Date.now() < deadline) {
    if (await foreignAlive()) return
    await delay(250)
  }
  throw new Error(`Chrome lạ không mở cổng ${FOREIGN_PORT}`)
}

async function foreignAlive() {
  try {
    const response = await fetch(`http://127.0.0.1:${FOREIGN_PORT}/json/version`)
    return response.ok
  } catch {
    return false
  }
}

async function ownPortClosed(port) {
  try {
    await fetch(`http://127.0.0.1:${port}/json/version`)
    return false
  } catch {
    return true
  }
}

async function launchApp() {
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
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))
  return { app, page, errors }
}

async function callApi(page, expression, arg) {
  const result = await page.evaluate(expression, arg)
  if (!result || result.ok !== true) {
    throw new Error(`Lời gọi thất bại: ${JSON.stringify(result)}`)
  }
  return result.data
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function main() {
  if (!fs.existsSync(path.join(root, 'out', 'main', 'index.js'))) {
    throw new Error('Chưa có bản dựng. Chạy "npm run build" trước.')
  }
  clean(dataRoot)
  clean(appData)
  clean(foreignProfile)
  fs.mkdirSync(foreignProfile, { recursive: true })

  const chrome = findChrome()
  const marker = randomUUID()
  let foreign = null
  let appHandle = null
  const failures = []

  try {
    // 1. Một Chrome "lạ" của người dùng đang mở cổng 9222.
    foreign = spawn(
      chrome,
      [
        `--user-data-dir=${foreignProfile}`,
        `--remote-debugging-port=${FOREIGN_PORT}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--headless=new',
        `--foodtool-test-marker=${marker}`,
        'about:blank'
      ],
      { stdio: 'ignore', windowsHide: true }
    )
    await waitForForeignPort()
    assert(await foreignAlive(), 'Chrome lạ chưa sẵn sàng')
    console.log(`Chrome lạ đang giữ cổng ${FOREIGN_PORT} (PID ${foreign.pid})`)

    // 2. Mở app Food Tool với dữ liệu tách riêng.
    appHandle = await launchApp()
    const { page, errors } = appHandle
    await page.waitForTimeout(1500)

    const account = await callApi(page, () =>
      window.foodTool.accounts.create({ service: 'gemini', label: 'Kiểm tra cách ly' })
    )

    const opened = await callApi(page, (id) => window.foodTool.accounts.openLogin(id), account.id)
    const session = opened.session
    console.log(`Food Tool mở phiên riêng: PID ${session.pid}, cổng ${session.port}`)
    assert(session.port !== FOREIGN_PORT, 'Food Tool không được dùng lại cổng của Chrome lạ')
    assert(session.isOurs === true, 'Phiên mới phải được xác minh thuộc Food Tool')

    const sessions = await callApi(page, () => window.foodTool.browser.sessions())
    assert(sessions.length === 1, `Phải có đúng 1 phiên Food Tool, đang có ${sessions.length}`)
    assert(sessions[0].isOurs === true, 'Phiên Food Tool phải khớp tiến trình và thư mục')

    const report = await callApi(page, () => window.foodTool.diag.browserIsolation())
    console.log(`Cách ly: ${report.sessions.length} phiên riêng · cổng lạ: ${report.foreignPorts.join(', ') || 'không'}`)
    assert(report.ok === true, 'Báo cáo cách ly phải đạt')
    assert(report.foreignPorts.includes(FOREIGN_PORT), `Phải nhận ra cổng ${FOREIGN_PORT} là của chương trình khác`)
    assert(
      !report.sessions.some((item) => item.port === FOREIGN_PORT),
      'Không được coi Chrome lạ là phiên của Food Tool'
    )
    assert(await foreignAlive(), 'Chrome lạ phải còn sống sau khi kiểm tra cách ly')

    const check = await callApi(page, (id) => window.foodTool.accounts.check(id), account.id)
    console.log(`Kiểm tra đăng nhập: ${check.state} — ${check.messageVi}`)
    assert(check.state === 'chua_dang_nhap', 'Hồ sơ Chrome mới phải được nhận là chưa đăng nhập')
    assert(await foreignAlive(), 'Chrome lạ phải còn sống sau khi kiểm tra đăng nhập')

    // 3. Đóng đúng phiên của Food Tool.
    await callApi(page, (id) => window.foodTool.browser.close(id), session.id)
    assert(await foreignAlive(), `Đóng phiên Food Tool không được tắt Chrome lạ ở cổng ${FOREIGN_PORT}`)
    const foreignChild = foreign.exitCode === null
    assert(foreignChild, 'Tiến trình Chrome lạ không được bị tắt')
    assert(await ownPortClosed(session.port), 'Cổng của phiên Food Tool phải đóng sau khi đóng phiên')
    const after = await callApi(page, () => window.foodTool.browser.sessions())
    assert(after.length === 0, 'Danh sách phiên phải trống sau khi đóng')

    const profileOutsideRoot = !session.profileDir.toLowerCase().startsWith(root.toLowerCase())
    assert(profileOutsideRoot === false, 'Thư mục Chrome của Food Tool phải nằm trong ổ dữ liệu')
    assert(fs.existsSync(session.profileDir), 'Thư mục hồ sơ phải còn nguyên sau khi đóng phiên')

    if (errors.length) failures.push(...errors)
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error))
  } finally {
    if (appHandle) {
      const errors = appHandle.errors
      if (errors.length) failures.push(...errors)
      await appHandle.app.close().catch(() => {})
    }
    if (foreign && foreign.exitCode === null) {
      // Chỉ tắt đúng tiến trình Chrome do bài kiểm tra này tự mở.
      await new Promise((resolve) => {
        const killer = spawn('taskkill.exe', ['/PID', String(foreign.pid), '/T', '/F'], {
          stdio: 'ignore',
          windowsHide: true
        })
        killer.on('exit', resolve)
        killer.on('error', resolve)
      })
    }
    clean(foreignProfile)
  }

  if (failures.length) {
    console.error('\nCó lỗi:')
    for (const item of failures) console.error(` - ${item}`)
    process.exitCode = 1
  } else {
    console.log('\nCách ly trình duyệt ổn: không kết nối và không tắt Chrome lạ.')
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
