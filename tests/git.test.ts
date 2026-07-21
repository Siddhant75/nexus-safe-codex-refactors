import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createIsolatedWorktree, discoverNexusWorktrees, initializeDemoRepository, preflightWorktree, removeNexusWorktree, reviewWorktree } from '../src/main/git'

const roots: Array<{ root: string; worktree?: string }> = []
afterEach(() => {
  for (const entry of roots.splice(0)) {
    if (entry.worktree) {
      try { execFileSync('git', ['-C', entry.root, 'worktree', 'remove', '--force', entry.worktree], { windowsHide: true }) } catch { /* cleanup best effort */ }
      fs.rmSync(path.dirname(entry.worktree), { recursive: true, force: true })
    }
    fs.rmSync(path.join(path.dirname(entry.root), `${path.basename(entry.root)}-nexus-worktrees`), { recursive: true, force: true })
    fs.rmSync(entry.root, { recursive: true, force: true })
  }
})

describe('guided Git safety', () => {
  it('initializes an app-owned demo and creates an isolated proposal branch', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-'))
    const entry: { root: string; worktree?: string } = { root }
    roots.push(entry)
    fs.writeFileSync(path.join(root, 'sample.ts'), 'export const sample = true')

    await initializeDemoRepository(root)
    const head = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim()
    const worktree = await createIsolatedWorktree(root, 'nexus-refactor-test')
    entry.worktree = worktree.path
    const discovered = await discoverNexusWorktrees(root)

    expect(head).toMatch(/^[a-f0-9]{40}$/)
    expect(worktree.baseRef).toBe(head)
    expect(worktree.isDetached).toBe(false)
    expect(fs.existsSync(path.join(worktree.path, 'sample.ts'))).toBe(true)
    expect(discovered).toContainEqual(expect.objectContaining({ path: worktree.path, isDetached: false }))
  }, 15_000)

  it('serializes concurrent initialization of the same app-owned demo repository', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-concurrent-'))
    roots.push({ root })
    fs.writeFileSync(path.join(root, 'index.ts'), 'export const demo = true')

    await expect(Promise.all([initializeDemoRepository(root), initializeDemoRepository(root)])).resolves.toEqual([undefined, undefined])
    expect(execFileSync('git', ['-C', root, 'rev-parse', '--verify', 'HEAD'], { encoding: 'utf8', windowsHide: true }).trim()).toMatch(/^[a-f0-9]{40}$/)
  })

  it('verifies that a proposal worktree is readable, writable, and a Git worktree before execution', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-preflight-'))
    roots.push({ root })
    fs.writeFileSync(path.join(root, 'index.ts'), 'export const demo = true')
    await initializeDemoRepository(root)

    await expect(preflightWorktree(root)).resolves.toBeUndefined()
    await expect(preflightWorktree(path.join(root, 'missing'))).rejects.toThrow('does not exist')
  })

  it('reviews exact tracked and untracked paths without losing the first status character', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-review-'))
    const entry: { root: string; worktree?: string } = { root }
    roots.push(entry)
    fs.writeFileSync(path.join(root, 'sample.ts'), 'export const sample = true')
    fs.writeFileSync(path.join(root, 'space file.ts'), 'export const spaced = true')
    fs.writeFileSync(path.join(root, 'renamed.ts'), 'export const renamed = true')
    await initializeDemoRepository(root)
    const worktree = await createIsolatedWorktree(root, 'nexus-refactor-review')
    entry.worktree = worktree.path

    fs.writeFileSync(path.join(worktree.path, 'sample.ts'), 'export const sample = false')
    fs.writeFileSync(path.join(worktree.path, 'space file.ts'), 'export const spaced = false')
    fs.renameSync(path.join(worktree.path, 'renamed.ts'), path.join(worktree.path, 'moved.ts'))
    fs.writeFileSync(path.join(worktree.path, 'audit-entry.ts'), 'export const formatAuditEntry = () => "entry"\n')

    const first = await reviewWorktree(worktree.path, worktree.baseRef)
    fs.writeFileSync(path.join(worktree.path, 'audit-entry.ts'), 'export const formatAuditEntry = () => "updated entry"\n')
    const second = await reviewWorktree(worktree.path, worktree.baseRef)

    expect(first.changedFiles).toEqual(expect.arrayContaining(['sample.ts', 'space file.ts', 'renamed.ts', 'moved.ts', 'audit-entry.ts']))
    expect(first.changedFiles).not.toContain('ample.ts')
    expect(first.diff).toContain('diff --git a/audit-entry.ts b/audit-entry.ts')
    expect(first.diff).toContain('+export const formatAuditEntry = () => "entry"')
    expect(second.fingerprint).not.toBe(first.fingerprint)
  }, 15_000)

  it('removes only a Nexus-owned proposal worktree from its repository', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-remove-'))
    const entry: { root: string; worktree?: string } = { root }
    roots.push(entry)
    fs.writeFileSync(path.join(root, 'sample.ts'), 'export const sample = true')
    await initializeDemoRepository(root)
    const worktree = await createIsolatedWorktree(root, 'nexus-refactor-remove')
    entry.worktree = worktree.path

    await removeNexusWorktree(root, worktree.path)
    entry.worktree = undefined

    expect(fs.existsSync(worktree.path)).toBe(false)
    await expect(removeNexusWorktree(root, root)).rejects.toThrow('only removes Nexus-owned worktrees')
  }, 15_000)
})
