import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeDirectory } from '../src/main/analyzer'

const temporaryRoots: string[] = []
function fixture(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-analysis-'))
  temporaryRoots.push(root)
  for (const [name, contents] of Object.entries(files)) {
    const target = path.join(root, name)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, contents)
  }
  return root
}
afterEach(() => { while (temporaryRoots.length) fs.rmSync(temporaryRoots.pop()!, { recursive: true, force: true }) })

describe('analyzeDirectory', () => {
  it('maps imports, exports, cycles, cross-folder edges, and unresolved imports', () => {
    const root = fixture({
      'domain/a.ts': "import { b } from '../service/b'; export function a() { return b() }",
      'service/b.ts': "import { a } from '../domain/a'; import './missing'; export const b = () => a()"
    })
    const result = analyzeDirectory(root)
    expect(result.nodes).toHaveLength(2)
    expect(result.edges).toHaveLength(2)
    expect(result.nodes.find((node) => node.id === 'domain/a.ts')?.exports).toEqual(['a'])
    expect(result.issues.some((issue) => issue.kind === 'cycle')).toBe(true)
    expect(result.issues.some((issue) => issue.kind === 'cross-folder')).toBe(true)
    expect(result.issues.some((issue) => issue.kind === 'unresolved-import')).toBe(true)
  })
})
