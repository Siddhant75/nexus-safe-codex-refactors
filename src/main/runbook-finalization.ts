import type { CodexRunStatus, RunbookEvent } from '../shared/types'

export type CodexProcessExitStatus = Extract<CodexRunStatus, 'completed' | 'failed' | 'cancelled'>
export type TerminalRunbookStatus = Extract<CodexRunStatus, 'completed' | 'blocked' | 'failed' | 'cancelled'>

export function shouldRefreshProposalAfterExit(_status: CodexProcessExitStatus): true {
  return true
}

export function terminalCodexEvent(status: TerminalRunbookStatus): Pick<RunbookEvent, 'stage' | 'message'> {
  switch (status) {
    case 'completed': return { stage: 'codex-completed', message: 'Codex completed the scoped refactor.' }
    case 'blocked': return { stage: 'codex-blocked', message: 'Codex did not produce a resolvable proposal. Review the logs and worktree preflight evidence.' }
    case 'cancelled': return { stage: 'codex-cancelled', message: 'Codex was cancelled after producing a proposal. Review the validation evidence and run log.' }
    case 'failed': return { stage: 'codex-failed', message: 'Codex failed after producing a proposal. Review the validation evidence and run log.' }
  }
}
