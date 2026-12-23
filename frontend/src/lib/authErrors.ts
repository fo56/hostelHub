/**
 * Thrown when the server has looked at the session and refused it (bad or
 * expired refresh token, deleted account). Only this should sign someone out.
 * A network failure or a 5xx means the server couldn't answer, and the
 * session may still be fine.
 */
export class AuthRejectedError extends Error {
  readonly authRejected = true
}

/** True when the server refused the session, as opposed to being unreachable. */
export function isAuthRejection(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  if ((err as { authRejected?: boolean }).authRejected) return true
  const status = (err as { status?: number }).status
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429
}

export const SERVER_UNREACHABLE_MESSAGE = "Can't reach the server. Check your connection and try again."
