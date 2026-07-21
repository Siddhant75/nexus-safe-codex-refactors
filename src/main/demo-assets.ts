import path from 'node:path'

export interface GuidedDemoAssetContext {
  isPackaged: boolean
  appPath: string
  resourcesPath: string
}

export function resolveGuidedDemoSource(context: GuidedDemoAssetContext): string {
  const base = context.isPackaged ? context.resourcesPath : context.appPath
  return path.join(base, 'demo', 'legacy-app')
}
