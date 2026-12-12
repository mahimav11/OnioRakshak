import { useEffect, useRef, useState } from 'react'

const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// Counts up to a real value, and glides to each new value when live data changes.
// It only ever shows the value it is given; it never invents numbers.
export function Num({ value, dec = 0, fmt, ms = 800 }) {
  const ok = Number.isFinite(value)
  const [shown, setShown] = useState(() => (calm() || !ok ? value : 0))
  const [flash, setFlash] = useState(false)
  const cur = useRef(calm() || !ok ? value : 0), first = useRef(true)
  useEffect(() => {
    if (!ok) return
    if (calm()) { cur.current = value; setShown(value); return }
    const from = cur.current, t0 = performance.now(), dur = first.current ? ms : 450
    if (!first.current && from !== value) setFlash(true)
    first.current = false
    let raf
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3)
      cur.current = from + (value - from) * e; setShown(cur.current)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    const f = setTimeout(() => setFlash(false), 900)
    return () => { cancelAnimationFrame(raf); clearTimeout(f) }
  }, [value]) // eslint-disable-line
  if (!ok) return <>—</>
  return <span className={'num' + (flash ? ' flash' : '')}>{fmt ? fmt(shown) : Number(shown).toFixed(dec)}</span>
}

// Loading placeholders that match the real cards, so the page does not jump when data arrives.
export const SkCards = ({ n = 4 }) => (
  <div className="px-grid" aria-busy="true">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="px-card sk-card" style={{ '--i': i }}>
        <i className="sk sk-l w40" /><i className="sk sk-big" /><i className="sk sk-l w80" /><i className="sk sk-l w60" /><i className="sk sk-spark" />
      </div>
    ))}
  </div>
)
export const SkPrice = ({ label }) => (
  <div className="pr-grid" aria-busy="true">
    <div className="slip sk-slip"><i className="sk sk-l w60" /><i className="sk sk-l w80" /><i className="sk sk-l" /><i className="sk sk-l" /><i className="sk sk-l w80" /><i className="sk sk-l w60" /></div>
    <div className="panel"><i className="sk sk-chart" /><span className="sk-sr" role="status">{label}</span></div>
  </div>
)
