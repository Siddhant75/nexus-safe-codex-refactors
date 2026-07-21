import { describe, expect, it } from 'vitest'
import { compareAnalyses } from '../src/main/impact'
import type { AnalysisResult } from '../src/shared/types'

const baseline: AnalysisResult = {
  root: 'baseline', generatedAt: 'now',
  nodes: [{ id: 'src/domain/user.ts', label: 'user.ts', relativePath: 'src/domain/user.ts', directory: 'src/domain', extension: '.ts', imports: 1, dependents: 1, exports: [], symbols: [], unresolvedImports: [], cluster: 'src' }],
  edges: [{ id: 'src/domain/user.ts->src/services/notifications.ts', source: 'src/domain/user.ts', target: 'src/services/notifications.ts', kind: 'import' }],
  issues: [{ id: 'cycle-0', kind: 'cycle', title: 'Circular dependency', detail: '', nodeIds: ['src/domain/user.ts'] }, { id: 'unresolved-0', kind: 'unresolved-import', title: 'Unresolved relative import', detail: '', nodeIds: ['src/domain/user.ts'] }]
}
const proposal: AnalysisResult = {
  root: 'proposal', generatedAt: 'now',
  nodes: [...baseline.nodes, { id: 'src/services/user-registration.ts', label: 'user-registration.ts', relativePath: 'src/services/user-registration.ts', directory: 'src/services', extension: '.ts', imports: 1, dependents: 1, exports: ['registerUser'], symbols: ['registerUser'], unresolvedImports: [], cluster: 'src' }],
  edges: [], issues: []
}

describe('compareAnalyses', () => {
  it('reports resolved signals and newly introduced service modules', () => {
    const impact = compareAnalyses(baseline, proposal, ['src/domain/user.ts', 'src/services/user-registration.ts'])
    expect(impact.signals.find((signal) => signal.kind === 'cycle')).toMatchObject({ before: 1, after: 0 })
    expect(impact.signals.find((signal) => signal.kind === 'unresolved-import')).toMatchObject({ before: 1, after: 0 })
    expect(impact.addedNodeIds).toEqual(['src/services/user-registration.ts'])
    expect(impact.removedEdgeIds).toHaveLength(1)
    expect(impact.narrative).toContain('user-registration.ts')
  })
})
