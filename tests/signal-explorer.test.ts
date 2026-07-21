import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeDirectory } from '../src/main/analyzer'
import { buildRepositoryIntake, buildSignalDetails, compareSignalDetails } from '../src/main/signal-explorer'

const roots: string[] = []
function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-signals-'))
  roots.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  return root
}
afterEach(() => { while (roots.length) fs.rmSync(roots.pop()!, { recursive: true, force: true }) })

describe('Signal Explorer data', () => {
  it('maps cycles and broken imports to exact files and dependency edges', () => {
    const root = fixture({
      'src/domain/a.ts': "import { b } from '../service/b'; export const a = () => b()",
      'src/service/b.ts': "import { a } from '../domain/a'; import './missing'; export const b = () => a()"
    })
    const analysis = analyzeDirectory(root)
    const details = buildSignalDetails(analysis)
    const cycle = details.find((detail) => detail.kind === 'cycle')!
    const broken = details.find((detail) => detail.kind === 'unresolved-import')!

    expect(cycle.severity).toBe('high')
    expect(cycle.filePaths).toEqual(['src/domain/a.ts', 'src/service/b.ts'])
    expect(cycle.edgeIds).toHaveLength(2)
    expect(broken.filePaths).toEqual(['src/service/b.ts'])
    expect(broken.explanation).toContain('./missing')
  })

  it('labels removed baseline issues as resolved and proposal-only issues as introduced', () => {
    const baseline = analyzeDirectory(fixture({
      'src/a.ts': "import { b } from './b'; export const a = b",
      'src/b.ts': "import { a } from './a'; export const b = a"
    }))
    const proposal = analyzeDirectory(fixture({
      'src/a.ts': "export const a = 1",
      'src/b.ts': "import './missing'; export const b = 2"
    }))
    const states = compareSignalDetails(buildSignalDetails(baseline), buildSignalDetails(proposal))

    expect(states.some((state) => state.kind === 'cycle' && state.status === 'resolved')).toBe(true)
    expect(states.some((state) => state.kind === 'unresolved-import' && state.status === 'introduced')).toBe(true)
  })

  it('maps hub and cross-folder coupling details to their exact files', () => {
    const root = fixture({
      'shared/core.ts': 'export const core = true',
      'feature-a/use-core.ts': "import { core } from '../shared/core'; export const a = core",
      'feature-b/use-core.ts': "import { core } from '../shared/core'; export const b = core",
      'feature-c/use-core.ts': "import { core } from '../shared/core'; export const c = core",
      'feature-d/use-core.ts': "import { core } from '../shared/core'; export const d = core"
    })
    const details = buildSignalDetails(analyzeDirectory(root))
    const hub = details.find((detail) => detail.kind === 'hub')!
    const coupling = details.find((detail) => detail.kind === 'cross-folder' && detail.filePaths.includes('shared/core.ts'))!

    expect(hub.filePaths).toEqual(['shared/core.ts'])
    expect(hub.explanation).toContain('4 dependents')
    expect(coupling.filePaths).toContain('shared/core.ts')
    expect(coupling.edgeIds).toHaveLength(1)
  })

  it('reports supported files and skipped file types for mixed repositories', () => {
    const root = fixture({
      'src/app.ts': 'export const app = true',
      'scripts/tool.js': 'module.exports = {}',
      'backend/main.py': 'print(1)',
      'README.md': '# Demo',
      'node_modules/ignored.ts': 'export const ignored = true'
    })
    const intake = buildRepositoryIntake(root, false)

    expect(intake.supportedFileCount).toBe(2)
    expect(intake.skippedFileCount).toBe(2)
    expect(intake.skippedExtensions).toEqual({ '.md': 1, '.py': 1 })
    expect(intake.gitWorktreeAvailable).toBe(false)
  })
})
