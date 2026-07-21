import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildRepositoryReadiness } from '../src/main/readiness'

const roots: string[] = []
function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-readiness-'))
  roots.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  return root
}
afterEach(() => { while (roots.length) fs.rmSync(roots.pop()!, { recursive: true, force: true }) })

describe('repository readiness', () => {
  it('maps a raw npm TypeScript clone without dependencies and marks validation as unavailable', () => {
    const root = fixture({
      'src/index.ts': 'export const app = true',
      'package.json': JSON.stringify({ scripts: { test: 'vitest run', typecheck: 'tsc --noEmit' } }),
      'tsconfig.json': '{}'
    })

    const readiness = buildRepositoryReadiness(root, true)

    expect(readiness).toMatchObject({
      supportedSourceFileCount: 1,
      gitWorktreeAvailable: true,
      nodeModulesInstalled: false,
      packageManager: 'npm',
      directCodexAvailable: true
    })
    expect(readiness.validationCandidates.map((candidate) => [candidate.id, candidate.available])).toEqual([
      ['script:test', false],
      ['script:typecheck', false],
      ['typescript:tsc-no-emit', false]
    ])
    expect(readiness.notices).toContain('Source mapping works without target-repository dependencies; selected validation checks will be skipped until dependencies are installed.')
  })

  it('enables locally available package-script and TypeScript validation candidates', () => {
    const root = fixture({
      'src/index.ts': 'export const app = true',
      'package.json': JSON.stringify({ packageManager: 'pnpm@10.0.0', scripts: { test: 'vitest run', lint: 'eslint .' } }),
      'tsconfig.json': '{}',
      'node_modules/.bin/tsc.cmd': ''
    })

    const readiness = buildRepositoryReadiness(root, true)

    expect(readiness.packageManager).toBe('pnpm')
    expect(readiness.validationCandidates.map((candidate) => [candidate.id, candidate.available])).toEqual([
      ['script:test', true],
      ['script:lint', true],
      ['typescript:tsc-no-emit', true]
    ])
  })

  it('does not enable direct execution when Git worktrees or supported source files are missing', () => {
    const root = fixture({ 'README.md': '# docs' })

    const readiness = buildRepositoryReadiness(root, false)

    expect(readiness.directCodexAvailable).toBe(false)
    expect(readiness.blockers).toEqual([
      'No supported TypeScript or JavaScript source files were found.',
      'Git worktree review requires a repository with an initial commit.'
    ])
  })
})
