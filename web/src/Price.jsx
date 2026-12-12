import { useEffect, useMemo, useState } from 'react'
import { call, EP, useMeta } from './api.js'
import { Num, SkPrice } from './motion.jsx'
import { Stepper } from './ui.jsx'

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const fmt = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k])
const pct = (n) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`

function Chart({ hist, fc, today, peak, low, cur, setHv, pin, setPin, label, t, fd }) {
  const all = [...hist, ...fc]
  if (all.length < 2) return null
  const vs = all.map((p) => p.price), lo = Math.min(...vs), hi = Math.max(...vs)
  const W = 760, H = 380, P = 46, n = all.length, h = hist.length
  const hw = (W - 2 * P) * (h > 1 && fc.length ? 0.6 : 1)
  const x = (i) => (i < h ? P + (h > 1 ? (i * hw) / (h - 1) : 0) : P + hw + ((i - h + 1) * (W - 2 * P - hw)) / (fc.length || 1))
  const y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - 2 * P - 18)
  const path = (pts, off) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i + off)},${y(p.price)}`).join('')
  const join = h ? `M${x(h - 1)},${y(hist[h - 1].price)}` + fc.map((p, i) => `L${x(h + i)},${y(p.price)}`).join('') : ''
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    let b = 0
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - px) < Math.abs(x(b) - px)) b = i
    return b
  }
  const key = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -n, End: n }[e.key]
    if (step) { e.preventDefault(); setPin(null); setHv(Math.max(0, Math.min(n - 1, (cur ?? n - 1) + step))) }
    else if (e.key === 'Escape') { setPin(null); setHv(null) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPin(pin == null ? (cur ?? n - 1) : null) }
  }
  const p = cur != null ? all[cur] : null
  const txt = p ? `${fd(p.date)} · ₹${inr.format(p.price)}${cur >= h ? ` (${t.fc})` : ''}` : ''
  const right = p && x(cur) > W / 2
  const tw = txt.length * 7.2 + 22
  const mark = (i, text, above) => i == null ? null : (
    <g className="mk"><circle cx={x(h + i)} cy={y(fc[i].price)} r="4.5" /><text x={x(h + i)} y={y(fc[i].price) + (above ? -11 : 19)} textAnchor="middle">{text}</text></g>
  )
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" tabIndex={0} aria-label={`${label}. ${t.pin}`}
      onPointerMove={(e) => pin == null && setHv(at(e))} onPointerLeave={() => pin == null && setHv(null)} onPointerDown={(e) => { if (e.pointerType !== 'mouse') setHv(at(e)) }}
      onClick={(e) => { const i = at(e); setPin(pin === i ? null : i); setHv(i) }} onKeyDown={key} onBlur={() => { if (pin == null) setHv(null) }}>
      <defs><clipPath id="rv"><rect className="rv-rect" x="0" y="0" width={W} height={H} /></clipPath><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: 'var(--c1)' }} stopOpacity=".2" /><stop offset="1" style={{ stopColor: 'var(--c1)' }} stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map((i) => { const v = lo + ((hi - lo) * i) / 3; return <g key={i}><line x1={P} x2={W - P} y1={y(v)} y2={y(v)} className="grid-l" /><text x={P - 8} y={y(v) + 4} textAnchor="end">{inr.format(v)}</text></g> })}
      {h > 0 && <rect x={x(h - 1)} y={10} width={W - P - x(h - 1)} height={H - P - 10} className="fc-zone" />}
      {h > 0 && <g><line x1={P} x2={W - P} y1={y(today)} y2={y(today)} className="today-l" /><text x={P + 4} y={y(today) - 6} className="today-t">{t.today} ₹{inr.format(today)}</text></g>}
      <g clipPath="url(#rv)"><path d={`${path(hist, 0)}L${x(h - 1)},${H - P}L${x(0)},${H - P}Z`} fill="url(#ga)" />
      <path d={path(hist, 0)} className="l-hist" /><path d={join} className="l-fc" /></g>
      {mark(peak, t.peakTag, true)}{low !== peak && mark(low, t.lowTag, false)}
      <text x={P} y={H - 14}>{fd(all[0].date)}</text><text x={W - P} y={H - 14} textAnchor="end">{fd(all.at(-1).date)}</text>
      {p && <g><line x1={x(cur)} x2={x(cur)} y1={10} y2={H - P} className="cross" /><circle cx={x(cur)} cy={y(p.price)} r="5.5" className={(cur >= h ? 'dot-fc' : 'dot-h') + (pin != null ? ' pinned' : '')} />
        <rect x={right ? x(cur) - 12 - tw : x(cur) + 12} y={8} width={tw} height={26} rx="8" className="tipbox" />
        <text x={right ? x(cur) - 12 - tw / 2 : x(cur) + 12 + tw / 2} y={26} textAnchor="middle" className="tip">{txt}</text></g>}
    </svg>
  )
}

