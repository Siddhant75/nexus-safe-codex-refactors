import fs from 'node:fs'
import type { RefactorTask } from '../shared/types'

export function loadTaskStore(filePath: string): RefactorTask[] {
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')) as RefactorTask[] } catch { return [] }
}

export function saveTaskStore(filePath: string, tasks: RefactorTask[]): void {
  fs.writeFileSync(filePath, JSON.stringify(tasks, null, 2), 'utf8')
}
