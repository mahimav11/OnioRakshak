import { useCallback, useEffect, useRef, useState } from 'react'
import { BASE } from './api.js'

const OK_EVERY = 15_000                                   // check this often while everything is fine
const retryIn = (fails) => Math.min(5_000 * 2 ** (fails - 1), 30_000)   // 5 s, 10 s, 20 s, then every 30 s

// Watches the backend, database and ML service. Rechecks when the tab becomes visible or the network returns.
export function useConn() {
  const [c, setC] = useState({ api: null, db: null, ml: null, sms: '', ms: null, at: 0, next: 0 })
  const fails = useRef(0), timer = useRef(0), busy = useRef(false)

  const check = useCallback(async () => {
    if (busy.current) return
    busy.current = true; clearTimeout(timer.current)
    const t0 = performance.now()
    let r = { api: false, db: false, ml: false, sms: '' }
    try {
      const x = await fetch(`${BASE}/health/detail`, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
      if (x.ok) { const j = await x.json(); r = { api: true, db: !!j.db, ml: !!j.ml, sms: j.sms || '' } }
      else if (x.status === 404) {                         // older backend without /health/detail
        const y = await fetch(`${BASE}/health`, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
        r = { api: y.status < 500 || y.status === 503, db: y.ok, ml: null, sms: '' }
      }
    } catch { /* unreachable: leave everything false */ }
    busy.current = false
    fails.current = r.api ? 0 : fails.current + 1
    const delay = r.api ? OK_EVERY : retryIn(fails.current)
    setC({ ...r, ms: Math.round(performance.now() - t0), at: Date.now(), next: Date.now() + delay })
    timer.current = setTimeout(check, delay)
  }, [])

  useEffect(() => {
    check()
    const wake = () => { if (document.visibilityState === 'visible') check() }
    addEventListener('online', check); addEventListener('offline', check); document.addEventListener('visibilitychange', wake)
    return () => { clearTimeout(timer.current); removeEventListener('online', check); removeEventListener('offline', check); document.removeEventListener('visibilitychange', wake) }
  }, [check])

  const level = c.api === null ? null : !c.api ? 'down' : c.db === false || c.ml === false ? 'warn' : 'up'
  return { ...c, level, check }
}

const useTick = (on) => {
  const [n, setN] = useState(Date.now())
  useEffect(() => { if (!on) return; setN(Date.now()); const id = setInterval(() => setN(Date.now()), 1000); return () => clearInterval(id) }, [on])
  return n
}

// The small light in the header. Click it to see what is working.
export function ConnPill({ conn, t, w }) {
  const [open, setOpen] = useState(false), box = useRef()
  const now = useTick(open)
  useEffect(() => {
    if (!open) return
    const out = (e) => { if (!box.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc) }
  }, [open])
  const label = conn.level === null ? '' : conn.level === 'up' ? t.up : conn.level === 'warn' ? w('Some services are down') : t.down
  const row = (name, v) => (
    <li><i className={v === null ? 'u' : v ? 'ok' : 'bad'} /><span>{name}</span><b>{v === null ? w('Unknown') : v ? w('Working') : w('Down')}</b></li>
  )
  const sms = { twilio: 'Twilio', dev: w('Demo mode'), none: w('Not configured') }[conn.sms]
  return (
    <div className="conn" ref={box}>
      <button type="button" className={'status ' + (conn.level ?? '')} aria-expanded={open} aria-haspopup="true" title={label} onClick={() => setOpen(!open)}>
        <i />{label}
      </button>
      {open && (
        <div className="conn-pop" role="region" aria-label={w('Connection status')}>
          <h4>{w('Connection status')}</h4>
          <ul>
            {row(w('Backend server'), conn.api)}{row(w('Database'), conn.api ? conn.db : null)}{row(w('ML service'), conn.api ? conn.ml : null)}
            {sms && <li><i className="ok" /><span>{w('SMS codes')}</span><b>{sms}</b></li>}
          </ul>
          <p>{conn.ms != null && w('Response {n} ms', conn.ms)}{conn.at ? ' · ' + w('Checked {n}s ago', Math.max(0, Math.round((now - conn.at) / 1000))) : ''}</p>
          <button type="button" className="btn ghost sm" onClick={() => conn.check()}>{w('Check now')}</button>
        </div>
      )}
    </div>
  )
}

// Floating notice while the server cannot be reached, with a live countdown to the next try.
export function ConnBanner({ conn, w }) {
  const down = conn.level === 'down'
  const now = useTick(down)
  if (!down) return null
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false
  const s = Math.max(0, Math.ceil((conn.next - now) / 1000))
  return (
    <div className="offbar" role="alert">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" /></svg>
      <span>{offline ? w('You are offline. Check your internet connection.') : w('Cannot reach the server. Retrying in {n}s.', s)}</span>
      <button type="button" onClick={() => conn.check()}>{w('Retry now')}</button>
    </div>
  )
}