import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import { analyzeDirectory } from './analyzer'
import { buildHandoff } from './handoff'
import { compareAnalyses } from './impact'
import { canCreateWorktree, createIsolatedWorktree, discoverNexusWorktrees, initializeDemoRepository, preflightWorktree, removeNexusWorktree, reviewWorktree } from './git'
import { buildRepositoryIntake, buildSignalDetails, compareSignalDetails } from './signal-explorer'
import { CodexExecutor, detectCodexAvailability } from './codex-executor'
import { runGuidedValidation } from './guided-validator'
import { buildRepositoryReadiness } from './readiness'
import { runRepositoryValidation } from './repository-validator'
import { evaluateProposalHealth } from './proposal-health'
import { refreshProposalEvidence } from './proposal-evidence'
import { createGuidedAuditContract, createIssueDrivenContract, withGuidedSandboxValidationReminder } from './runbook'
import { resolveRunOutcome } from './run-outcome'
import { shouldRefreshProposalAfterExit, terminalCodexEvent } from './runbook-finalization'
import { loadTaskStore, saveTaskStore } from './task-store'
import { resetGuidedDemoState } from './guided-demo-reset'
import { resolveGuidedDemoSource } from './demo-assets'
import type { AnalysisResult, CodexRunStatus, IssueDrivenTaskRequest, RefactorTask, RunbookEvent, ValidationCandidate } from '../shared/types'

let mainWindow: BrowserWindow | undefined
let latestAnalysis: AnalysisResult | undefined
let watcher: FSWatcher | undefined
let tasks: RefactorTask[] = []
let runningTaskId: string | undefined
const codexExecutor = new CodexExecutor()

