import type { AnalysisResult, CodexRunStatus, ProposalHealth, RefactorContract, ValidationResult } from '../shared/types'

interface HealthInput {
  contract: RefactorContract
  baseline: AnalysisResult
  proposal: AnalysisResult
  validation: ValidationResult
  changedFiles: string[]
  codexStatus: CodexRunStatus
  validationCurrent?: boolean
  lastValidatedAt?: string
}

function issueKey(issue: AnalysisResult['issues'][number]): string {
  return `${issue.kind}:${[...issue.nodeIds].sort().join('|')}`
}

export function evaluateProposalHealth(input: HealthInput): ProposalHealth {
  const allowed = new Set([...input.contract.allowedExistingFiles, ...input.contract.allowedNewFiles])
  const outOfScopeFiles = input.changedFiles.filter((file) => !allowed.has(file)).sort()
  const selectedBaselineIssue = input.contract.selectedIssueId ? input.baseline.issues.find((issue) => issue.id === input.contract.selectedIssueId) : undefined
  const selectedIssueResolved = selectedBaselineIssue
    ? !input.proposal.issues.some((issue) => issue.kind === selectedBaselineIssue.kind && issueKey(issue) === issueKey(selectedBaselineIssue))
    : false
  const baselineIssueKeys = new Set(input.baseline.issues.map(issueKey))
  const introducedHighSeveritySignals = [...new Set(input.proposal.issues
    .filter((issue) => (issue.kind === 'cycle' || issue.kind === 'unresolved-import') && !baselineIssueKeys.has(issueKey(issue)))
    .map((issue) => issue.kind as Extract<typeof issue.kind, 'cycle' | 'unresolved-import'>))]
  const reasons: string[] = []
  const validationCurrent = input.validationCurrent ?? input.validation.status === 'passed'
  if (input.validation.status === 'failed') reasons.push('Validation checks failed.')
  if (input.validation.status === 'not-run') reasons.push('Validation checks were not run.')
  if (input.validation.status === 'passed' && !validationCurrent) reasons.push('Proposal changed after recorded validation. Run validation again.')
  if (!selectedIssueResolved && selectedBaselineIssue) reasons.push('The selected architecture issue remains.')
  if (outOfScopeFiles.length) reasons.push(`Changed outside contract: ${outOfScopeFiles.join(', ')}`)
  if (introducedHighSeveritySignals.length) reasons.push(`Introduced high-severity signals: ${introducedHighSeveritySignals.join(', ')}`)
  if (input.codexStatus === 'blocked') reasons.push('Codex run blocked.')
  if (input.codexStatus === 'failed' || input.codexStatus === 'cancelled') reasons.push(`Codex run ${input.codexStatus}.`)
  const state = input.codexStatus === 'not-run' || input.codexStatus === 'ready' || input.codexStatus === 'running'
    ? 'not-run'
    : input.codexStatus === 'blocked' || input.codexStatus === 'failed' || input.codexStatus === 'cancelled' || input.validation.status === 'failed'
      ? 'failed'
      : reasons.length === 0 ? 'ready' : 'needs-attention'
  return { state, selectedIssueResolved, outOfScopeFiles, introducedHighSeveritySignals, validationCurrent, lastValidatedAt: input.lastValidatedAt ?? input.validation.recordedAt, reasons }
}
