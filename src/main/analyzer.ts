import fs from 'node:fs'
import path from 'node:path'
import * as ts from 'typescript'
import type { AnalysisResult, GraphEdge, GraphIssue, GraphNode } from '../shared/types'
import { buildSignalDetails } from './signal-explorer'

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx'])
const IGNORED_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'out', 'build', '.nexus-worktrees'])

interface ParsedFile {
  absolutePath: string
  relativePath: string
  imports: string[]
  unresolvedImports: string[]
  exports: string[]
  symbols: string[]
}

function normalisePath(value: string): string {
  return value.replace(/\\/g, '/')
}

export function collectSourceFiles(root: string): string[] {
  const output: string[] = []
  const visit = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!IGNORED_DIRECTORIES.has(entry.name)) visit(path.join(directory, entry.name))
      } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
        output.push(path.join(directory, entry.name))
      }
    }
  }
  visit(root)
  return output
}

function declarationName(statement: ts.Statement): string | undefined {
  if (
    ts.isFunctionDeclaration(statement) ||
    ts.isClassDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isEnumDeclaration(statement)
  ) return statement.name?.text
  if (ts.isVariableStatement(statement)) {
    const first = statement.declarationList.declarations[0]
    return first && ts.isIdentifier(first.name) ? first.name.text : undefined
  }
  return undefined
}

function isExported(statement: ts.Statement): boolean {
  if (ts.isVariableStatement(statement)) return statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) {
    return statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) ?? false
  }
  return false
}

function resolveImport(sourcePath: string, specifier: string, sourceSet: Set<string>): string | undefined {
  if (!specifier.startsWith('.')) return undefined
  const base = path.resolve(path.dirname(sourcePath), specifier)
  const candidates = [
    base,
    ...[...SOURCE_EXTENSIONS].map((extension) => `${base}${extension}`),
    ...[...SOURCE_EXTENSIONS].map((extension) => path.join(base, `index${extension}`))
  ]
  return candidates.find((candidate) => sourceSet.has(path.resolve(candidate)))
}

function parseFile(root: string, absolutePath: string, sourceSet: Set<string>): ParsedFile {
  const source = fs.readFileSync(absolutePath, 'utf8')
  const file = ts.createSourceFile(absolutePath, source, ts.ScriptTarget.Latest, true)
  const imports: string[] = []
  const unresolvedImports: string[] = []
  const exports: string[] = []
  const symbols: string[] = []
  for (const statement of file.statements) {
    const isImport = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)
    if (isImport && statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text
      const resolved = resolveImport(absolutePath, specifier, sourceSet)
      if (resolved) imports.push(normalisePath(path.relative(root, resolved)))
      else if (specifier.startsWith('.')) unresolvedImports.push(specifier)
    }
    const name = declarationName(statement)
    if (name) {
      symbols.push(name)
      if (isExported(statement)) exports.push(name)
    }
  }
  return { absolutePath, relativePath: normalisePath(path.relative(root, absolutePath)), imports, unresolvedImports, exports, symbols }
}

function stronglyConnectedComponents(nodes: string[], edges: GraphEdge[]): string[][] {
  const adjacency = new Map(nodes.map((node) => [node, [] as string[]]))
  for (const edge of edges) adjacency.get(edge.source)?.push(edge.target)
  let index = 0
  const stack: string[] = []
  const stackSet = new Set<string>()
  const indices = new Map<string, number>()
  const lowLinks = new Map<string, number>()
  const components: string[][] = []
  const visit = (node: string): void => {
    indices.set(node, index); lowLinks.set(node, index); index += 1
    stack.push(node); stackSet.add(node)
    for (const next of adjacency.get(node) ?? []) {
      if (!indices.has(next)) { visit(next); lowLinks.set(node, Math.min(lowLinks.get(node)!, lowLinks.get(next)!)) }
      else if (stackSet.has(next)) lowLinks.set(node, Math.min(lowLinks.get(node)!, indices.get(next)!))
    }
    if (lowLinks.get(node) === indices.get(node)) {
      const component: string[] = []
      let member: string | undefined
      do { member = stack.pop(); if (member) { stackSet.delete(member); component.push(member) } } while (member !== node)
      if (component.length > 1) components.push(component)
    }
  }
  nodes.forEach((node) => { if (!indices.has(node)) visit(node) })
  return components
}

export function analyzeDirectory(root: string): AnalysisResult {
  const absoluteRoot = path.resolve(root)
  const files = collectSourceFiles(absoluteRoot)
  const sourceSet = new Set(files.map((file) => path.resolve(file)))
  const parsed = files.map((file) => parseFile(absoluteRoot, file, sourceSet))
  const ids = new Set(parsed.map((file) => file.relativePath))
  const edges: GraphEdge[] = parsed.flatMap((file) => file.imports.filter((target) => ids.has(target)).map((target) => ({
    id: `${file.relativePath}->${target}`, source: file.relativePath, target, kind: 'import' as const
  })))
  const inbound = new Map<string, number>()
  edges.forEach((edge) => inbound.set(edge.target, (inbound.get(edge.target) ?? 0) + 1))
  const nodes: GraphNode[] = parsed.map((file) => {
    const directory = path.posix.dirname(file.relativePath)
    return {
      id: file.relativePath,
      label: path.posix.basename(file.relativePath),
      relativePath: file.relativePath,
      directory: directory === '.' ? 'root' : directory,
      extension: path.extname(file.relativePath),
      imports: file.imports.length,
      dependents: inbound.get(file.relativePath) ?? 0,
      exports: file.exports,
      symbols: file.symbols,
      unresolvedImports: file.unresolvedImports,
      cluster: (directory === '.' ? 'root' : directory).split('/')[0]
    }
  })
  const issues: GraphIssue[] = []
  for (const [index, component] of stronglyConnectedComponents(nodes.map((node) => node.id), edges).entries()) {
    issues.push({ id: `cycle-${index}`, kind: 'cycle', title: 'Circular dependency', detail: component.join(' → '), nodeIds: component })
  }
  for (const node of nodes.filter((node) => node.imports + node.dependents >= 4)) {
    issues.push({ id: `hub-${node.id}`, kind: 'hub', title: 'High-coupling hub', detail: `${node.imports} imports · ${node.dependents} dependents`, nodeIds: [node.id] })
  }
  for (const node of nodes.filter((node) => node.unresolvedImports.length > 0)) {
    issues.push({ id: `unresolved-${node.id}`, kind: 'unresolved-import', title: 'Unresolved relative import', detail: node.unresolvedImports.join(', '), nodeIds: [node.id] })
  }
  for (const edge of edges) {
    const source = nodes.find((node) => node.id === edge.source)!
    const target = nodes.find((node) => node.id === edge.target)!
    if (source.cluster !== target.cluster) issues.push({ id: `cross-${edge.id}`, kind: 'cross-folder', title: 'Cross-folder coupling', detail: `${source.cluster} → ${target.cluster}`, nodeIds: [source.id, target.id] })
  }
  const result: AnalysisResult = { root: absoluteRoot, generatedAt: new Date().toISOString(), nodes, edges, issues }
  return { ...result, signals: buildSignalDetails(result) }
}
