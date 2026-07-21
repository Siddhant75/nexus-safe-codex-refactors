import { describe, expect, it } from 'vitest'
import { createGuidedAuditContract, withGuidedSandboxValidationReminder } from '../src/main/runbook'
import type { AnalysisResult } from '../src/shared/types'

const analysis: AnalysisResult = {
  root: 'C:/demo', generatedAt: '2026-07-20T00:00:00.000Z', nodes: [], edges: [], issues: [
    { id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: 'audit', nodeIds: ['src/shared/audit.ts', 'src/storage/audit-store.ts'] }
  ]
}

describe('guided audit runbook contract', () => {
  it('limits Codex to the two cycle files and one declared new formatter module', () => {
    const contract = createGuidedAuditContract(analysis)

    expect(contract.selectedIssueId).toBe('cycle-0')
    expect(contract.allowedExistingFiles).toEqual(['src/shared/audit.ts', 'src/storage/audit-store.ts'])
    expect(contract.allowedNewFiles).toEqual(['src/shared/audit-entry.ts'])
    expect(contract.prompt).toContain('audit-entry.ts')
    expect(contract.prompt).toContain('Do not edit the primary checkout')
    expect(contract.prompt).toContain('Nexus runs the authoritative typecheck and registration smoke test after Codex exits.')
    expect(contract.prompt).toContain('Do not create test output, temporary directories, or files outside the isolated worktree.')
    expect(contract.prompt).not.toContain('Run the typecheck and registration smoke test before reporting completion.')
  })

  it('rejects a repository without the guided audit cycle', () => {
    expect(() => createGuidedAuditContract({ ...analysis, issues: [] })).toThrow('guided audit cycle')
  })

  it('adds the sandbox-safe validation reminder when retrying a persisted guided contract', () => {
    const prompt = withGuidedSandboxValidationReminder('Run the typecheck and registration smoke test before reporting completion.')
    expect(prompt).toContain('Nexus performs the authoritative validation after Codex exits.')
    expect(prompt).toContain('Do not write outside the isolated worktree.')
  })
})
