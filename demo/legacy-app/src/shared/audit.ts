import { saveAuditRecord } from '../storage/audit-store'

export function formatAuditEvent(event: string, subjectId: string): string {
  const record = `[${new Date().toISOString()}] ${event} ${subjectId}`
  saveAuditRecord(record)
  return record
}
