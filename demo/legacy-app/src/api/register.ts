import { registerUser } from '../domain/user'

export function handleRegister(email: string, displayName: string) {
  return registerUser(email, displayName)
}
