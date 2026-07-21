import path from 'node:path'
import type { AnalysisResult, RefactorContract, ValidationCandidate } from '../shared/types'

const AUDIT_FILES = ['src/shared/audit.ts', 'src/storage/audit-store.ts']

export function withGuidedSandboxValidationReminder(prompt: string): string {
  return `${prompt.trimEnd()}\n\nNexus execution constraint: Nexus performs the authoritative validation after Codex exits. Do not run Nexus validation scripts yourself. Do not write outside the isolated worktree.\n`
}

export function createGuidedAuditContract(analysis: AnalysisResult): RefactorContract {
  const cycle = analysis.issues.find((issue) => issue.kind === 'cycle' && AUDIT_FILES.every((file) => issue.nodeIds.includes(file)))
  if (!cycle) throw new Error('The guided audit cycle is not available in this repository.')
  const prompt = `# Nexus guided audit extraction

Work only inside the isolated Git worktree supplied by Nexus. Do not edit the primary checkout.

Goal: extract the pure audit-record formatting responsibility into exactly \`src/shared/audit-entry.ts\`, remove the circular dependency between \`src/shared/audit.ts\` and \`src/storage/audit-store.ts\`, and preserve observable registration behavior.

Allowed existing files: ${AUDIT_FILES.join(', ')}
Allowed new file: src/shared/audit-entry.ts

Requirements:
- \`audit-entry.ts\` exports a pure formatter for audit event text.
- \`audit.ts\` uses that formatter and remains responsible for saving audit records.
- \`audit-store.ts\` must not import from \`audit.ts\`; trim records locally instead.
- Do not change API, domain, notification, test, or configuration files.
- Nexus runs the authoritative typecheck and registration smoke test after Codex exits.
- Do not run Nexus validation scripts yourself. Do not create test output, temporary directories, or files outside the isolated worktree.
`
  return {
    kind: 'guided-audit-extraction',
    title: 'Extract audit entry module',
    selectedIssueId: cycle.id,
    selectedFiles: [...AUDIT_FILES],
    allowedExistingFiles: [...AUDIT_FILES],
    allowedNewFiles: ['src/shared/audit-entry.ts'],
    expectedResolvedIssueKind: 'cycle',
    validationCandidates: [],
    prompt,
    fallbackPrompt: prompt
  }
}

function safeNewSourcePath(value: string | undefined): string[] {
  if (!value?.trim()) return []
  const normalized = path.posix.normalize(value.trim().replace(/\\/g, '/'))
  const validExtension = ['.ts', '.tsx', '.js', '.jsx'].some((extension) => normalized.endsWith(extension))
  if (!normalized || normalized === '.' || normalized.startsWith('../') || path.posix.isAbsolute(normalized) || /^[a-zA-Z]:\//.test(normalized) || !validExtension) {
    throw new Error('The optional new file path must be a relative .ts, .tsx, .js, or .jsx file inside the repository.')
  }
  return [normalized]
}

export function createIssueDrivenContract(
  analysis: AnalysisResult,
  issueId: string,
  desiredOutcome: string,
  optionalNewFile: string | undefined,
  validationCandidates: ValidationCandidate[]
): RefactorContract {
  const issue = analysis.issues.find((candidate) => candidate.id === issueId)
  if (!issue) throw new Error('The selected signal is no longer available. Refresh the repository analysis and choose it again.')
  const goal = desiredOutcome.trim()
  if (goal.length < 12) throw new Error('Describe the desired outcome in at least 12 characters.')
  const selectedFiles = [...issue.nodeIds].sort()
  if (selectedFiles.length > 6) throw new Error('This signal spans more than six files. Narrow the selection before running Codex.')
  const allowedNewFiles = safeNewSourcePath(optionalNewFile)
  const validation = validationCandidates.length
    ? validationCandidates.map((candidate) => `- ${candidate.command}${candidate.available ? '' : ' (will be skipped until dependencies are installed)'}`).join('\n')
    : '- No validation checks selected; Nexus must report the proposal as unverified.'
  const prompt = `# Nexus issue-driven refactor

Work only inside the isolated Git worktree supplied by Nexus. Do not edit the primary checkout.

Selected architecture issue: ${issue.title}
Affected files: ${selectedFiles.join(', ')}
Desired outcome: ${goal}

Allowed existing files: ${selectedFiles.join(', ')}
Allowed new files: ${allowedNewFiles.join(', ') || 'none'}

Constraints:
- Keep changes limited to the allowed files and direct consequences of the selected issue.
- Preserve observable behavior outside the requested architecture change.
- If the selected issue cannot be resolved within this contract, stop and report Blocked with the reason.
- Do not install dependencies, commit, merge, or edit the primary checkout.

Selected validation evidence:
${validation}
`
  return {
    kind: 'issue-driven-refactor',
    title: `${issue.title}: ${goal}`,
    selectedIssueId: issue.id,
    selectedFiles,
    allowedExistingFiles: selectedFiles,
    allowedNewFiles,
    expectedResolvedIssueKind: issue.kind,
    desiredOutcome: goal,
    validationCandidates,
    prompt,
    fallbackPrompt: prompt
  }
}
