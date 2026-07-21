import { describe, expect, it } from 'vitest'
import { runRepositoryValidation } from '../src/main/repository-validator'
import type { CommandResult, ValidationCandidate } from '../src/shared/types'

const unavailable: ValidationCandidate = {
  id: 'script:test', label: 'Package script: test', command: 'npm run test', kind: 'package-script', available: false, requiresDependencies: true, packageManager: 'npm', scriptName: 'test'
}
const available: ValidationCandidate = {
  id: 'typescript:tsc-no-emit', label: 'TypeScript: tsc --noEmit', command: 'tsc --noEmit', kind: 'typescript', available: true, requiresDependencies: true
}

describe('repository validation', () => {
  it('records selected checks as skipped when target dependencies are unavailable', async () => {
    const validation = await runRepositoryValidation('C:/proposal', [unavailable])

    expect(validation).toEqual({
      status: 'not-run',
      commands: [{ name: 'npm run test', status: 'skipped', output: 'Skipped because this repository does not have the required local dependencies.', durationMs: 0 }]
    })
  })

  it('uses only developer-selected available checks and preserves their evidence', async () => {
    const evidence: CommandResult = { name: 'tsc --noEmit', status: 'passed', output: 'ok', durationMs: 12 }
    const validation = await runRepositoryValidation('C:/proposal', [available], { runCandidate: async () => evidence })

    expect(validation).toEqual({ status: 'passed', commands: [evidence] })
  })

  it('keeps an empty selection explicitly unverified', async () => {
    await expect(runRepositoryValidation('C:/proposal', [])).resolves.toEqual({ status: 'not-run', commands: [] })
  })
})
