import fs from 'node:fs'
import path from 'node:path'
import type { AnalysisResult, IssueKind, RepositoryIntake, SignalDetail, SignalSeverity, SignalState } from '../shared/types'

const SUPPORTED_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx'])
const IGNORED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.nexus-worktrees'])

function severity(kind: IssueKind): SignalSeverity {
  if (kind === 'cycle' || kind === 'unresolved-import') return 'high'
  if (kind === 'hub') return 'medium'
  return 'low'
}

function explanation(kind: IssueKind, detail: string, files: string[]): string {
  if (kind === 'cycle') return `Cycle path: ${detail}`
  if (kind === 'hub') return `${files[0]} is a high-coupling hub: ${detail}`
  if (kind === 'unresolved-import') return `Unresolved import in ${files[0]}: ${detail}`
  return `Cross-folder dependency: ${detail}`
}

function key(detail: Pick<SignalDetail, 'kind' | 'nodeIds'>): string {
  return `${detail.kind}:${[...detail.nodeIds].sort().join('|')}`
}

export function buildSignalDetails(analysis: AnalysisResult): SignalDetail[] {
  return analysis.issues.map((issue) => {
    const relatedNodeIds = [...issue.nodeIds]
    const nodeIds = [...issue.nodeIds].sort()
    const edgeIds = analysis.edges.filter((edge) => nodeIds.includes(edge.source) && nodeIds.includes(edge.target)).map((edge) => edge.id)
    return { id: issue.id, kind: issue.kind, title: issue.title, severity: severity(issue.kind), nodeIds, filePaths: nodeIds, edgeIds, explanation: explanation(issue.kind, issue.detail, relatedNodeIds) }
  })
}

export function compareSignalDetails(baseline: SignalDetail[], proposal: SignalDetail[]): SignalState[] {
  const baselineByKey = new Map(baseline.map((detail) => [key(detail), detail]))
  const proposalByKey = new Map(proposal.map((detail) => [key(detail), detail]))
  const states: SignalState[] = []
  for (const [detailKey, detail] of baselineByKey) {
    if (proposalByKey.has(detailKey)) states.push({ ...detail, status: 'unchanged' })
    else {
      const expanded = proposal.find((candidate) => candidate.kind === detail.kind && detail.nodeIds.every((node) => candidate.nodeIds.includes(node)))
      states.push({ ...(expanded ?? detail), status: expanded ? 'worsened' : 'resolved' })
    }
  }
  for (const [detailKey, detail] of proposalByKey) {
    if (!baselineByKey.has(detailKey) && !states.some((state) => state.status === 'worsened' && key(state) === detailKey)) states.push({ ...detail, status: 'introduced' })
  }
  return states
}

export function buildRepositoryIntake(root: string, gitWorktreeAvailable: boolean): RepositoryIntake {
  let supportedFileCount = 0
  let skippedFileCount = 0
  const skippedExtensions: Record<string, number> = {}
  const visit = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) { if (!IGNORED_DIRECTORIES.has(entry.name)) visit(target); continue }
      const extension = path.extname(entry.name).toLowerCase()
      if (SUPPORTED_EXTENSIONS.has(extension)) supportedFileCount += 1
      else { skippedFileCount += 1; skippedExtensions[extension || '[no extension]'] = (skippedExtensions[extension || '[no extension]'] ?? 0) + 1 }
    }
  }
  visit(root)
  return { supportedFileCount, skippedFileCount, skippedExtensions: Object.fromEntries(Object.entries(skippedExtensions).sort(([left], [right]) => left.localeCompare(right))), gitWorktreeAvailable }
}
