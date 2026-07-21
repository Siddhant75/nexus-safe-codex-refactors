import { describe, expect, it } from 'vitest'
import { shouldRefreshProposalAfterExit, terminalCodexEvent } from '../src/main/runbook-finalization'

describe('runbook finalization', () => {
  it('refreshes proposal evidence after a failed Codex process because it may have written a partial proposal', () => {
    expect(shouldRefreshProposalAfterExit('failed')).toBe(true)
    expect(shouldRefreshProposalAfterExit('cancelled')).toBe(true)
  })

  it('reports a failed Codex process without claiming that it completed the refactor', () => {
    expect(terminalCodexEvent('failed')).toEqual({
      stage: 'codex-failed',
      message: 'Codex failed after producing a proposal. Review the validation evidence and run log.'
    })
  })
})
