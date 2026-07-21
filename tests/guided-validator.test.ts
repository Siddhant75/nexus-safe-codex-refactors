import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runGuidedValidation } from '../src/main/guided-validator'

const roots: string[] = []
function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-validator-'))
  roots.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  return root
}
afterEach(() => { while (roots.length) fs.rmSync(roots.pop()!, { recursive: true, force: true }) })

const config = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'CommonJS', moduleResolution: 'Node', rootDir: 'src', strict: true }, include: ['src/**/*.ts'] })

describe('guided validation', () => {
  it('typechecks and runs the smoke test, then removes its temporary compilation output', async () => {
    const root = fixture({
      'tsconfig.json': config,
      'src/api/register.ts': 'export function handleRegister(email: string) { return { email } }',
      'tests/register-smoke.cjs': "const { handleRegister } = require(process.argv[2] + '/api/register.js'); if (handleRegister('a@nexus.dev').email !== 'a@nexus.dev') process.exit(1)"
    })
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-validator-output-'))
    roots.push(tempRoot)

    const result = await runGuidedValidation(root, { temporaryRoot: tempRoot })

    expect(result.status).toBe('passed')
    expect(result.commands.map((command) => command.status)).toEqual(['passed', 'passed'])
    expect(fs.readdirSync(tempRoot)).toEqual([])
  }, 30_000)

  it('reports a typecheck failure and skips the smoke test', async () => {
    const root = fixture({
      'tsconfig.json': config,
      'src/api/register.ts': 'export const value: string = 42',
      'tests/register-smoke.cjs': 'process.exit(0)'
    })

    const result = await runGuidedValidation(root)

    expect(result.status).toBe('failed')
    expect(result.commands.map((command) => command.status)).toEqual(['failed', 'skipped'])
  }, 30_000)
})
