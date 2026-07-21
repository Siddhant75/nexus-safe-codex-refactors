import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { loadTaskStore, saveTaskStore } from '../src/main/task-store'
import type { RefactorTask } from '../src/shared/types'

const files: string[] = []
afterEach(() => { while (files.length) fs.rmSync(files.pop()!, { force: true }) })

describe('task store', () => {
  it('restores guided runbook timeline and validation evidence after restart', () => {
    const file = path.join(os.tmpdir(), `nexus-task-store-${Date.now()}.json`)
    files.push(file)
    const tasks: RefactorTask[] = [{
      id: 'nexus-refactor-demo', root: 'C:/demo', createdAt: '2026-07-20T00:00:00.000Z', worktree: { path: 'C:/proposal', branchLabel: 'nexus-refactor-demo', baseRef: 'abc123', isDetached: false }, baselineAnalysis: { root: 'C:/demo', generatedAt: '2026-07-20T00:00:00.000Z', nodes: [], edges: [], issues: [] }, contract: { kind: 'guided-audit-extraction', title: 'Extract audit entry module', selectedFiles: [], allowedExistingFiles: [], allowedNewFiles: [], prompt: 'prompt', fallbackPrompt: 'prompt' }, runbook: { status: 'completed', events: [{ at: '2026-07-20T00:00:01.000Z', stage: 'codex-completed', message: 'Codex completed.' }], log: ['updated audit'], baselineValidation: { status: 'passed', commands: [] }, proposalValidation: { status: 'passed', commands: [] }, health: { state: 'ready', selectedIssueResolved: true, outOfScopeFiles: [], introducedHighSeveritySignals: [], validationCurrent: true, reasons: [] } }
    }]

    saveTaskStore(file, tasks)

    expect(loadTaskStore(file)).toEqual(tasks)
  })
})
