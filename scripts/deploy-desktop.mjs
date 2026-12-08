import fs from 'node:fs'
import path from 'node:path'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'dist', 'win-unpacked')
const exeName = 'FoodClip.exe'
const dest = process.env.FOODCLIP_HOME ?? 'E:\\FoodClip'

function fail(message) {
  console.error(`Lỗi: ${message}`)
  process.exit(1)
}

if (!fs.existsSync(path.join(source, exeName))) {
  fail('Chưa có bản đóng gói. Hãy chạy "npm run pack:dir" trước.')
}

if (source.toLowerCase() === dest.toLowerCase()) {
  fail('Thư mục đích trùng với thư mục đóng gói.')
}

fs.mkdirSync(dest, { recursive: true })
let copied = 0
try {
  execFileSync(
    'robocopy.exe',
    [source, dest, '/E', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/R:2', '/W:1'],
    { windowsHide: true }
  )
} catch (error) {
  copied = error.status ?? 16
}
// Robocopy: 0-7 là thành công (1 = có tệp được chép), từ 8 là lỗi.
if (copied >= 8) fail(`Không chép được ứng dụng (mã ${copied}).`)

const exe = path.join(dest, exeName)
if (!fs.existsSync(exe)) fail('Không tìm thấy FoodClip.exe sau khi chép.')

const quote = (value) => `'${value.replace(/'/g, "''")}'`
const script = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnkPath = Join-Path $desktop 'FoodClip.lnk'
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut($lnkPath)
$lnk.TargetPath = ${quote(exe)}
$lnk.WorkingDirectory = ${quote(dest)}
$lnk.IconLocation = ${quote(`${exe},0`)}
$lnk.Description = 'FoodClip - Xưởng làm video đồ ăn vặt'
$lnk.Save()
Write-Output $lnkPath
`

const encoded = Buffer.from(script, 'utf16le').toString('base64')
let shortcut = ''
try {
  shortcut = execFileSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    { encoding: 'utf8', windowsHide: true }
  ).trim()
} catch (error) {
  fail(`Không tạo được lối tắt: ${error.message}`)
}

console.log(`Đã chép ứng dụng: ${dest}`)
console.log(`Đã tạo lối tắt: ${shortcut}`)
