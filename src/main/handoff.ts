import fs from 'node:fs'
import path from 'node:path'
import type { AnalysisResult, HandoffPackage } from '../shared/types'

export const MAX_HANDOFF_FILES = 6
export const MAX_HANDOFF_CHARACTERS = 30_000

export function buildHandoff(analysis: AnalysisResult, selectedIds: string[]): HandoffPackage {
  const selected = analysis.nodes.filter((node) => selectedIds.includes(node.id))
  const taskId = `nexus-refactor-${Date.now().toString(36)}`
  const affected = new Set<string>(selected.map((node) => node.relativePath))
  analysis.edges.filter((edge) => selectedIds.includes(edge.source) || selectedIds.includes(edge.target)).forEach((edge) => { affected.add(edge.source); affected.add(edge.target) })
  if (selected.length === 0) return { taskId, selectedFiles: [], affectedFiles: [], characterCount: 0, maxCharacters: MAX_HANDOFF_CHARACTERS, maxFiles: MAX_HANDOFF_FILES, canProceed: false, reason: 'Select at least one file before preparing a handoff.', prompt: '' }
  if (selected.length > MAX_HANDOFF_FILES) return { taskId, selectedFiles: selected.map((node) => node.relativePath), affectedFiles: [...affected], characterCount: 0, maxCharacters: MAX_HANDOFF_CHARACTERS, maxFiles: MAX_HANDOFF_FILES, canProceed: false, reason: `Select ${MAX_HANDOFF_FILES} files or fewer.`, prompt: '' }
  const fileSections = selected.map((node) => {
    const absolutePath = path.resolve(analysis.root, node.relativePath)
    const source = fs.readFileSync(absolutePath, 'utf8')
    return `### ${node.relativePath}\nExports: ${node.exports.join(', ') || 'none'}\nDeclared symbols: ${node.symbols.join(', ') || 'none'}\n\`\`\`ts\n${source}\n\`\`\``
  })
  const body = fileSections.join('\n\n')
  if (body.length > MAX_HANDOFF_CHARACTERS) return { taskId, selectedFiles: selected.map((node) => node.relativePath), affectedFiles: [...affected], characterCount: body.length, maxCharacters: MAX_HANDOFF_CHARACTERS, maxFiles: MAX_HANDOFF_FILES, canProceed: false, reason: `Selection is ${body.length.toLocaleString()} characters; reduce it below ${MAX_HANDOFF_CHARACTERS.toLocaleString()}.`, prompt: '' }
  const impacts = [...affected].filter((file) => !selectedIds.includes(file))
  const prompt = `# Nexus scoped refactor handoff\n\nTask: Extract the selected responsibility into a coherent module without changing observable behavior.\n\nWork only inside the isolated Git worktree supplied by Nexus. Do not edit the primary checkout. Keep changes limited to the selected files and direct impacts. First inspect the local project conventions, then implement the refactor, run the relevant tests/type checks, and report the changed files plus any blockers.\n\nSelected files: ${selected.map((node) => node.relativePath).join(', ')}\nPotential direct impacts: ${impacts.join(', ') || 'none'}\n\n${body}`
  return { taskId, selectedFiles: selected.map((node) => node.relativePath), affectedFiles: [...affected], characterCount: body.length, maxCharacters: MAX_HANDOFF_CHARACTERS, maxFiles: MAX_HANDOFF_FILES, canProceed: true, prompt }
}
