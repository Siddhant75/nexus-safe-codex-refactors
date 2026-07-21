import { formatAuditEvent } from '../shared/audit'
import { sendWelcomeEmail } from '../services/notifications'

export interface User { id: string; email: string; displayName: string }

export function registerUser(email: string, displayName: string): User {
  const user = { id: `usr-${Date.now()}`, email, displayName }
  sendWelcomeEmail(user)
  formatAuditEvent('user.registered', user.id)
  return user
}
