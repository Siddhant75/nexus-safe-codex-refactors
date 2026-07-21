import { EventEmitter } from 'node:events'
import { win32 } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkCodexAvailability, CodexExecutor, normalizeCodexLine, resolveCodexCommand, withScopedSafeDirectory } from '../src/main/codex-executor'

class FakeProcess extends EventEmitter {
  stdout = new EventEmitter()
  stderr = new EventEmitter()
  killed = false
  kill(): boolean { this.killed = true; this.emit('close', 1); return true }
}

describe('Codex executor', () => {
  it('uses the Windows native executable from a global npm Codex install without a shell', () => {
    const npmBin = 'C:\\Users\\nexus\\AppData\\Roaming\\npm'
    const nativeExecutable = win32.join(
      npmBin,
      'node_modules',
      '@openai',
      'codex',
      'node_modules',
      '@openai',
      'codex-win32-x64',
      'vendor',
      'x86_64-pc-windows-msvc',
      'bin',
      'codex.exe'
    )

    expect(resolveCodexCommand({
      platform: 'win32',
      arch: 'x64',
      envPath: npmBin,
      appData: 'C:\\Users\\nexus\\AppData\\Roaming',
      pathApi: win32,
      exists: (candidate) => candidate === nativeExecutable
    })).toBe(nativeExecutable)
  })

  it('reports both usable and unavailable CLI states without starting a run', async () => {
    await expect(checkCodexAvailability(async () => 'codex 1.2.3')).resolves.toMatchObject({ available: true, version: 'codex 1.2.3' })
    await expect(checkCodexAvailability(async () => { throw new Error('not found') })).resolves.toMatchObject({ available: false, message: expect.stringContaining('unavailable') })
  })

  it('normalizes structured and plain CLI output for the runbook', () => {
    expect(normalizeCodexLine('{"type":"item.completed","item":{"text":"updated audit"}}')).toBe('updated audit')
    expect(normalizeCodexLine('plain output')).toBe('plain output')
  })

  it('closes stdin so a prompt-based Codex run does not wait for additional input', async () => {
    const process = new FakeProcess()
    let receivedArgs: string[] = []
    let receivedOptions: unknown
    const executor = new CodexExecutor((_command, args, options) => {
      receivedArgs = args
      receivedOptions = options
      return process
    })

    const run = executor.start({ cwd: 'C:/proposal', prompt: 'repair audit', onOutput: () => undefined })

    expect(receivedOptions).toMatchObject({ stdio: ['ignore', 'pipe', 'pipe'] })
    expect(receivedArgs).toEqual(['exec', '--json', '--sandbox', 'workspace-write', 'repair audit'])
    process.emit('close', 0)
    await expect(run).resolves.toMatchObject({ status: 'completed' })
  })

  it('adds the proposal worktree as a process-scoped Git safe directory without changing global Git configuration', () => {
    expect(withScopedSafeDirectory({ GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.name', GIT_CONFIG_VALUE_0: 'Nexus' }, 'C:/proposal')).toMatchObject({
      GIT_CONFIG_COUNT: '2',
      GIT_CONFIG_KEY_0: 'user.name',
      GIT_CONFIG_VALUE_0: 'Nexus',
      GIT_CONFIG_KEY_1: 'safe.directory',
      GIT_CONFIG_VALUE_1: 'C:/proposal'
    })
  })

  it('runs one bounded Codex process and streams its output events', async () => {
    const process = new FakeProcess()
    const executor = new CodexExecutor(() => process)
    const messages: string[] = []
    const run = executor.start({ cwd: 'C:/proposal', prompt: 'repair audit', onOutput: (message) => messages.push(message) })

    await expect(executor.start({ cwd: 'C:/proposal', prompt: 'again', onOutput: () => undefined })).rejects.toThrow('already running')
    process.stdout.emit('data', Buffer.from('{"type":"item.completed","item":{"text":"updated audit"}}\n'))
    process.emit('close', 0)

    await expect(run).resolves.toEqual({ status: 'completed', log: ['updated audit'] })
    expect(messages).toEqual(['updated audit'])
  })

  it('cancels the active process and reports a cancelled run', async () => {
    const process = new FakeProcess()
    const executor = new CodexExecutor(() => process)
    const run = executor.start({ cwd: 'C:/proposal', prompt: 'repair audit', onOutput: () => undefined })

    expect(executor.cancel()).toBe(true)
    await expect(run).resolves.toEqual({ status: 'cancelled', log: [] })
    expect(process.killed).toBe(true)
  })
})
