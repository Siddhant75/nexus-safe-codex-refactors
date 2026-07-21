import path from 'node:path'
import type { RefactorTask } from '../shared/types'

interface ResetGuidedDemoStateInput {
  demoRoot: string
  worktreeContainer: string
  tasks: RefactorTask[]
  ownedWorktreePaths?: string[]
  removeWorktree(worktreePath: string): Promise<void>
  removeDirectory(directory: string): Promise<void>
}

function normalized(value: string): string {
  return path.resolve(value).replace(/\\/g, '/').toLowerCase()
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate)
  return Boolean(relative) && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)
}

function expectedWorktreeContainer(demoRoot: string): string {
  const root = path.resolve(demoRoot)
  return path.join(path.dirname(root), `${path.basename(root)}-nexus-worktrees`)
}

export async function resetGuidedDemoState(input: ResetGuidedDemoStateInput): Promise<RefactorTask[]> {
  const demoRoot = path.resolve(input.demoRoot)
  const worktreeContainer = path.resolve(input.worktreeContainer)
  if (normalized(worktreeContainer) !== normalized(expectedWorktreeContainer(demoRoot))) {
    throw new Error('The worktree container does not match the app-owned guided-demo worktree container.')
  }
  const ownedWorktrees = [...new Set([...input.tasks.map((task) => task.worktree.path), ...(input.ownedWorktreePaths ?? [])].filter((worktreePath) => isInside(worktreeContainer, worktreePath)))]
  for (const worktreePath of ownedWorktrees) await input.removeWorktree(worktreePath)
  await input.removeDirectory(worktreeContainer)
  await input.removeDirectory(demoRoot)
  return input.tasks.filter((task) => normalized(task.root) !== normalized(demoRoot) && !isInside(worktreeContainer, task.worktree.path))
}
