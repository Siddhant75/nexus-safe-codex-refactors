import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeDirectory } from '../src/main/analyzer'
import { createIssueDrivenContract } from '../src/main/runbook'
import type { ValidationCandidate } from '../src/shared/types'

const roots: string[] = []
function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-contract-'))
  roots.push(root)
  for (const [relativePath, content] of Object.entries(files)) {
    const target = path.join(root, relativePath)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, content)
  }
  return root
}
afterEach(() => { while (roots.length) fs.rmSync(roots.pop()!, { recursive: true, force: true }) })

const typecheck: ValidationCandidate = { id: 'typescript:tsc-no-emit', label: 'TypeScript: tsc --noEmit', command: 'tsc --noEmit', kind: 'typescript', available: true, requiresDependencies: true }

describe('issue-driven contract', () => {
  it('turns a selected cycle into a bounded generic Codex contract', () => {
    const analysis = analyzeDirectory(fixture({
      'src/a.ts': "import { b } from './b'; export const a = b",
      'src/b.ts': "import { a } from './a'; export const b = a"
    }))
    const cycle = analysis.issues.find((issue) => issue.kind === 'cycle')!

    const contract = createIssueDrivenContract(analysis, cycle.id, 'Extract the shared value into a leaf module.', 'src/shared/value.ts', [typecheck])

    expect(contract).toMatchObject({
      kind: 'issue-driven-refactor',
      selectedIssueId: cycle.id,
      selectedFiles: ['src/a.ts', 'src/b.ts'],
      allowedExistingFiles: ['src/a.ts', 'src/b.ts'],
      allowedNewFiles: ['src/shared/value.ts'],
      validationCandidates: [typecheck]
    })
    expect(contract.prompt).toContain('Extract the shared value into a leaf module.')
    expect(contract.prompt).toContain('Selected architecture issue: Circular dependency')
  })

  it('rejects an unsafe or unsupported optional new-file path', () => {
    const analysis = analyzeDirectory(fixture({ 'src/a.ts': "import './missing'; export const a = true" }))

    expect(() => createIssueDrivenContract(analysis, 'missing', 'Do something.', '../escape.ts', [])).toThrow('selected signal is no longer available')
    expect(() => createIssueDrivenContract(analysis, analysis.issues[0]!.id, 'Do something.', '../escape.ts', [])).toThrow('new file path')
  })
})
