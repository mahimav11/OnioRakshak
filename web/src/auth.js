const SES = 'or_session'
export const getSession = () => { try { return JSON.parse(localStorage.getItem(SES))?.token ? JSON.parse(localStorage.getItem(SES)) : null } catch { return null } }
export const setSession = (u) => localStorage.setItem(SES, JSON.stringify(u))
export const clearSession = () => localStorage.removeItem(SES)
