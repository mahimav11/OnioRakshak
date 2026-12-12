// Session storage and cross-tab sync.
// "Remember this device" sessions live in localStorage (shared by every tab, survive a restart).
// Other sessions live in sessionStorage (this tab only, gone when the tab closes).
const SES = 'or_session'
const read = (s) => { try { const u = JSON.parse(s.getItem(SES)); return u?.token ? u : null } catch { return null } }

export const getSession = () => read(sessionStorage) || read(localStorage)

// Expiry in milliseconds. Uses the server's "exp"; older saved sessions fall back to the token itself.
export const expiresAt = (u) => {
  if (u?.exp) return u.exp * 1000
  try { return JSON.parse(atob(u.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp * 1000 } catch { return 0 }
}

const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('or_auth') : null
export const announce = (type) => { try { chan?.postMessage({ type }) } catch { /* ignore */ } }
// Calls f('logout' | 'login') when ANOTHER tab signs out or in. Returns an unsubscribe function.
export const onOtherTab = (f) => {
  const m = (e) => f(e.data?.type)
  const s = (e) => { if (e.key === SES) f(e.newValue ? 'login' : 'logout') }
  chan?.addEventListener('message', m); addEventListener('storage', s)
  return () => { chan?.removeEventListener('message', m); removeEventListener('storage', s) }
}

export const clearSession = () => { localStorage.removeItem(SES); sessionStorage.removeItem(SES) }
export const setSession = (u) => {
  clearSession()
  ;(u.remember === false ? sessionStorage : localStorage).setItem(SES, JSON.stringify(u))
}

// Shared "last activity" clock, so work in one tab keeps the other tabs from timing out.
const ACT = 'or_active'
export const touch = () => { try { localStorage.setItem(ACT, String(Date.now())) } catch { /* private mode */ } }
export const lastActive = () => Number(localStorage.getItem(ACT)) || 0