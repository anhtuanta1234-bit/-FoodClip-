import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import pngToIco from 'png-to-ico'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const resources = path.join(root, 'resources')
const temp = path.join(root, '.icon-tmp')

const CHROME_CANDIDATES = [
  process.env.FOODTOOL_CHROME,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA ?? '', 'Google', 'Chrome', 'Application', 'chrome.exe')
].filter(Boolean)

function findChrome() {
  for (const candidate of CHROME_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate
  }
  throw new Error('Không tìm thấy Chrome để vẽ biểu tượng. Đặt biến FOODTOOL_CHROME.')
}

async function renderPng(browser, svgFile, size, outFile, transparent) {
  const svg = fs.readFileSync(svgFile, 'utf8')
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1
  })
  await page.setContent(
    `<!doctype html><html><head><style>
      html,body{margin:0;padding:0;background:transparent;width:${size}px;height:${size}px;overflow:hidden}
      svg{display:block;width:${size}px;height:${size}px}
    </style></head><body>${svg}</body></html>`,
    { waitUntil: 'load' }
  )
  await page.screenshot({ path: outFile, omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } })
  await page.close()
}

async function main() {
  const chrome = findChrome()
  fs.mkdirSync(temp, { recursive: true })
  console.log(`Chrome: ${chrome}`)

  const browser = await chromium.launch({ executablePath: chrome, headless: true })
  try {
    const sizes = [16, 24, 32, 48, 64, 128, 256]
    const pngs = []
    for (const size of sizes) {
      const file = path.join(temp, `icon-${size}.png`)
      await renderPng(browser, path.join(resources, 'logo-mark.svg'), size, file, true)
      pngs.push(file)
    }

    const big = path.join(temp, 'icon-512.png')
    await renderPng(browser, path.join(resources, 'logo.svg'), 512, big, true)
    fs.copyFileSync(big, path.join(resources, 'icon.png'))
    await renderPng(browser, path.join(resources, 'logo-mark.svg'), 256, path.join(resources, 'icon-256.png'), true)
    await renderPng(browser, path.join(resources, 'logo-mark.svg'), 32, path.join(resources, 'tray.png'), true)
    await renderPng(browser, path.join(resources, 'logo-mark.svg'), 64, path.join(resources, 'favicon.png'), true)

    const ico = await pngToIco(pngs)
    fs.writeFileSync(path.join(resources, 'icon.ico'), ico)
    console.log('Đã tạo: resources/icon.ico, icon.png, icon-256.png, tray.png, favicon.png')
  } finally {
    await browser.close()
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
