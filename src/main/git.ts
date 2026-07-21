import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import type { ReviewResult, WorktreeInfo } from '../shared/types'

const execFileAsync = promisify(execFile)
const demoInitializations = new Map<string, Promise<void>>()

async function gitOutput(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd, windowsHide: true })
  return stdout
}

async function git(cwd: string, args: string[]): Promise<string> {
  return (await gitOutput(cwd, args)).trim()
}

export async function canCreateWorktree(root: string): Promise<boolean> {
  try { await git(root, ['rev-parse', '--verify', 'HEAD']); return true } catch { return false }
}

export async function preflightWorktree(worktreePath: string): Promise<void> {
  try {
    const stat = await fs.promises.stat(worktreePath)
    if (!stat.isDirectory()) throw new Error('not a directory')
  } catch {
    throw new Error(`The isolated worktree does not exist or is not a directory: ${worktreePath}`)
  }
  try {
    await fs.promises.access(worktreePath, fs.constants.R_OK | fs.constants.W_OK)
  } catch {
    throw new Error(`The isolated worktree is not readable and writable: ${worktreePath}`)
  }
  try {
    const insideWorktree = await git(worktreePath, ['rev-parse', '--is-inside-work-tree'])
    if (insideWorktree !== 'true') throw new Error('not a Git worktree')
  } catch {
    throw new Error(`The isolated worktree is not a valid Git worktree: ${worktreePath}`)
  }
}

export async function createIsolatedWorktree(root: string, taskId: string): Promise<WorktreeInfo> {
  let repoRoot: string
  try {
    repoRoot = await git(root, ['rev-parse', '--show-toplevel'])
  } catch {
    throw new Error('This folder is not a Git repository with an initial commit. Use the guided sample or run git init, git add ., and git commit first.')
  }
  const baseRef = await git(repoRoot, ['rev-parse', 'HEAD'])
  const safeTask = taskId.replace(/[^a-zA-Z0-9-]/g, '')
  const container = path.join(path.dirname(repoRoot), `${path.basename(repoRoot)}-nexus-worktrees`)
  fs.mkdirSync(container, { recursive: true })
  const target = path.join(container, safeTask)
  if (fs.existsSync(target)) throw new Error(`A worktree already exists for ${safeTask}.`)
  await git(repoRoot, ['worktree', 'add', '-b', safeTask, target, 'HEAD'])
  return { path: target, branchLabel: safeTask, baseRef, isDetached: false }
}

function isInside(parent: string, candidate: string): boolean {
  const relative = path.relative(path.resolve(parent), path.resolve(candidate))
  return Boolean(relative) && !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)
}

export async function removeNexusWorktree(root: string, worktreePath: string): Promise<void> {
  const repoRoot = await git(root, ['rev-parse', '--show-toplevel'])
  const container = path.join(path.dirname(repoRoot), `${path.basename(repoRoot)}-nexus-worktrees`)
  if (!isInside(container, worktreePath)) throw new Error('Nexus only removes Nexus-owned worktrees inside its dedicated container.')
  await git(repoRoot, ['worktree', 'remove', '--force', path.resolve(worktreePath)])
}

