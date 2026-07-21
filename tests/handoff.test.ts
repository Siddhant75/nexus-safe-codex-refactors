import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeDirectory } from '../src/main/analyzer'
import { buildHandoff, MAX_HANDOFF_FILES } from '../src/main/handoff'

const temporaryRoots: string[] = []
function fixture(count: number): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-handoff-'))
  temporaryRoots.push(root)
  for (let index = 0; index < count; index += 1) fs.writeFileSync(path.join(root, `file-${index}.ts`), `export const item${index} = ${index}`)
  return root
}
afterEach(() => { while (temporaryRoots.length) fs.rmSync(temporaryRoots.pop()!, { recursive: true, force: true }) })

describe('buildHandoff', () => {
  it('includes selected source and symbols in a usable prompt', () => {
    const analysis = analyzeDirectory(fixture(2))
    const handoff = buildHandoff(analysis, ['file-0.ts'])
    expect(handoff.canProceed).toBe(true)
    expect(handoff.prompt).toContain('file-0.ts')
    expect(handoff.prompt).toContain('item0')
    expect(handoff.selectedFiles).toEqual(['file-0.ts'])
  })

  it('rejects selections larger than the file budget', () => {
    const analysis = analyzeDirectory(fixture(MAX_HANDOFF_FILES + 1))
    const handoff = buildHandoff(analysis, analysis.nodes.map((node) => node.id))
    expect(handoff.canProceed).toBe(false)
    expect(handoff.reason).toContain(`${MAX_HANDOFF_FILES}`)
  })
})