function demoPath(): string { return path.join(app.getPath('userData'), 'nexus-guided-demo-v3') }
function guidedWorktreeContainer(root: string): string { return path.join(path.dirname(root), `${path.basename(root)}-nexus-worktrees`) }
function taskStorePath(): string { return path.join(app.getPath('userData'), 'nexus-refactor-tasks.json') }
function loadTasks(): RefactorTask[] { return loadTaskStore(taskStorePath()) }
function saveTasks(): void { saveTaskStore(taskStorePath(), tasks) }
function activeTasks(): RefactorTask[] { return tasks.filter((task) => fs.existsSync(task.worktree.path)) }
function notifyTask(task: RefactorTask): void { mainWindow?.webContents.send('tasks:changed', task) }
function appendRunbookEvent(task: RefactorTask, stage: RunbookEvent['stage'], message: string): void {
  if (!task.runbook) return
  task.runbook.events = [...task.runbook.events, { at: new Date().toISOString(), stage, message }].slice(-80)
  saveTasks(); notifyTask(task)
}
function appendRunbookLog(task: RefactorTask, message: string): void {
  if (!task.runbook) return
  task.runbook.log = [...task.runbook.log, message].slice(-120)
  saveTasks(); notifyTask(task)
}
function recordValidation<T extends { status: string; commands: unknown[] }>(validation: T): T & { recordedAt: string } {
  return { ...validation, recordedAt: new Date().toISOString() }
}
function persistRefreshedEvidence(task: RefactorTask, proposalAnalysis: AnalysisResult, review: Awaited<ReturnType<typeof reviewWorktree>>): void {
  if (!task.contract || !task.runbook) return
  const evidence = refreshProposalEvidence({ contract: task.contract, runbook: task.runbook, baseline: task.baselineAnalysis, proposal: proposalAnalysis, review })
  if (!evidence) return
  const changed = task.runbook.proposalFingerprint !== evidence.proposalFingerprint || JSON.stringify(task.runbook.health) !== JSON.stringify(evidence.health)
  task.runbook.proposalFingerprint = evidence.proposalFingerprint
  task.runbook.health = evidence.health
  if (changed) { saveTasks(); notifyTask(task) }
}
async function recoverTasks(analysis: AnalysisResult): Promise<void> {
  try {
    const discovered = await discoverNexusWorktrees(analysis.root)
    for (const worktree of discovered) {
      if (!tasks.some((task) => task.worktree.path === worktree.path)) tasks.push({ id: path.basename(worktree.path), root: analysis.root, worktree, createdAt: new Date().toISOString(), baselineAnalysis: analysis })
    }
    tasks = activeTasks(); saveTasks()
  } catch { /* Non-Git folders can still use graph exploration. */ }
}
async function ensureDemoRepository(): Promise<string> {
  const target = demoPath()
  if (!fs.existsSync(target)) fs.cpSync(resolveGuidedDemoSource({ isPackaged: app.isPackaged, appPath: app.getAppPath(), resourcesPath: process.resourcesPath }), target, { recursive: true })
  await initializeDemoRepository(target)
  return target
}
async function resetGuidedDemo(): Promise<AnalysisResult | undefined> {
  if (runningTaskId) throw new Error('Cancel the active Codex run before resetting the guided demo.')
  const root = demoPath()
  const choice = await dialog.showMessageBox(mainWindow!, {
    type: 'warning',
    title: 'Reset guided demo',
    message: 'Reset the guided demo and discard its isolated Nexus proposals?',
    detail: 'Only the app-owned guided sample and its Nexus-created worktrees will be removed. Opened repositories are never changed.',
    buttons: ['Reset guided demo', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  })
  if (choice.response !== 0) return undefined
  let discoveredPaths: string[] = []
  try { discoveredPaths = (await discoverNexusWorktrees(root)).map((worktree) => worktree.path) } catch { /* The app-owned directory may already be partially removed. */ }
  tasks = await resetGuidedDemoState({
    demoRoot: root,
    worktreeContainer: guidedWorktreeContainer(root),
    tasks,
    ownedWorktreePaths: discoveredPaths,
    removeWorktree: async (worktreePath) => { try { await removeNexusWorktree(root, worktreePath) } catch { /* The safe directory cleanup below handles stale Git registrations. */ } },
    removeDirectory: async (directory) => { await fs.promises.rm(directory, { recursive: true, force: true }) }
  })
  saveTasks()
  const result = analyze(await ensureDemoRepository())
  await recoverTasks(result)
  return result
}
function startWatcher(root: string): void {
  watcher?.close()
  watcher = chokidar.watch(root, { ignored: /(^|[\\/])\.(git)|node_modules|dist/, ignoreInitial: true })
  watcher.on('all', () => {
    try { latestAnalysis = analyzeDirectory(root); mainWindow?.webContents.send('analysis:changed', latestAnalysis) } catch { /* retain last usable graph while a file is being saved */ }
  })
}
function analyze(root: string): AnalysisResult { latestAnalysis = analyzeDirectory(root); startWatcher(root); return latestAnalysis }
function validationCandidatesForWorktree(root: string, selected: ValidationCandidate[]): ValidationCandidate[] {
  const availableById = new Map(buildRepositoryReadiness(root, true).validationCandidates.map((candidate) => [candidate.id, candidate]))
  return selected.map((candidate) => ({ ...candidate, available: availableById.get(candidate.id)?.available ?? false }))
}
async function refreshProposalHealth(task: RefactorTask, processStatus: Extract<CodexRunStatus, 'completed' | 'failed' | 'cancelled'>): Promise<void> {
  if (!task.contract || !task.runbook) return
  appendRunbookEvent(task, 'validating', task.contract.kind === 'guided-audit-extraction' ? 'Running guided typecheck and registration smoke test.' : 'Running selected repository validation checks.')
  const review = await reviewWorktree(task.worktree.path, task.worktree.baseRef)
  const proposalAnalysis = analyzeDirectory(task.worktree.path)
  task.runbook.proposalValidation = recordValidation(task.contract.kind === 'guided-audit-extraction'
    ? await runGuidedValidation(task.worktree.path)
    : await runRepositoryValidation(task.worktree.path, validationCandidatesForWorktree(task.worktree.path, task.contract.validationCandidates ?? [])))
  task.runbook.proposalFingerprint = review.fingerprint
  const provisionalHealth = evaluateProposalHealth({ contract: task.contract, baseline: task.baselineAnalysis, proposal: proposalAnalysis, validation: task.runbook.proposalValidation, changedFiles: review.changedFiles, codexStatus: processStatus, validationCurrent: true, lastValidatedAt: task.runbook.proposalValidation.recordedAt })
  const finalStatus = resolveRunOutcome({ processStatus, log: task.runbook.log, changedFiles: review.changedFiles, selectedIssueResolved: provisionalHealth.selectedIssueResolved })
  task.runbook.status = finalStatus
  persistRefreshedEvidence(task, proposalAnalysis, review)
  const terminalEvent = terminalCodexEvent(finalStatus)
  appendRunbookEvent(task, terminalEvent.stage, terminalEvent.message)
  const health = task.runbook.health
  appendRunbookEvent(task, 'health-verdict', health?.state === 'ready' ? 'Proposal is ready for review.' : health?.reasons.join(' ') || 'Proposal needs review.')
}
async function startCodexRun(task: RefactorTask): Promise<RefactorTask> {
  if (!task.contract || !task.runbook || (task.contract.kind !== 'guided-audit-extraction' && task.contract.kind !== 'issue-driven-refactor')) throw new Error('This task does not have a direct Codex refactor contract.')
  if (runningTaskId) throw new Error('A Codex run is already in progress.')
  const availability = await detectCodexAvailability()
  if (!availability.available) throw new Error(availability.message)
  await preflightWorktree(task.worktree.path)
  appendRunbookEvent(task, 'preflight-ready', 'Proposal worktree is readable, writable, and attached to Git. Codex will use workspace-write sandboxing.')
  task.runbook.status = 'running'; runningTaskId = task.id
  appendRunbookEvent(task, 'codex-running', `Codex started${availability.version ? ` (${availability.version})` : ''}.`)
  const prompt = task.contract.kind === 'guided-audit-extraction' ? withGuidedSandboxValidationReminder(task.contract.prompt) : task.contract.prompt
  void codexExecutor.start({ cwd: task.worktree.path, prompt, onOutput: (message) => appendRunbookLog(task, message) }).then(async (result) => {
    task.runbook!.log = result.log
    if (shouldRefreshProposalAfterExit(result.status)) await refreshProposalHealth(task, result.status)
    saveTasks()
    notifyTask(task)
  }).catch((error) => {
    task.runbook!.status = 'failed'
    appendRunbookEvent(task, 'codex-failed', error instanceof Error ? error.message : String(error))
  }).finally(() => { runningTaskId = undefined })
  return task
}
function createWindow(): void {
  mainWindow = new BrowserWindow({ width: 1480, height: 920, minWidth: 1100, minHeight: 720, backgroundColor: '#0b1020', title: 'Nexus', webPreferences: { preload: path.join(__dirname, '../preload/index.js'), contextIsolation: true, sandbox: false } })
  if (process.env['ELECTRON_RENDERER_URL']) mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
}

app.whenReady().then(() => {
  tasks = loadTasks()
  ipcMain.handle('analysis:demo', async () => { const result = analyze(await ensureDemoRepository()); await recoverTasks(result); return result })
  ipcMain.handle('demo:reset', () => resetGuidedDemo())
  ipcMain.handle('analysis:folder', async () => {
    const selected = await dialog.showOpenDialog(mainWindow!, { title: 'Choose a repository', properties: ['openDirectory'] })
    if (selected.canceled || selected.filePaths.length === 0) return undefined
    const result = analyze(selected.filePaths[0]); await recoverTasks(result); return result
  })
  ipcMain.handle('analysis:refresh', (_event, root: string) => analyze(root))
  ipcMain.handle('analysis:intake', async (_event, root: string) => buildRepositoryIntake(root, await canCreateWorktree(root)))
  ipcMain.handle('analysis:readiness', async (_event, root: string) => buildRepositoryReadiness(root, await canCreateWorktree(root)))
  ipcMain.handle('handoff:build', (_event, selectedIds: string[]) => {
    if (!latestAnalysis) throw new Error('Analyze a folder before creating a handoff.')
    return buildHandoff(latestAnalysis, selectedIds)
  })
  ipcMain.handle('git:create-worktree', async (_event, taskId: string) => {
    if (!latestAnalysis) throw new Error('Analyze a Git repository before creating a worktree.')
    const worktree = await createIsolatedWorktree(latestAnalysis.root, taskId)
    const task: RefactorTask = { id: taskId, root: latestAnalysis.root, worktree, createdAt: new Date().toISOString(), baselineAnalysis: latestAnalysis }
    tasks = [task, ...activeTasks().filter((existing) => existing.id !== task.id)]; saveTasks()
    return task
  })
  ipcMain.handle('tasks:create-guided', async () => {
    if (!latestAnalysis || path.normalize(latestAnalysis.root) !== path.normalize(demoPath())) throw new Error('Open the guided sample before starting its Codex runbook.')
    const contract = createGuidedAuditContract(latestAnalysis)
    const taskId = `nexus-refactor-${Date.now().toString(36)}`
    const worktree = await createIsolatedWorktree(latestAnalysis.root, taskId)
    const baselineValidation = recordValidation(await runGuidedValidation(worktree.path))
    const task: RefactorTask = {
      id: taskId,
      root: latestAnalysis.root,
      worktree,
      createdAt: new Date().toISOString(),
      baselineAnalysis: latestAnalysis,
      contract,
      runbook: { status: 'ready', events: [], log: [], baselineValidation }
    }
    tasks = [task, ...activeTasks().filter((existing) => existing.id !== task.id)]; saveTasks()
    appendRunbookEvent(task, 'contract-ready', 'Guided audit extraction contract prepared.')
    appendRunbookEvent(task, 'worktree-ready', 'Isolated proposal worktree created.')
    return task
  })
  ipcMain.handle('tasks:create-issue-driven', async (_event, request: IssueDrivenTaskRequest) => {
    if (!latestAnalysis) throw new Error('Analyze a repository before preparing a direct Codex refactor.')
    const readiness = buildRepositoryReadiness(latestAnalysis.root, await canCreateWorktree(latestAnalysis.root))
    if (!readiness.directCodexAvailable) throw new Error(readiness.blockers.join(' '))
    const selectedIds = [...new Set(request.validationCandidateIds ?? [])]
    if (selectedIds.length > 2) throw new Error('Choose no more than two validation checks for a bounded proposal.')
    const candidatesById = new Map(readiness.validationCandidates.map((candidate) => [candidate.id, candidate]))
    const selectedCandidates = selectedIds.map((id) => candidatesById.get(id))
    if (selectedCandidates.some((candidate) => !candidate)) throw new Error('One of the selected validation checks is no longer available. Refresh repository intake and try again.')
    const contract = createIssueDrivenContract(latestAnalysis, request.issueId, request.desiredOutcome, request.optionalNewFile, selectedCandidates as ValidationCandidate[])
    const taskId = `nexus-refactor-${Date.now().toString(36)}`
    const worktree = await createIsolatedWorktree(latestAnalysis.root, taskId)
    const baselineValidation = recordValidation(await runRepositoryValidation(worktree.path, validationCandidatesForWorktree(worktree.path, contract.validationCandidates ?? [])))
    const task: RefactorTask = {
      id: taskId,
      root: latestAnalysis.root,
      worktree,
      createdAt: new Date().toISOString(),
      baselineAnalysis: latestAnalysis,
      contract,
      runbook: { status: 'ready', events: [], log: [], baselineValidation }
    }
    tasks = [task, ...activeTasks().filter((existing) => existing.id !== task.id)]; saveTasks()
    appendRunbookEvent(task, 'contract-ready', 'Issue-driven refactor contract prepared.')
    appendRunbookEvent(task, 'worktree-ready', 'Isolated proposal worktree created.')
    return task
  })
  ipcMain.handle('tasks:list', () => activeTasks())
  ipcMain.handle('codex:availability', () => detectCodexAvailability())
  ipcMain.handle('tasks:start-codex', async (_event, taskId: string) => {
    const task = activeTasks().find((candidate) => candidate.id === taskId)
    if (!task) throw new Error('This refactor task is no longer available.')
    return startCodexRun(task)
  })
  ipcMain.handle('tasks:cancel-codex', async (_event, taskId: string) => {
    if (runningTaskId !== taskId || !codexExecutor.cancel()) throw new Error('No Codex run is active for this task.')
    const task = activeTasks().find((candidate) => candidate.id === taskId)
    if (!task) throw new Error('This refactor task is no longer available.')
    return task
  })
  ipcMain.handle('tasks:review', async (_event, taskId: string) => {
    const task = activeTasks().find((candidate) => candidate.id === taskId)
    if (!task) throw new Error('This refactor task is no longer available. Choose a repository to recover active worktrees.')
    const review = await reviewWorktree(task.worktree.path, task.worktree.baseRef)
    const proposalAnalysis = analyzeDirectory(task.worktree.path)
    persistRefreshedEvidence(task, proposalAnalysis, review)
    return { task, review, proposalAnalysis, impact: compareAnalyses(task.baselineAnalysis, proposalAnalysis, review.changedFiles), signalStates: compareSignalDetails(task.baselineAnalysis.signals ?? buildSignalDetails(task.baselineAnalysis), proposalAnalysis.signals ?? buildSignalDetails(proposalAnalysis)), health: task.runbook?.health }
  })
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { watcher?.close(); if (process.platform !== 'darwin') app.quit() })
