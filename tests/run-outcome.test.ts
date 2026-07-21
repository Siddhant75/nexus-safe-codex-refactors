import { describe, expect, it } from 'vitest'
import { resolveRunOutcome } from '../src/main/run-outcome'

describe('run outcome', () => {
  it('marks a final Blocked report as blocked even when the CLI exits successfully', () => {
    expect(resolveRunOutcome({ processStatus: 'completed', log: ['Blocked: Windows sandbox cannot access the worktree.'], changedFiles: ['src/a.ts'], selectedIssueResolved: false })).toBe('blocked')
  })

  it('marks an unchanged unresolved proposal as blocked instead of completed', () => {
    expect(resolveRunOutcome({ processStatus: 'completed', log: ['turn.completed'], changedFiles: [], selectedIssueResolved: false })).toBe('blocked')
  })

  it('retains completed only for a changed proposal that resolves its selected issue', () => {
    expect(resolveRunOutcome({ processStatus: 'completed', log: ['turn.completed'], changedFiles: ['src/a.ts'], selectedIssueResolved: true })).toBe('completed')
  })
})
