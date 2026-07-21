import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveGuidedDemoSource } from '../src/main/demo-assets'

describe('guided demo assets', () => {
  it('loads the bundled extra resource when Nexus is packaged', () => {
    expect(resolveGuidedDemoSource({
      isPackaged: true,
      appPath: 'C:/Program Files/Nexus/resources/app.asar',
      resourcesPath: 'C:/Program Files/Nexus/resources'
    })).toBe(path.join('C:/Program Files/Nexus/resources', 'demo', 'legacy-app'))
  })

  it('loads the repository demo while running from source', () => {
    expect(resolveGuidedDemoSource({
      isPackaged: false,
      appPath: 'C:/projects/nexus',
      resourcesPath: 'C:/Program Files/Nexus/resources'
    })).toBe(path.join('C:/projects/nexus', 'demo', 'legacy-app'))
  })
})
