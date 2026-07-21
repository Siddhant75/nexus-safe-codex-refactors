import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { resolveSystem7Zip } = require('../scripts/package-win.cjs') as {
  resolveSystem7Zip(input: { platform: NodeJS.Platform; exists: (candidate: string) => boolean }): string | undefined
}

describe('Windows package helper', () => {
  it('uses a standard local 7-Zip executable when it is installed', () => {
    const result = resolveSystem7Zip({
      platform: 'win32',
      exists: (candidate) => candidate === 'C:/Program Files/7-Zip/7z.exe'
    })

    expect(result).toBe('C:/Program Files/7-Zip/7z.exe')
  })

  it('falls back to Electron Builder downloads when no local executable is available', () => {
    expect(resolveSystem7Zip({ platform: 'win32', exists: () => false })).toBeUndefined()
    expect(resolveSystem7Zip({ platform: 'linux', exists: () => true })).toBeUndefined()
  })
})
