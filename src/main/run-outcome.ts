import type { CodexRunStatus } from '../shared/types'

interface RunOutcomeInput {
  processStatus: Extract<CodexRunStatus, 'completed' | 'failed' | 'cancelled'>
  log: string[]
  changedFiles: string[]
  selectedIssueResolved: boolean
}

export function resolveRunOutcome(input: RunOutcomeInput): Extract<CodexRunStatus, 'completed' | 'blocked' | 'failed' | 'cancelled'> {
  if (input.processStatus !== 'completed') return input.processStatus
  if (input.log.some((line) => /^\s*blocked(?:\b|:)/i.test(line))) return 'blocked'
  if (input.changedFiles.length === 0 && !input.selectedIssueResolved) return 'blocked'
  return 'completed'
}
