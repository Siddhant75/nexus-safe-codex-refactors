import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import type { CommandResult, ValidationResult } from '../shared/types'

const execFileAsync = promisify(execFile)
const localRequire = createRequire(import.meta.url)

interface ValidationOptions {
  temporaryRoot?: string
}

function outputOf(error: unknown): string {
  if (typeof error !== 'object' || error === null) return String(error)
  const result = error as { stdout?: string; stderr?: string; message?: string }
  return [result.stdout, result.stderr, result.message].filter(Boolean).join('\n').slice(0, 8_000)
}

async function runCommand(name: string, args: string[], cwd: string): Promise<CommandResult> {
  const startedAt = Date.now()
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, args, {
      cwd,
      windowsHide: true,
      maxBuffer: 1_000_000,
      env: process.versions.electron ? { ...process.env, ELECTRON_RUN_AS_NODE: '1' } : process.env
    })
    return { name, status: 'passed', output: `${stdout}\n${stderr}`.trim().slice(0, 8_000), durationMs: Date.now() - startedAt }
  } catch (error) {
    return { name, status: 'failed', output: outputOf(error), durationMs: Date.now() - startedAt }
  }
}

export async function runGuidedValidation(root: string, options: ValidationOptions = {}): Promise<ValidationResult> {
  const temporaryRoot = options.temporaryRoot ?? os.tmpdir()
  const outputDirectory = fs.mkdtempSync(path.join(temporaryRoot, 'nexus-guided-compile-'))
  try {
    const compiler = localRequire.resolve('typescript/bin/tsc')
    const typecheck = await runCommand('Typecheck', [compiler, '--pretty', 'false', '--project', path.join(root, 'tsconfig.json'), '--outDir', outputDirectory], root)
    if (typecheck.status === 'failed') return { status: 'failed', commands: [typecheck, { name: 'Registration smoke test', status: 'skipped', output: 'Skipped because typecheck failed.', durationMs: 0 }] }
    const smoke = await runCommand('Registration smoke test', [path.join(root, 'tests', 'register-smoke.cjs'), outputDirectory], root)
    return { status: smoke.status === 'passed' ? 'passed' : 'failed', commands: [typecheck, smoke] }
  } finally {
    fs.rmSync(outputDirectory, { recursive: true, force: true })
  }
}
