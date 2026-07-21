export type IssueKind = 'cycle' | 'hub' | 'cross-folder' | 'unresolved-import'

export interface GraphNode {
  id: string
  label: string
  relativePath: string
  directory: string
  extension: string
  imports: number
  dependents: number
  exports: string[]
  symbols: string[]
  unresolvedImports: string[]
  cluster: string
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  kind: 'import'
}

export interface GraphIssue {
  id: string
  kind: IssueKind
  title: string
  detail: string
  nodeIds: string[]
}

export interface AnalysisResult {
  root: string
  generatedAt: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  issues: GraphIssue[]
  signals?: SignalDetail[]
}

export type SignalSeverity = 'high' | 'medium' | 'low'
export type SignalStatus = 'resolved' | 'unchanged' | 'introduced' | 'worsened'

export interface SignalDetail {
  id: string
  kind: IssueKind
  title: string
  severity: SignalSeverity
  nodeIds: string[]
  filePaths: string[]
  edgeIds: string[]
  explanation: string
}

export interface SignalState extends SignalDetail {
  status: SignalStatus
}

export interface RepositoryIntake {
  supportedFileCount: number
  skippedFileCount: number
  skippedExtensions: Record<string, number>
  gitWorktreeAvailable: boolean
}

export type PackageManager = 'npm' | 'pnpm' | 'yarn'
export interface ValidationCandidate {
  id: string
  label: string
  command: string
  kind: 'package-script' | 'typescript'
  available: boolean
  requiresDependencies: boolean
  packageManager?: PackageManager
  scriptName?: string
}

export interface RepositoryReadiness {
  supportedSourceFileCount: number
  gitWorktreeAvailable: boolean
  nodeModulesInstalled: boolean
  packageManager?: PackageManager
  validationCandidates: ValidationCandidate[]
  directCodexAvailable: boolean
  blockers: string[]
  notices: string[]
}

export interface IssueDrivenTaskRequest {
  issueId: string
  desiredOutcome: string
  optionalNewFile?: string
  validationCandidateIds: string[]
}

export interface HandoffPackage {
  taskId: string
  selectedFiles: string[]
  affectedFiles: string[]
  characterCount: number
  maxCharacters: number
  maxFiles: number
  canProceed: boolean
  reason?: string
  prompt: string
}

export type RefactorContractKind = 'guided-audit-extraction' | 'issue-driven-refactor' | 'manual-handoff'
export type CodexRunStatus = 'not-run' | 'ready' | 'running' | 'completed' | 'blocked' | 'failed' | 'cancelled'
export type CommandStatus = 'passed' | 'failed' | 'skipped'
export type ProposalHealthState = 'ready' | 'needs-attention' | 'failed' | 'not-run'

export interface RefactorContract {
  kind: RefactorContractKind
  title: string
  selectedIssueId?: string
  selectedFiles: string[]
  allowedExistingFiles: string[]
  allowedNewFiles: string[]
  expectedResolvedIssueKind?: IssueKind
  desiredOutcome?: string
  validationCandidates?: ValidationCandidate[]
  prompt: string
  fallbackPrompt: string
}

export interface CommandResult {
  name: string
  status: CommandStatus
  output: string
  durationMs: number
}

export interface ValidationResult {
  status: 'passed' | 'failed' | 'not-run'
  commands: CommandResult[]
  recordedAt?: string
}

export interface RunbookEvent {
  at: string
  stage: 'contract-ready' | 'worktree-ready' | 'preflight-ready' | 'codex-running' | 'codex-output' | 'codex-completed' | 'codex-blocked' | 'codex-failed' | 'codex-cancelled' | 'validating' | 'health-verdict'
  message: string
}

export interface ProposalHealth {
  state: ProposalHealthState
  selectedIssueResolved: boolean
  outOfScopeFiles: string[]
  introducedHighSeveritySignals: Array<Extract<IssueKind, 'cycle' | 'unresolved-import'>>
  validationCurrent: boolean
  lastValidatedAt?: string
  reasons: string[]
}

export interface Runbook {
  status: CodexRunStatus
  events: RunbookEvent[]
  log: string[]
  baselineValidation?: ValidationResult
  proposalValidation?: ValidationResult
  proposalFingerprint?: string
  health?: ProposalHealth
}

export interface CodexAvailability {
  available: boolean
  version?: string
  message: string
}

export interface WorktreeInfo {
  path: string
  branchLabel: string
  baseRef: string
  isDetached: boolean
}

export interface ReviewResult {
  worktreePath: string
  changedFiles: string[]
  diff: string
  fingerprint: string
  status: string
  testHint: string
}

export interface RefactorTask {
  id: string
  root: string
  worktree: WorktreeInfo
  createdAt: string
  baselineAnalysis: AnalysisResult
  contract?: RefactorContract
  runbook?: Runbook
}

export interface SignalDelta {
  kind: Extract<IssueKind, 'cycle' | 'hub' | 'unresolved-import'>
  label: string
  before: number
  after: number
}

export interface ImpactComparison {
  signals: SignalDelta[]
  addedNodeIds: string[]
  removedNodeIds: string[]
  changedNodeIds: string[]
  addedEdgeIds: string[]
  removedEdgeIds: string[]
  narrative: string
}

export interface TaskReview {
  task: RefactorTask
  review: ReviewResult
  proposalAnalysis: AnalysisResult
  impact: ImpactComparison
  signalStates: SignalState[]
  health?: ProposalHealth
}
