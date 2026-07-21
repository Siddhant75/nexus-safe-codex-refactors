import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeDirectory } from '../src/main/analyzer'
import { runGuidedValidation } from '../src/main/guided-validator'

const demoRoot = path.resolve(process.cwd(), 'demo', 'legacy-app')

describe('guided audit-extraction demo', () => {
  it('starts type-safe and runnable with only the audit storage cycle selected for repair', async () => {
    const analysis = analyzeDirectory(demoRoot)
    const validation = await runGuidedValidation(demoRoot)

    expect(validation.status).toBe('passed')
    expect(analysis.issues.filter((issue) => issue.kind === 'cycle').map((issue) => issue.nodeIds.sort())).toEqual([['src/shared/audit.ts', 'src/storage/audit-store.ts']])
    expect(analysis.issues.some((issue) => issue.kind === 'unresolved-import')).toBe(false)
  }, 30_000)
})
