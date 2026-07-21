import { execFile } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import type { CommandResult, ValidationCandidate, ValidationResult } from '../shared/types'

const execFileAsync = promisify(execFile)
const ALLOWED_PACKAGE_MANAGERS = new Set(['npm', 'pnpm', 'yarn'])
const SAFE_SCRIPT_NAME = /^[a-zA-Z0-9:_-]+$/

interface ValidationOptions {
  runCandidate?: (root: string, candidate: ValidationCandidate) => Promise<CommandResult>
}

function outputOf(error: unknown): string {
  if (typeof error !== 'object' || error === null) return String(error)
  const result = error as { stdout?: string; stderr?: string; message?: string }
  return [result.stdout, result.stderr, result.message].filter(Boolean).join('\n').slice(0, 8_000)
}

async function runCommand(root: string, name: string, command: string, args: string[]): Promise<CommandResult> {
  const startedAt = Date.now()
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: root,
      windowsHide: true,
      maxBuffer: 1_000_000,
      env: process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env
    })
    return { name, status: 'passed', output: `${stdout}\n${stderr}`.trim().slice(0, 8_000), durationMs: Date.now() - startedAt }
  } catch (error) {
    return { name, status: 'failed', output: outputOf(error), durationMs: Date.now() - startedAt }
  }
}

async function runSelectedCandidate(root: string, candidate: ValidationCandidate): Promise<CommandResult> {
  if (candidate.kind === 'package-script') {
    const manager = candidate.packageManager
    const script = candidate.scriptName
    if (!manager || !ALLOWED_PACKAGE_MANAGERS.has(manager) || !script || !SAFE_SCRIPT_NAME.test(script)) {
      return { name: candidate.command, status: 'failed', output: 'This validation candidate is not a safe package-script command.', durationMs: 0 }
    }
    if (process.platform === 'win32') return runCommand(root, candidate.command, process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `${manager}.cmd run ${script}`])
    return runCommand(root, candidate.command, manager, ['run', script])
  }
  const localTsc = process.platform === 'win32' ? path.join(root, 'node_modules', '.bin', 'tsc.cmd') : path.join(root, 'node_modules', '.bin', 'tsc')
  if (process.platform === 'win32') return runCommand(root, candidate.command, process.env.ComSpec ?? 'cmd.exe', ['/d', '/s', '/c', `"${localTsc}" --noEmit`])
  return runCommand(root, candidate.command, localTsc, ['--noEmit'])
}

export async function runRepositoryValidation(root: string, candidates: ValidationCandidate[], options: ValidationOptions = {}): Promise<ValidationResult> {
  if (candidates.length === 0) return { status: 'not-run', commands: [] }
  const commands: CommandResult[] = []
  for (const candidate of candidates) {
    if (!candidate.available) {
      commands.push({ name: candidate.command, status: 'skipped', output: 'Skipped because this repository does not have the required local dependencies.', durationMs: 0 })
      continue
    }
    commands.push(await (options.runCandidate ?? runSelectedCandidate)(root, candidate))
  }
  const executed = commands.filter((command) => command.status !== 'skipped')
  return { status: executed.length === 0 ? 'not-run' : executed.some((command) => command.status === 'failed') ? 'failed' : 'passed', commands }
}
