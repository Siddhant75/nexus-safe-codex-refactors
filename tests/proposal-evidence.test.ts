import { describe, expect, it } from 'vitest'
import { refreshProposalEvidence } from '../src/main/proposal-evidence'
import type { AnalysisResult, RefactorContract, ReviewResult, Runbook, ValidationResult } from '../src/shared/types'

const contract: RefactorContract = {
  kind: 'guided-audit-extraction',
  title: 'Extract audit entry module',
  selectedIssueId: 'cycle-0',
  selectedFiles: ['src/shared/audit.ts', 'src/storage/audit-store.ts'],
  allowedExistingFiles: ['src/shared/audit.ts', 'src/storage/audit-store.ts'],
  allowedNewFiles: ['src/shared/audit-entry.ts'],
  expectedResolvedIssueKind: 'cycle',
  prompt: 'refactor audit',
  fallbackPrompt: 'refactor audit'
}

function analysis(issues: AnalysisResult['issues']): AnalysisResult {
  return { root: 'C:/demo', generatedAt: '2026-07-21T00:00:00.000Z', nodes: [], edges: [], issues }
}

const passing: ValidationResult = { status: 'passed', commands: [], recordedAt: '2026-07-21T00:00:00.000Z' }
const review: ReviewResult = {
  worktreePath: 'C:/proposal',
  changedFiles: ['src/shared/audit.ts', 'src/storage/audit-store.ts', 'src/shared/audit-entry.ts'],
  diff: 'diff',
  fingerprint: 'current-fingerprint',
  status: ' M src/shared/audit.ts',
  testHint: 'test'
}

function runbook(overrides: Partial<Runbook> = {}): Runbook {
  return { status: 'completed', events: [], log: [], proposalValidation: passing, ...overrides }
}

describe('proposal evidence refresh', () => {
  it('adopts legacy passing validation once and makes the current resolved proposal ready', () => {
    const result = refreshProposalEvidence({
      contract,
      runbook: runbook(),
      baseline: analysis([{ id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: 'audit', nodeIds: contract.selectedFiles }]),
      proposal: analysis([]),
      review
    })

    expect(result?.proposalFingerprint).toBe('current-fingerprint')
    expect(result?.health.state).toBe('ready')
    expect(result?.health.validationCurrent).toBe(true)
    expect(result?.health.outOfScopeFiles).toEqual([])
  })

  it('preserves recorded validation but requires attention when the proposal changed after it ran', () => {
    const result = refreshProposalEvidence({
      contract,
      runbook: runbook({ proposalFingerprint: 'older-fingerprint' }),
      baseline: analysis([{ id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: 'audit', nodeIds: contract.selectedFiles }]),
      proposal: analysis([]),
      review
    })

    expect(result?.proposalFingerprint).toBe('older-fingerprint')
    expect(result?.health.state).toBe('needs-attention')
    expect(result?.health.validationCurrent).toBe(false)
    expect(result?.health.reasons).toContain('Proposal changed after recorded validation. Run validation again.')
  })
})
