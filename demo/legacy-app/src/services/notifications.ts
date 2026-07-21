import { formatAuditEvent } from '../shared/audit'

interface WelcomeUser { id: string; email: string }

export function sendWelcomeEmail(user: WelcomeUser): void {
  console.info(`welcome ${user.email}`)
  formatAuditEvent('notification.sent', user.id)
}
