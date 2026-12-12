import { useSyncExternalStore } from 'react'

// Tiny toast store: call toast.success('Saved') from anywhere, no provider needed.
let list = [], nid = 0
const subs = new Set()
const emit = () => subs.forEach((f) => f())
const drop = (id) => { list = list.filter((x) => x.id !== id); emit() }

export function toast(msg, kind = 'info', ms = 4500) {
  if (!msg || list.some((x) => x.msg === msg && x.kind === kind)) return   // no duplicates stacking up
  const id = ++nid
  list = [...list.slice(-3), { id, msg, kind, ms }]
  emit()
  if (ms) setTimeout(() => drop(id), ms)
}
toast.success = (m, ms) => toast(m, 'success', ms)
toast.error = (m, ms = 7000) => toast(m, 'error', ms)
toast.info = (m, ms) => toast(m, 'info', ms)

const sub = (f) => { subs.add(f); return () => subs.delete(f) }
const snap = () => list

export function ToastHost({ dismiss = 'Dismiss' }) {
  const items = useSyncExternalStore(sub, snap)
  return (
    <div className="toasts" role="region" aria-label="Notifications">
      {items.map((x) => (
        <div key={x.id} className={'toast ' + x.kind} role={x.kind === 'error' ? 'alert' : 'status'} style={{ '--ms': x.ms + 'ms' }}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {x.kind === 'success' ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : x.kind === 'error' ? <path d="M12 7v6m0 4h.01" /> : <path d="M12 11v6m0-10h.01" />}
          </svg>
          <p>{x.msg}</p>
          <button onClick={() => drop(x.id)} aria-label={dismiss} title={dismiss}><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
          {x.ms > 0 && <i className="toast-bar" />}
        </div>
      ))}
    </div>
  )
}