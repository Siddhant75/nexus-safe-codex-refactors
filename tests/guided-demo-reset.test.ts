import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { resetGuidedDemoState } from '../src/main/guided-demo-reset'
import type { RefactorTask } from '../src/shared/types'

function task(id: string, root: string, worktreePath: string): RefactorTask {
  return { id, root, createdAt: '2026-07-21T00:00:00.000Z', worktree: { path: worktreePath, branchLabel: id, baseRef: 'abc', isDetached: false }, baselineAnalysis: { root, generatedAt: '2026-07-21T00:00:00.000Z', nodes: [], edges: [], issues: [] } }
}

describe('guided demo reset', () => {
  it('removes only Nexus-owned guided worktrees and retains external task state', async () => {
    const demoRoot = 'C:/NexusData/nexus-guided-demo-v3'
    const container = 'C:/NexusData/nexus-guided-demo-v3-nexus-worktrees'
    const guided = task('guided', demoRoot, `${container}/nexus-refactor-guided`)
    const external = task('external', 'C:/projects/other-repo', 'C:/projects/other-repo-nexus-worktrees/nexus-refactor-external')
    const removedWorktrees: string[] = []
    const removedDirectories: string[] = []

    const remaining = await resetGuidedDemoState({
      demoRoot,
      worktreeContainer: container,
      tasks: [guided, external],
      removeWorktree: async (target) => { removedWorktrees.push(target) },
      removeDirectory: async (target) => { removedDirectories.push(target) }
    })

    expect(removedWorktrees).toEqual([guided.worktree.path])
    expect(removedDirectories).toEqual([path.resolve(container), path.resolve(demoRoot)])
    expect(remaining).toEqual([external])
  })

  it('rejects a worktree container that is not the exact sibling owned by the guided demo', async () => {
    await expect(resetGuidedDemoState({
      demoRoot: 'C:/NexusData/nexus-guided-demo-v3',
      worktreeContainer: 'C:/projects',
      tasks: [],
      removeWorktree: async () => undefined,
      removeDirectory: async () => undefined
    })).rejects.toThrow('does not match the app-owned guided-demo worktree container')
  })
})
