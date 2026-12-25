/**
 * Short-lived cache of GET responses, shared by every useApi caller.
 *
 * It holds one user's data, so it is cleared whenever the signed-in session
 * changes (login, logout, token refresh). Otherwise the next person on a
 * shared computer could see the previous user's pages.
 */
export const apiCache = new Map<string, { data: any; timestamp: number }>()

export const clearApiCache = () => apiCache.clear()
