import { contextBridge, ipcRenderer } from 'electron'
import type { AnalysisResult, CodexAvailability, HandoffPackage, IssueDrivenTaskRequest, RefactorTask, RepositoryIntake, RepositoryReadiness, TaskReview } from '../shared/types'

contextBridge.exposeInMainWorld('nexus', {
  analyzeDemo: (): Promise<AnalysisResult> => ipcRenderer.invoke('analysis:demo'),
  resetDemo: (): Promise<AnalysisResult | undefined> => ipcRenderer.invoke('demo:reset'),
  chooseFolder: (): Promise<AnalysisResult | undefined> => ipcRenderer.invoke('analysis:folder'),
  refresh: (root: string): Promise<AnalysisResult> => ipcRenderer.invoke('analysis:refresh', root),
  getIntake: (root: string): Promise<RepositoryIntake> => ipcRenderer.invoke('analysis:intake', root),
  getReadiness: (root: string): Promise<RepositoryReadiness> => ipcRenderer.invoke('analysis:readiness', root),
  buildHandoff: (selectedIds: string[]): Promise<HandoffPackage> => ipcRenderer.invoke('handoff:build', selectedIds),
  createWorktree: (taskId: string): Promise<RefactorTask> => ipcRenderer.invoke('git:create-worktree', taskId),
  createGuidedTask: (): Promise<RefactorTask> => ipcRenderer.invoke('tasks:create-guided'),
  createIssueDrivenTask: (request: IssueDrivenTaskRequest): Promise<RefactorTask> => ipcRenderer.invoke('tasks:create-issue-driven', request),
  listTasks: (): Promise<RefactorTask[]> => ipcRenderer.invoke('tasks:list'),
  reviewTask: (taskId: string): Promise<TaskReview> => ipcRenderer.invoke('tasks:review', taskId),
  codexAvailability: (): Promise<CodexAvailability> => ipcRenderer.invoke('codex:availability'),
  startCodex: (taskId: string): Promise<RefactorTask> => ipcRenderer.invoke('tasks:start-codex', taskId),
  cancelCodex: (taskId: string): Promise<RefactorTask> => ipcRenderer.invoke('tasks:cancel-codex', taskId),
  onAnalysisChanged: (callback: (analysis: AnalysisResult) => void): (() => void) => { const listener = (_event: Electron.IpcRendererEvent, analysis: AnalysisResult) => callback(analysis); ipcRenderer.on('analysis:changed', listener); return () => ipcRenderer.removeListener('analysis:changed', listener) },
  onTaskChanged: (callback: (task: RefactorTask) => void): (() => void) => { const listener = (_event: Electron.IpcRendererEvent, task: RefactorTask) => callback(task); ipcRenderer.on('tasks:changed', listener); return () => ipcRenderer.removeListener('tasks:changed', listener) }
})
