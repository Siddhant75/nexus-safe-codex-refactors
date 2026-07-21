import type { AnalysisResult, ImpactComparison, IssueKind } from '../shared/types'

const SIGNALS: Array<{ kind: Extract<IssueKind, 'cycle' | 'hub' | 'unresolved-import'>; label: string }> = [
  { kind: 'cycle', label: 'Circular dependencies' },
  { kind: 'hub', label: 'High-coupling hubs' },
  { kind: 'unresolved-import', label: 'Broken imports' }
]

export function compareAnalyses(baseline: AnalysisResult, proposal: AnalysisResult, changedFiles: string[]): ImpactComparison {
  const baselineNodes = new Set(baseline.nodes.map((node) => node.id))
  const proposalNodes = new Set(proposal.nodes.map((node) => node.id))
  const baselineEdges = new Set(baseline.edges.map((edge) => edge.id))
  const proposalEdges = new Set(proposal.edges.map((edge) => edge.id))
  const signals = SIGNALS.map(({ kind, label }) => ({ kind, label, before: baseline.issues.filter((issue) => issue.kind === kind).length, after: proposal.issues.filter((issue) => issue.kind === kind).length }))
  const addedNodeIds = proposal.nodes.filter((node) => !baselineNodes.has(node.id)).map((node) => node.id)
  const removedNodeIds = baseline.nodes.filter((node) => !proposalNodes.has(node.id)).map((node) => node.id)
  const changedNodeIds = changedFiles.map((file) => file.replace(/\\/g, '/')).filter((file) => baselineNodes.has(file) || proposalNodes.has(file))
  const addedEdgeIds = proposal.edges.filter((edge) => !baselineEdges.has(edge.id)).map((edge) => edge.id)
  const removedEdgeIds = baseline.edges.filter((edge) => !proposalEdges.has(edge.id)).map((edge) => edge.id)
  const serviceModule = addedNodeIds.find((node) => node.startsWith('src/services/'))
  const resolved = signals.filter((signal) => signal.after < signal.before)
  const narrative = serviceModule
    ? `New service module introduced: ${serviceModule}`
    : resolved.length
      ? `${resolved.map((signal) => `${signal.before - signal.after} ${signal.label.toLowerCase()} resolved`).join(' · ')}`
      : 'Proposal graph is ready for review.'
  return { signals, addedNodeIds, removedNodeIds, changedNodeIds, addedEdgeIds, removedEdgeIds, narrative }
}
