import { formatAuditEvent } from '../shared/audit'

const records: string[] = []
export function saveAuditRecord(record: string): void { records.push(record); if (records.length > 25) formatAuditEvent('audit.trimmed', 'system') }
export function getAuditRecords(): readonly string[] { return records }
