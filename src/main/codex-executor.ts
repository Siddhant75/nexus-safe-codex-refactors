import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { win32 } from 'node:path'
import { promisify } from 'node:util'
import type { CodexAvailability, CodexRunStatus } from '../shared/types'

const execFileAsync = promisify(execFile)
const MAX_LOG_LINES = 120

interface OutputStream {
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown
}

interface CodexProcess {
  stdout: OutputStream
  stderr: OutputStream
  on(event: 'close', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (error: Error) => void): unknown
  kill(): boolean
}

type SpawnCodex = (command: string, args: string[], options: {
  cwd: string
  env: NodeJS.ProcessEnv
  shell: false
  windowsHide: true
  stdio: ['ignore', 'pipe', 'pipe']
}) => CodexProcess

interface CodexCommandResolutionOptions {
  platform?: NodeJS.Platform
  arch?: string
  envPath?: string
  appData?: string
  exists?: (path: string) => boolean
  pathApi?: Pick<typeof win32, 'join'>
}

interface StartOptions {
  cwd: string
  prompt: string
  onOutput(message: string): void
}

interface RunResult {
  status: Extract<CodexRunStatus, 'completed' | 'failed' | 'cancelled'>
  log: string[]
}

export function normalizeCodexLine(line: string): string {
  const trimmed = line.trim()
  if (!trimmed) return ''
  try {
    const event = JSON.parse(trimmed) as { item?: { text?: string; title?: string }; message?: string; text?: string; type?: string }
    return event.item?.text ?? event.item?.title ?? event.message ?? event.text ?? event.type ?? trimmed
  } catch {
    return trimmed
  }
}

export function withScopedSafeDirectory(environment: NodeJS.ProcessEnv, worktreePath: string): NodeJS.ProcessEnv {
  const parsedCount = Number.parseInt(environment.GIT_CONFIG_COUNT ?? '0', 10)
  const configCount = Number.isSafeInteger(parsedCount) && parsedCount >= 0 ? parsedCount : 0
  return {
    ...environment,
    GIT_CONFIG_COUNT: String(configCount + 1),
    [`GIT_CONFIG_KEY_${configCount}`]: 'safe.directory',
    [`GIT_CONFIG_VALUE_${configCount}`]: worktreePath
  }
}

export function resolveCodexCommand({
  platform = process.platform,
  arch = process.arch,
  envPath = process.env.PATH,
  appData = process.env.APPDATA,
  exists = existsSync,
  pathApi = win32
}: CodexCommandResolutionOptions = {}): string {
  if (platform !== 'win32') return 'codex'

  const platformPackage = arch === 'arm64' ? 'codex-win32-arm64' : arch === 'x64' ? 'codex-win32-x64' : undefined
  const targetTriple = arch === 'arm64' ? 'aarch64-pc-windows-msvc' : arch === 'x64' ? 'x86_64-pc-windows-msvc' : undefined
  if (!platformPackage || !targetTriple) return 'codex'

  const npmBinDirectories = [...new Set([
    ...(envPath ?? '').split(';').filter((entry) => entry.length > 0),
    ...(appData ? [pathApi.join(appData, 'npm')] : [])
  ])]

  for (const npmBinDirectory of npmBinDirectories) {
    const packageRoots = [
      pathApi.join(npmBinDirectory, 'node_modules', '@openai', 'codex', 'node_modules', '@openai', platformPackage),
      pathApi.join(npmBinDirectory, 'node_modules', '@openai', platformPackage)
    ]
    for (const packageRoot of packageRoots) {
      const executable = pathApi.join(packageRoot, 'vendor', targetTriple, 'bin', 'codex.exe')
      if (exists(executable)) return executable
    }
  }

  return 'codex'
}

export async function checkCodexAvailability(runVersion: () => Promise<string>): Promise<CodexAvailability> {
  try {
    const version = await runVersion()
    return { available: true, version: version.trim(), message: 'Codex CLI is ready.' }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { available: false, message: `Codex CLI is unavailable. Install and sign in to the standalone CLI, then restart Nexus. (${detail.slice(0, 180)})` }
  }
}

export async function detectCodexAvailability(command = resolveCodexCommand()): Promise<CodexAvailability> {
  return checkCodexAvailability(async () => {
    const { stdout } = await execFileAsync(command, ['--version'], { windowsHide: true, timeout: 8_000 })
    return stdout
  })
}

export class CodexExecutor {
  private active?: { process: CodexProcess; cancelled: boolean }

  constructor(
    private readonly spawnCodex: SpawnCodex = spawn as unknown as SpawnCodex,
    private readonly resolveCommand: () => string = resolveCodexCommand
  ) {}

  start(options: StartOptions): Promise<RunResult> {
    if (this.active) return Promise.reject(new Error('A Codex run is already running.'))
    const log: string[] = []
    const append = (value: string): void => {
      const message = normalizeCodexLine(value)
      if (!message) return
      log.push(message)
      if (log.length > MAX_LOG_LINES) log.splice(0, log.length - MAX_LOG_LINES)
      options.onOutput(message)
    }
    let childProcess: CodexProcess
    try {
      childProcess = this.spawnCodex(this.resolveCommand(), ['exec', '--json', '--sandbox', 'workspace-write', options.prompt], {
        cwd: options.cwd,
        env: withScopedSafeDirectory(process.env, options.cwd),
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      return Promise.reject(error)
    }
    this.active = { process: childProcess, cancelled: false }
    return new Promise<RunResult>((resolve) => {
      let stdoutBuffer = ''
      const flush = (): void => {
        if (stdoutBuffer.trim()) append(stdoutBuffer)
        stdoutBuffer = ''
      }
      childProcess.stdout.on('data', (chunk) => {
        stdoutBuffer += chunk.toString()
        const lines = stdoutBuffer.split(/\r?\n/)
        stdoutBuffer = lines.pop() ?? ''
        lines.forEach(append)
      })
      childProcess.stderr.on('data', (chunk) => append(chunk.toString()))
      const finish = (status: RunResult['status']): void => {
        flush()
        if (this.active?.process === childProcess) this.active = undefined
        resolve({ status, log })
      }
      childProcess.on('close', (code) => finish(this.active?.process === childProcess && this.active.cancelled ? 'cancelled' : code === 0 ? 'completed' : 'failed'))
      childProcess.on('error', (error) => { append(error.message); finish('failed') })
    })
  }

  cancel(): boolean {
    if (!this.active) return false
    this.active.cancelled = true
    return this.active.process.kill()
  }
}
