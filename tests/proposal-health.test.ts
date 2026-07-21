import { describe, expect, it } from 'vitest'
import { evaluateProposalHealth } from '../src/main/proposal-health'
import type { AnalysisResult, RefactorContract, ValidationResult } from '../src/shared/types'

function analysis(issues: AnalysisResult['issues']): AnalysisResult {
  return {
    root: 'C:/demo', generatedAt: '2026-07-20T00:00:00.000Z', nodes: [
      { id: 'src/shared/audit.ts', label: 'audit.ts', relativePath: 'src/shared/audit.ts', directory: 'src/shared', extension: '.ts', imports: 1, dependents: 1, exports: [], symbols: [], unresolvedImports: [], cluster: 'src' },
      { id: 'src/storage/audit-store.ts', label: 'audit-store.ts', relativePath: 'src/storage/audit-store.ts', directory: 'src/storage', extension: '.ts', imports: 1, dependents: 1, exports: [], symbols: [], unresolvedImports: [], cluster: 'src' }
    ], edges: [], issues
  }
}

const contract: RefactorContract = {
  kind: 'guided-audit-extraction', title: 'Extract audit entry module', selectedIssueId: 'cycle-0', selectedFiles: ['src/shared/audit.ts', 'src/storage/audit-store.ts'], allowedExistingFiles: ['src/shared/audit.ts', 'src/storage/audit-store.ts'], allowedNewFiles: ['src/shared/audit-entry.ts'], expectedResolvedIssueKind: 'cycle', prompt: 'refactor audit', fallbackPrompt: 'refactor audit'
}
const passing: ValidationResult = { status: 'passed', commands: [{ name: 'Typecheck', status: 'passed', output: '', durationMs: 1 }, { name: 'Registration smoke test', status: 'passed', output: '', durationMs: 1 }] }

describe('proposal health', () => {
  it('marks the guided refactor ready when checks pass, the cycle disappears, and only allowed files change', () => {
    const result = evaluateProposalHealth({ contract, baseline: analysis([{ id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: 'audit', nodeIds: contract.selectedFiles }]), proposal: analysis([]), validation: passing, changedFiles: [...contract.allowedExistingFiles, 'src/shared/audit-entry.ts'], codexStatus: 'completed' })

    expect(result.state).toBe('ready')
    expect(result.selectedIssueResolved).toBe(true)
    expect(result.outOfScopeFiles).toEqual([])
  })

  it('requires attention when Codex changes a file outside the contract or introduces a broken import', () => {
    const result = evaluateProposalHealth({ contract, baseline: analysis([{ id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: 'audit', nodeIds: contract.selectedFiles }]), proposal: analysis([{ id: 'unresolved-api', kind: 'unresolved-import', title: 'Unresolved relative import', detail: './missing', nodeIds: ['src/shared/audit.ts'] }]), validation: passing, changedFiles: ['src/shared/audit.ts', 'src/api/register.ts'], codexStatus: 'completed' })

    expect(result.state).toBe('needs-attention')
    expect(result.outOfScopeFiles).toEqual(['src/api/register.ts'])
    expect(result.introducedHighSeveritySignals).toEqual(['unresolved-import'])
  })

  it('marks a failed validation as failed rather than ready for review', () => {
    const failed: ValidationResult = { status: 'failed', commands: [{ name: 'Typecheck', status: 'failed', output: 'error', durationMs: 1 }] }
    const result = evaluateProposalHealth({ contract, baseline: analysis([]), proposal: analysis([]), validation: failed, changedFiles: contract.allowedExistingFiles, codexStatus: 'completed' })

    expect(result.state).toBe('failed')
  })

  it('marks a blocked Codex run as failed even when validation passes', () => {
    const result = evaluateProposalHealth({ contract, baseline: analysis([]), proposal: analysis([]), validation: passing, changedFiles: contract.allowedExistingFiles, codexStatus: 'blocked' })

    expect(result.state).toBe('failed')
    expect(result.reasons).toContain('Codex run blocked.')
  })

})