export async function discoverNexusWorktrees(root: string): Promise<WorktreeInfo[]> {
  const repoRoot = await git(root, ['rev-parse', '--show-toplevel'])
  const output = await git(repoRoot, ['worktree', 'list', '--porcelain'])
  const normalizePath = (value: string): string => value.replace(/\\/g, '/').toLowerCase()
  const container = normalizePath(path.join(path.dirname(repoRoot), `${path.basename(repoRoot)}-nexus-worktrees`))
  const entries = output.split(/\r?\n\r?\n/).map((block) => Object.fromEntries(block.split(/\r?\n/).filter(Boolean).map((line) => {
    const separator = line.indexOf(' ')
    return separator === -1 ? [line, ''] : [line.slice(0, separator), line.slice(separator + 1)]
  })))
  return entries
    .filter((entry) => typeof entry.worktree === 'string' && normalizePath(entry.worktree).startsWith(container))
    .map((entry) => ({
      path: path.normalize(entry.worktree as string),
      branchLabel: typeof entry.branch === 'string' ? entry.branch.replace(/^refs\/heads\//, '') : path.basename(entry.worktree as string),
      baseRef: entry.HEAD as string,
      isDetached: Object.prototype.hasOwnProperty.call(entry, 'detached')
    }))
}

async function initializeDemoRepositoryOnce(root: string): Promise<void> {
  try {
    await git(root, ['rev-parse', '--verify', 'HEAD'])
    return
  } catch {
    // The guided demo is app-owned, so it is safe to create its local Git history.
  }
  await git(root, ['init'])
  await git(root, ['add', '--all'])
  await git(root, ['-c', 'user.name=Nexus Guided Demo', '-c', 'user.email=nexus-demo@local', 'commit', '-m', 'Initialize guided legacy sample'])
}

export function initializeDemoRepository(root: string): Promise<void> {
  const key = path.resolve(root).toLowerCase()
  const active = demoInitializations.get(key)
  if (active) return active
  const initialization = initializeDemoRepositoryOnce(root).finally(() => { demoInitializations.delete(key) })
  demoInitializations.set(key, initialization)
  return initialization
}

function nulDelimitedPaths(output: string): string[] {
  return output.split('\0').filter(Boolean).map((value) => value.replace(/\\/g, '/'))
}

function worktreeFile(worktreePath: string, relativePath: string): string | undefined {
  const root = path.resolve(worktreePath)
  const target = path.resolve(root, relativePath)
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`
  return target.startsWith(prefix) ? target : undefined
}

function proposalFingerprint(worktreePath: string, changedFiles: string[]): string {
  const hash = createHash('sha256')
  for (const relativePath of [...changedFiles].sort()) {
    hash.update(`${relativePath}\0`)
    const target = worktreeFile(worktreePath, relativePath)
    if (!target || !fs.existsSync(target)) { hash.update('missing\0'); continue }
    const stat = fs.statSync(target)
    if (!stat.isFile()) { hash.update('not-file\0'); continue }
    hash.update('file\0')
    hash.update(fs.readFileSync(target))
  }
  return hash.digest('hex')
}

function untrackedPreview(worktreePath: string, relativePath: string): string {
  const target = worktreeFile(worktreePath, relativePath)
  if (!target || !fs.existsSync(target)) return ''
  const content = fs.readFileSync(target)
  const header = `diff --git a/${relativePath} b/${relativePath}\nnew file mode 100644\nindex 0000000..0000000\n--- /dev/null\n+++ b/${relativePath}`
  if (content.includes(0)) return `${header}\nBinary file added; preview omitted.`
  const limit = 100_000
  const truncated = content.length > limit
  const text = content.subarray(0, limit).toString('utf8')
  const hasTrailingNewline = /\r?\n$/.test(text)
  const lines = text.split(/\r?\n/)
  if (hasTrailingNewline) lines.pop()
  const body = lines.map((line) => `+${line}`).join('\n')
  const hunk = `@@ -0,0 +1,${lines.length} @@`
  const ending = hasTrailingNewline ? '' : '\n\\ No newline at end of file'
  const truncation = truncated ? '\n+// Nexus preview truncated after 100000 bytes.' : ''
  return `${header}\n${hunk}\n${body}${truncation}${ending}`
}

export async function reviewWorktree(worktreePath: string, baseRef: string): Promise<ReviewResult> {
  const status = await git(worktreePath, ['status', '--short'])
  const trackedChanges = nulDelimitedPaths(await gitOutput(worktreePath, ['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', baseRef]))
  const untrackedFiles = nulDelimitedPaths(await gitOutput(worktreePath, ['ls-files', '--others', '--exclude-standard', '-z']))
  const changedFiles = [...new Set([...trackedChanges, ...untrackedFiles])].sort()
  const trackedDiff = await git(worktreePath, ['diff', '--no-ext-diff', '--no-renames', baseRef])
  const previews = untrackedFiles.map((file) => untrackedPreview(worktreePath, file)).filter(Boolean)
  const diff = [trackedDiff, ...previews].filter(Boolean).join('\n\n')
  return {
    worktreePath,
    changedFiles,
    diff,
    status: status || 'No uncommitted changes detected.',
    testHint: 'Run the project test and type-check commands from this worktree before merging.',
    fingerprint: proposalFingerprint(worktreePath, changedFiles)
  }
}
