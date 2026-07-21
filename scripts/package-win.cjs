const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')

function resolveSystem7Zip({ platform = process.platform, exists = fs.existsSync } = {}) {
  if (platform !== 'win32') return undefined
  return [
    'C:/Program Files/7-Zip/7z.exe',
    'C:/Program Files (x86)/7-Zip/7z.exe'
  ].find(exists)
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, options)
    child.once('error', reject)
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Electron Builder exited with code ${code ?? 'unknown'}.`)))
  })
}

async function main() {
  const root = path.resolve(__dirname, '..')
  const environment = { ...process.env }
  const local7Zip = resolveSystem7Zip()
  if (local7Zip && !environment.ELECTRON_BUILDER_7ZIP_PATH) environment.ELECTRON_BUILDER_7ZIP_PATH = local7Zip
  await run(process.execPath, [path.join(root, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'zip', '--x64'], { cwd: root, env: environment, stdio: 'inherit', windowsHide: true })
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1 })

module.exports = { resolveSystem7Zip }
