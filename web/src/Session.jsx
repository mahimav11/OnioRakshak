import { Component, useCallback, useEffect, useRef, useState } from 'react'
import { call } from './api.js'
import { expiresAt, getSession, setSession, touch, lastActive } from './auth.js'
import { toast } from './toast.jsx'

const IDLE_MS = (Number(import.meta.env.VITE_IDLE_MINUTES) || 15) * 60_000   // inactivity allowed before the warning
const WARN_S = 60                                                           // seconds the warning stays up
const EXPIRY_WARN_MS = 2 * 60_000                                           // warn this long before the token ends
const SILENT_RENEW_MS = 60 * 60_000                                         // active users are renewed quietly when under 1 hour is left

// Watches inactivity and token expiry while someone is signed in.
// Shows one dialog ("Stay signed in") and signs out when the countdown ends.
export function SessionGuard({ user, w, onSignOut, onRenew }) {
  const [left, setLeft] = useState(null)       // seconds remaining in the warning, or null when no warning
  const [why, setWhy] = useState('idle')
  const busy = useRef(false), stay = useRef(null), nextTry = useRef(0)

  const renew = useCallback(async (quiet) => {
    if (busy.current) return false
    busy.current = true
    try {
      const u = await call('/auth/refresh', {})
      const next = { ...getSession(), ...u }
      setSession(next); onRenew(next)
      if (!quiet) toast.success(w('Session renewed.'))
      return true
    } catch { return false } finally { busy.current = false }
  }, [onRenew, w])

  // Any real interaction counts as activity (shared across tabs). Throttled so it costs almost nothing.
  useEffect(() => {
    let t = 0
    const f = () => { const n = Date.now(); if (n - t > 4000) { t = n; touch() } }
    touch()
    const ev = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']
    ev.forEach((e) => addEventListener(e, f, { passive: true, capture: true }))
    return () => ev.forEach((e) => removeEventListener(e, f, { capture: true }))
  }, [])

  useEffect(() => {
    const tick = async () => {
      const s = getSession()
      if (!s) return
      const now = Date.now(), exp = expiresAt(s), idle = now - lastActive()
      const toExpiry = exp - now
      if (toExpiry <= 0) return onSignOut('expired')
      if (idle >= IDLE_MS + WARN_S * 1000) return onSignOut('idle')
      if (idle >= IDLE_MS) { setWhy('idle'); setLeft(Math.ceil((IDLE_MS + WARN_S * 1000 - idle) / 1000)); return }
      // Active user: renew quietly before the token runs short, so they are never interrupted.
      if (toExpiry < SILENT_RENEW_MS && now >= nextTry.current) {
        nextTry.current = now + 30_000                     // if the server is unreachable, retry every 30 s, not every second
        if (await renew(true)) { setLeft(null); return }
      }
      if (toExpiry <= EXPIRY_WARN_MS) { setWhy('expiry'); setLeft(Math.ceil(toExpiry / 1000)); return }
      setLeft(null)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [onSignOut, renew])

  useEffect(() => { if (left !== null) stay.current?.focus() }, [left === null]) // eslint-disable-line

  if (left === null) return null
  const total = why === 'idle' ? WARN_S : EXPIRY_WARN_MS / 1000
  const keep = async () => {
    touch()
    if (await renew(false)) setLeft(null)
    else if (why === 'idle') setLeft(null)       // renewal failed but the token is still valid: just resume
    else { toast.error(w('Could not renew the session. Please sign in again.')); onSignOut('expired') }
  }
  return (
    <div className="sg" role="alertdialog" aria-modal="true" aria-labelledby="sg-t" aria-describedby="sg-d">
      <div className="sg-card">
        <div className="sg-ring" style={{ '--p': Math.max(0, left) / total }}>
          <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="21" /><circle cx="24" cy="24" r="21" className="fg" pathLength="1" /></svg>
          <b aria-hidden="true">{left}</b>
        </div>
        <h2 id="sg-t">{w('Still there?')}</h2>
        <p id="sg-d" aria-live="polite">{why === 'idle' ? w('You will be signed out in {n}s because of inactivity.', left) : w('Your session ends in {n}s.', left)}</p>
        <div className="sg-act">
          <button ref={stay} className="btn solid" onClick={keep}>{w('Stay signed in')}</button>
          <button className="btn ghost" onClick={() => onSignOut('manual')}>{w('Sign out now')}</button>
        </div>
      </div>
    </div>
  )
}

// Stops one broken component from blanking the whole site.
export class ErrorBoundary extends Component {
  state = { err: null }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) { console.error('Page crashed:', err, info?.componentStack) }
  render() {
    if (!this.state.err) return this.props.children
    const w = this.props.w
    return (
      <section className="eb" role="alert">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l9 16H3zM12 10v4m0 3h.01" /></svg>
        <h2>{w('Something went wrong on this page.')}</h2>
        <p>{String(this.state.err?.message || this.state.err).slice(0, 160)}</p>
        <div className="sg-act">
          <button className="btn solid" onClick={() => this.setState({ err: null })}>{w('Try again')}</button>
          <button className="btn ghost" onClick={() => location.reload()}>{w('Reload page')}</button>
        </div>
      </section>
    )
  }
}