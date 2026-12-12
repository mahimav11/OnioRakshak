import { useEffect, useRef, useState } from 'react'

export const Logo = ({ size = 40 }) => <img src="/logo-mark.png" height={size} alt="" className="logo-mark" />

export function Loading({ t }) {
  return (
    <div className="loading" role="status">
      <span className="spin"><i /><img src="/logo-mark.png" alt="" /></span>
      <span>{t.load}</span>
    </div>
  )
}

// Opening sequence: the mark resolves out of a soft blur inside a drawing ring, the wordmark rises from a mask,
// a hairline draws beneath, then the whole screen lifts away on a curved edge. Click or press any key to skip.
export function Splash({ gone, onSkip }) {
  useEffect(() => {
    if (gone) return
    const k = () => onSkip?.()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [gone, onSkip])
  return (
    <div className={'splash' + (gone ? ' gone' : '')} onClick={onSkip} aria-hidden={gone}>
      <div className="splash-in">
        <div className="s-mark">
          <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" /></svg>
          <img src="/logo-mark.png" alt="" />
        </div>
        <div className="s-word" aria-label="OnioRakshak"><span><b>Onio</b><em>Rakshak</em></span></div>
        <i className="s-line" />
      </div>
    </div>
  )
}

// Tries /images/<slot>.jpg (your own photo), then a remote HD fallback (1x + 2x), then a plain tint.
export function Photo({ slot, src, className = '', alt = '' }) {
  const [i, setI] = useState(0)
  const [ok, setOk] = useState(false)
  const list = [`/images/${slot}.jpg`, src]
  const big = typeof src === 'string' ? src.replace(/w=(\d+)/, (_, n) => 'w=' + n * 2) : ''
  return i < 2
    ? <img className={className + ' photo' + (ok ? ' ready' : '')} src={list[i]} srcSet={i === 1 && big !== src ? `${src} 1x, ${big} 2x` : undefined} alt={alt} loading="lazy" decoding="async"
        onLoad={() => setOk(true)} onError={() => { setOk(false); setI(i + 1) }} />
    : <div className={className + ' ph'} aria-hidden="true" />
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !!navigator.connection?.saveData

// Background video. `src` may be one URL or a playlist: two stacked <video> elements cross-fade from clip to clip
// so short stock clips feel like one continuous scene. Plays only while on screen, honours reduced-motion/data-saver,
// skips any clip that fails to load, and falls back to `children` (a photo) if nothing plays.
export function Video({ src, poster, className = '', label = '', t = {}, children }) {
  const list = [].concat(src)
  const refs = [useRef(), useRef()]
  const box = useRef()
  const st = useRef({ slot: 0, clip: 0, failed: new Set() })
  const [held, setHeld] = useState(calm)
  const [on, setOn] = useState(false)
  const [bad, setBad] = useState(false)
  const [seen, setSeen] = useState(true)
  const [front, setFront] = useState(0)

  const nextClip = (from) => { for (let k = 1; k <= list.length; k++) { const c = (from + k) % list.length; if (!st.current.failed.has(c)) return c } return -1 }
  const load = (slot, clip) => { const v = refs[slot].current; if (!v || clip < 0) return; v.dataset.clip = clip; v.src = list[clip]; v.load() }
  const play = (slot) => refs[slot].current?.play().catch(() => {})

  useEffect(() => {
    load(0, 0)
    if (list.length > 1) load(1, nextClip(0))
  }, []) // eslint-disable-line

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.1 })
    box.current && io.observe(box.current)
    return () => io.disconnect()
  }, [bad])

  useEffect(() => {
    const v = refs[st.current.slot].current
    if (!v) return
    if (seen && !held) play(st.current.slot); else v.pause()
  }, [seen, held, bad]) // eslint-disable-line

  const advance = () => {
    const s = st.current
    if (list.length === 1) { const v = refs[0].current; v.currentTime = 0; play(0); return }
    const c = nextClip(s.clip)
    if (c < 0) return setBad(true)
    const old = s.slot, nu = 1 - old
    const nv = refs[nu].current
    if (+nv.dataset.clip !== c) load(nu, c)
    nv.currentTime = 0; play(nu)
    s.slot = nu; s.clip = c; setFront(nu)
    setTimeout(() => { refs[old].current?.pause(); load(old, nextClip(c)) }, 1200)
  }
  const fail = (slot) => {
    const s = st.current, v = refs[slot].current
    s.failed.add(+v.dataset.clip)
    if (s.failed.size >= list.length) return setBad(true)
    const c = nextClip(+v.dataset.clip)
    load(slot, c)
    if (slot === s.slot) { s.clip = c; play(slot) }
  }

  if (bad) return <div className={'vid ' + className}><div className="vid-under">{children}</div></div>
  return (
    <div className={'vid ' + className + (on ? ' on' : '')} ref={box}>
      {children && <div className="vid-under">{children}</div>}
      {[0, 1].map((s) => (s === 1 && list.length === 1) ? null : (
        <video key={s} ref={refs[s]} muted playsInline preload="auto" loop={list.length === 1} poster={s === 0 ? poster : undefined}
          className={front === s ? 'front' : ''} aria-label={s === 0 ? label : undefined} aria-hidden={s === 0 && label ? undefined : true}
          onLoadedMetadata={(e) => { e.currentTarget.playbackRate = 0.9 }}
          onEnded={() => st.current.slot === s && advance()}
          onPlaying={() => s === st.current.slot && setOn(true)} onPause={() => s === st.current.slot && setOn(false)}
          onError={() => fail(s)} />
      ))}
      <button type="button" className="vctl" onClick={() => setHeld(!held)} aria-label={on ? (t.pause || 'Pause video') : (t.play || 'Play video')} aria-pressed={held}>
        {on ? <svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" /></svg> : <svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" /></svg>}
      </button>
    </div>
  )
}