export default function Price({ t, lang = 'en', user }) {
  const { meta, err: metaErr } = useMeta()
  const [market, setMarket] = useState('')
  const [variety, setVariety] = useState('')
  const [days, setDays] = useState(14)
  const [win, setWin] = useState(90)
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [hv, setHv] = useState(null)
  const [pin, setPin] = useState(null)
  const [qty, setQty] = useState(() => (+user?.qty > 0 ? Math.min(Math.round(+user.qty), 5000) : 10))
  const markets = meta?.price.markets ?? {}
  const maxDays = meta?.price.max_days_ahead ?? 30
  const fd = (s) => { const x = new Date(`${s}T00:00:00`); return Number.isNaN(+x) ? s : x.toLocaleDateString(lang, { day: 'numeric', month: 'short' }) }

  useEffect(() => { if (meta && !market) { const m = Object.keys(markets).find((k) => k.startsWith('Lasalgaon')) ?? Object.keys(markets)[0]; setMarket(m); setVariety(markets[m][0]) } }, [meta])
  useEffect(() => {
    if (!market || !variety) return
    const id = setTimeout(() => {
      setErr(''); setPin(null); setHv(null); setBusy(true)
      call(EP.price, { market, variety, days_ahead: days }).then(setD).catch((e) => { setD(null); setErr(e.message) }).finally(() => setBusy(false))
    }, 250)
    return () => clearTimeout(id)
  }, [market, variety, days])

  const onMarket = (m) => { setMarket(m); if (!markets[m].includes(variety)) setVariety(markets[m][0]) }
  const trendLbl = { rising: t.rising, falling: t.falling, steady: t.steady }

  const info = useMemo(() => {
    if (!d || !d.forecast.length) return null
    const fc = d.forecast, hist = d.history.slice(-win), today = d.last_price
    const pk = fc.reduce((b, p, i) => (p.price > fc[b].price ? i : b), 0), lw = fc.reduce((b, p, i) => (p.price < fc[b].price ? i : b), 0)
    const gain = ((fc[pk].price - today) / today) * 100
    const hs = hist.map((p) => p.price), lo = Math.min(...hs, today), hi = Math.max(...hs, today)
    return { fc, hist, today, pk: gain >= 1 ? pk : null, lw: fc[lw].price < today * 0.99 ? lw : null, gain, lo, hi, place: ((today - lo) / ((hi - lo) || 1)) * 100 }
  }, [d, win])

  const up = d && d.change_pct >= 0
  const h = info?.hist.length ?? 0
  const cur = pin ?? hv
  const sel = cur != null && cur >= h ? cur - h : null
  useEffect(() => { if (pin != null && pin >= h) document.getElementById(`fd-${pin - h}`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }, [pin]) // eslint-disable-line
  const pickDay = (i) => { setPin(pin === h + i ? null : h + i); setHv(h + i) }
  const last = d?.forecast.at(-1)
  const best = info ? info.fc[info.pk ?? info.fc.length - 1] : null
  const df = info ? qty * (best.price - info.today) : 0

  return (
    <section className="page wide pr">
      <h1>{t.price}</h1>
      {(metaErr || err) && <p className="note err">{t.problem}: {metaErr || err}</p>}

      <div className="panel pbar">
        <label>{t.market}<select value={market} onChange={(e) => onMarket(e.target.value)}>{Object.keys(markets).map((m) => <option key={m}>{m}</option>)}</select></label>
        <label>{t.variety}<select value={variety} onChange={(e) => setVariety(e.target.value)}>{(markets[market] ?? []).map((m) => <option key={m}>{m}</option>)}</select></label>
        <div className="bar-g"><span>{t.days}</span>
          <div className="segm" role="group" aria-label={t.days}>{[7, 14, 30].filter((x) => x <= maxDays).map((x) => <button key={x} type="button" className={days === x ? 'on' : ''} aria-pressed={days === x} onClick={() => setDays(x)}>{x}{t.dUnit}</button>)}</div></div>
        <div className="bar-g"><span>{t.range}</span>
          <div className="segm" role="group" aria-label={t.range}>{[30, 60, 90].map((x) => <button key={x} type="button" className={win === x ? 'on' : ''} aria-pressed={win === x} onClick={() => setWin(x)}>{x}{t.dUnit}</button>)}</div></div>
      </div>

      {!d && !err && <SkPrice label={t.load} />}
      {d && info && <>
        <div className={'pr-grid' + (busy ? ' busy' : '')}>
          <article className="slip" aria-label={`${market} ${variety}`}>
            <header><b>{market}</b><span>{variety}</span><small>{t.upto} {fd(d.last_data_date)}</small></header>
            <dl>
              <div><dt>{t.latest}</dt><dd><Num value={d.last_price} fmt={(n) => '₹' + inr.format(n)} /></dd></div>
              <div><dt>{t.in} {days} {t.dayUnit}</dt><dd className={up ? 'up' : 'dn'}><Num value={last?.price ?? 0} fmt={(n) => '₹' + inr.format(n)} /></dd></div>
              <div><dt>{t.change}</dt><dd className={up ? 'up' : 'dn'}><Num value={d.change_pct} fmt={pct} /></dd></div>
              <div><dt>{t.trend}</dt><dd>{trendLbl[d.trend] ?? d.trend}</dd></div>
            </dl>
            <div className="advice">
              <b>{t.pPeak}</b>
              <p>{info.pk !== null ? fmt(t.peakUp, { d: fd(info.fc[info.pk].date), p: inr.format(info.fc[info.pk].price), c: info.gain.toFixed(1) }) : t.peakNow}</p>
            </div>
            <div className="place" role="img" aria-label={`${fmt(t.pos, { n: win })}: ${Math.round(info.place)}%`}>
              <span>{fmt(t.pos, { n: win })}</span>
              <div><i style={{ left: `${info.place}%` }} /></div>
              <small><em>{t.posLo} ₹{inr.format(info.lo)}</em><em>{t.posHi} ₹{inr.format(info.hi)}</em></small>
            </div>
            <footer>{t.unit} · {t.pDisc}{d.note ? ` ${d.note}` : ''}</footer>
          </article>

          <div className="panel chart-panel">
            <Chart key={`${market}|${variety}|${days}`} hist={info.hist} fc={info.fc} today={info.today} peak={info.pk} low={info.lw} cur={cur} setHv={setHv} pin={pin} setPin={setPin} label={t.fc} t={t} fd={fd} />
            <div className="legend"><i className="k-h" />{t.hist}<i className="k-f" />{t.fc}<small>{t.pin}</small></div>
          </div>
        </div>

        <div className="panel days">
          <div className="card-h"><h3>{t.pDay}</h3><small>{sel === null ? t.pickDay : ''}</small></div>
          <div className="strip" role="group" aria-label={t.pDay}>
            {info.fc.map((p, i) => {
              const c = ((p.price - info.today) / info.today) * 100
              return (
                <button key={p.date} id={`fd-${i}`} type="button" style={{ '--i': i }} className={'dtile' + (sel === i ? ' on' : '') + (i === info.pk ? ' peak' : '')} aria-pressed={sel === i && pin != null}
                  onClick={() => pickDay(i)} onMouseEnter={() => pin == null && setHv(h + i)} onMouseLeave={() => pin == null && setHv(null)} onFocus={() => pin == null && setHv(h + i)}>
                  <span>{fd(p.date)}</span><b>₹{inr.format(p.price)}</b><em className={c >= 0 ? 'up' : 'dn'}>{pct(c)}</em>
                  {i === info.pk ? <u>{t.peakTag}</u> : i === info.lw ? <u className="lw">{t.lowTag}</u> : null}
                </button>
              )
            })}
          </div>
        </div>

        <div className="panel stock">
          <div className="card-h"><h3>{t.stock}</h3></div>
          <div className="stock-in">
            <Stepper track={false} label={t.qty} value={qty} min={1} max={5000} step={qty >= 100 ? 10 : 1} onChange={(x) => setQty(Math.round(x))} />
            <div className="stock-out">
              <div><span>{t.worthNow}</span><b><Num value={qty * info.today} fmt={(n) => '₹' + inr.format(n)} /></b></div>
              <div><span>{t.worthPeak} · {fd(best.date)}</span><b><Num value={qty * best.price} fmt={(n) => '₹' + inr.format(n)} /></b></div>
              <div><span>{t.diff}</span><b className={df >= 0 ? 'up' : 'dn'}><Num value={df} fmt={(n) => `${n >= 0 ? '+' : '−'}₹${inr.format(Math.abs(n))}`} /></b></div>
            </div>
          </div>
        </div>
      </>}
    </section>
  )
}