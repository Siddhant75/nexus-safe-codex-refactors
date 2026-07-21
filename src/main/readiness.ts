import fs from 'node:fs'
import path from 'node:path'
import { collectSourceFiles } from './analyzer'
import type { PackageManager, RepositoryReadiness, ValidationCandidate } from '../shared/types'

const VALIDATION_SCRIPTS = new Set(['test', 'typecheck', 'lint', 'check', 'build'])

interface PackageManifest {
  packageManager?: string
  scripts?: Record<string, string>
}

function manifestAt(root: string): PackageManifest | undefined {
  const file = path.join(root, 'package.json')
  if (!fs.existsSync(file)) return undefined
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) as PackageManifest } catch { return undefined }
}

function packageManagerFor(root: string, manifest?: PackageManifest): PackageManager | undefined {
  const declared = manifest?.packageManager?.split('@')[0]
  if (declared === 'npm' || declared === 'pnpm' || declared === 'yarn') return declared
  if (fs.existsSync(path.join(root, 'pnpm-lock.yaml'))) return 'pnpm'
  if (fs.existsSync(path.join(root, 'yarn.lock'))) return 'yarn'
  if (manifest || fs.existsSync(path.join(root, 'package-lock.json'))) return 'npm'
  return undefined
}

function validationCandidates(root: string, manifest: PackageManifest | undefined, packageManager: PackageManager | undefined, nodeModulesInstalled: boolean): ValidationCandidate[] {
  const candidates: ValidationCandidate[] = []
  for (const script of Object.keys(manifest?.scripts ?? {})) {
    if (!VALIDATION_SCRIPTS.has(script)) continue
    candidates.push({
      id: `script:${script}`,
      label: `Package script: ${script}`,
      command: `${packageManager ?? 'npm'} run ${script}`,
      kind: 'package-script',
      available: nodeModulesInstalled,
      requiresDependencies: true,
      packageManager,
      scriptName: script
    })
  }
  if (fs.existsSync(path.join(root, 'tsconfig.json'))) {
    const localTsc = process.platform === 'win32' ? path.join(root, 'node_modules', '.bin', 'tsc.cmd') : path.join(root, 'node_modules', '.bin', 'tsc')
    candidates.push({
      id: 'typescript:tsc-no-emit',
      label: 'TypeScript: tsc --noEmit',
      command: 'tsc --noEmit',
      kind: 'typescript',
      available: fs.existsSync(localTsc),
      requiresDependencies: true
    })
  }
  return candidates
}

export function buildRepositoryReadiness(root: string, gitWorktreeAvailable: boolean): RepositoryReadiness {
  const supportedSourceFileCount = collectSourceFiles(root).length
  const nodeModulesInstalled = fs.existsSync(path.join(root, 'node_modules'))
  const manifest = manifestAt(root)
  const packageManager = packageManagerFor(root, manifest)
  const blockers: string[] = []
  if (supportedSourceFileCount === 0) blockers.push('No supported TypeScript or JavaScript source files were found.')
  if (!gitWorktreeAvailable) blockers.push('Git worktree review requires a repository with an initial commit.')
  const notices: string[] = []
  if (!nodeModulesInstalled) notices.push('Source mapping works without target-repository dependencies; selected validation checks will be skipped until dependencies are installed.')
  if (!manifest) notices.push('No package.json found; Nexus can map source files but cannot suggest package-script validation.')
  return {
    supportedSourceFileCount,
    gitWorktreeAvailable,
    nodeModulesInstalled,
    packageManager,
    validationCandidates: validationCandidates(root, manifest, packageManager, nodeModulesInstalled),
    directCodexAvailable: blockers.length === 0,
    blockers,
    notices
  }
}
