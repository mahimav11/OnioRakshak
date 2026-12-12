import { useCallback, useEffect, useState } from 'react'
import { call } from './api.js'
import { tr } from './words.js'
import { Photo } from './Brand.jsx'
import { Num, SkCards } from './motion.jsx'
import { toast } from './toast.jsx'

const BG = 'https://images.pexels.com/photos/10444827/pexels-photo-10444827.jpeg?auto=compress&cs=tinysrgb&w=1800'
const ALERT = { HIGH_TEMP: 'High temperature in partition {n}', HIGH_GAS: 'High gas level in partition {n}', HIGH_HUM: 'High humidity in partition {n}' }
const STATUS = { PENDING: 'Pending', PROCESSING: 'Processing', EXECUTED: 'Executed', FAILED: 'Failed', EXPIRED: 'Expired' }
const clean = (e) => e.message.replace(/^\d+ /, '')

function ago(ts, w) {
  if (!ts) return w('No data yet')
  const s = Math.max(0, (Date.now() - new Date(ts)) / 1000)
  return s < 10 ? w('Just now') : s < 90 ? w('{n} s ago', Math.round(s)) : s < 5400 ? w('{n} min ago', Math.round(s / 60)) : w('{n} h ago', Math.round(s / 3600))
}
function Seg({ value, opts, onPick, disabled }) {
  return <div className="px-seg" role="radiogroup">{opts.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onPick(v)}>{l}</button>)}</div>
}
function Spark({ pts }) {
  if (!pts || pts.length < 2) return <div className="px-spark empty" />
  const ys = pts.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys) || 1, span = hi - lo || 1
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * 200},${38 - ((p[1] - lo) / span) * 34}`).join(' ')
  return <svg className="px-spark" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true"><polyline points={d} /></svg>
}
const FanIcon = ({ on }) => <svg className={'px-fan' + (on ? ' spin' : '')} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c0-4 1-8 4-8 2 0 3 2 2 4-1 2-3 3-6 4zm0 0c4 0 8 1 8 4 0 2-2 3-4 2-2-1-3-3-4-6zm0 0c0 4-1 8-4 8-2 0-3-2-2-4 1-2 3-3 6-4zm0 0c-4 0-8-1-8-4 0-2 2-3 4-2 2 1 3 3 4 6z" /></svg>

function Zone({ z, hist, can, run, cid, w }) {
  const [on, setOn] = useState(z.temp_on), [off, setOff] = useState(z.temp_off), [ok, setOk] = useState(false)
  useEffect(() => { setOn(z.temp_on); setOff(z.temp_off) }, [z.temp_on, z.temp_off])
  const has = z.temp != null, hot = has && z.temp >= z.temp_on
  return (
    <article className={'px-card px-zone' + (hot ? ' hot' : '')}>
      <header><h3>{w('Partition {n}', z.id)}</h3><span className={'px-dot ' + (z.online ? 'ok' : 'off')}>{z.online ? w('Device online') : has ? ago(z.seen, w) : w('No data yet')}</span></header>
      <div className="px-big">{has ? <><Num value={Number(z.temp)} dec={1} /><small>°C</small></> : '—'}</div>
      <dl className="px-kv">
        <div><dt>{w('Humidity')}</dt><dd>{has ? <><Num value={Number(z.hum)} />%</> : '—'}</dd></div>
        <div><dt>MQ135</dt><dd>{has ? <Num value={Number(z.gas)} /> : '—'}</dd></div>
        <div><dt>{w('Fan')}</dt><dd className="px-fanrow"><FanIcon on={z.fan} />{has ? w(z.fan ? 'On' : 'Off') : '—'}</dd></div>
      </dl>
      <div className="px-lbl">{w('Last 6 hours')}</div><Spark pts={hist} />
      {can && <div className="px-ctl">
        <Seg value={z.mode} opts={[['AUTO', w('Auto')], ['MANUAL', w('Manual')]]} onPick={(v) => run({ what: 'mode', id: z.id, value: v })} />
        {z.mode === 'MANUAL'
          ? <Seg value={z.fan ? 1 : 0} disabled={!z.online} opts={[[0, w('Turn fan off')], [1, w('Turn fan on')]]} onPick={(v) => run({ what: 'fan', id: z.id, value: v })} />
          : <div className="px-thr">
              <label>{w('Start fan at (°C)')}<input type="number" step="0.5" value={on} onChange={(e) => { setOn(e.target.value); setOk(false) }} /></label>
              <label>{w('Stop fan at (°C)')}<input type="number" step="0.5" value={off} onChange={(e) => { setOff(e.target.value); setOk(false) }} /></label>
              <button className="btn ghost" onClick={() => run({ what: 'threshold', id: z.id, value: { on: +on, off: +off } }).then((r) => setOk(!!r))}>{ok ? w('Saved') : w('Save thresholds')}</button>
            </div>}
      </div>}
    </article>
  )
}

function Curtain({ c, can, run, w }) {
  const pos = { OPEN: 'Curtain open', CLOSED: 'Curtain closed', UNKNOWN: 'Unknown' }[c.pos]
  const motor = { OPENING: 'Opening', CLOSING: 'Closing', STOPPED: 'Stopped' }[c.motor]
  return (
    <article className="px-card px-curtain">
      <header><h3>{w('Curtain')}</h3><span className={'px-dot ' + (c.online ? 'ok' : 'off')}>{c.seen ? ago(c.seen, w) : w('No data yet')}</span></header>
      <dl className="px-kv">
        <div><dt>{w('Position')}</dt><dd>{c.seen ? w(pos) : '—'}</dd></div>
        <div><dt>{w('Motor')}</dt><dd>{c.seen ? w(motor) : '—'}</dd></div>
        <div><dt>{w('Rain')}</dt><dd>{!c.seen || !c.rain_known ? w('Unknown') : w(c.rain ? 'Detected' : 'Clear')}</dd></div>
      </dl>
      {can && <div className="px-ctl">
        <Seg value={c.mode} opts={[['AUTO', w('Auto')], ['MANUAL', w('Manual')]]} onPick={(v) => run({ what: 'cmode', value: v })} />
        {c.mode === 'MANUAL' && <Seg value={c.pos} disabled={!c.online} opts={[['OPEN', w('Open curtain')], ['CLOSED', w('Close curtain')]]} onPick={(v) => run({ what: 'pos', value: v })} />}
      </div>}
    </article>
  )
}

function Team({ cid, w }) {
  const [phone, setPhone] = useState(''), [ctl, setCtl] = useState(false), [m, setM] = useState('')
  const add = (e) => { e.preventDefault(); call(`/chals/${cid}/members`, { phone, can_control: ctl }).then(() => { setM('Member added.'); setPhone(''); toast.success(w('Member added.')) }).catch((x) => setM(clean(x))) }
  return (
    <form className="px-card px-team" onSubmit={add}>
      <h3>{w('Add team member')}</h3>
      <div className="px-tel"><b>+91</b><input inputMode="numeric" maxLength={10} placeholder={w('Mobile number')} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
      <label className="px-chk"><input type="checkbox" checked={ctl} onChange={(e) => setCtl(e.target.checked)} />{w('Allow control')}</label>
      <button className="btn ghost" disabled={phone.length !== 10}>{w('Add')}</button>
      {m && <p className="px-note">{w(m)}</p>}
    </form>
  )
}

function Control({ cid, w, user }) {
  const [s, setS] = useState(null), [hist, setHist] = useState({}), [al, setAl] = useState([]), [err, setErr] = useState('')
  const tick = useCallback(() => {
    call(`/state?chal_id=${cid}`).then((r) => { setS(r); setErr('') }).catch((e) => setErr(clean(e)))
    call(`/alerts?chal_id=${cid}`).then(setAl).catch(() => {})
  }, [cid])
  useEffect(() => { setS(null); tick(); const id = setInterval(tick, 4000); return () => clearInterval(id) }, [tick])
  useEffect(() => { const h = () => call(`/history?chal_id=${cid}`).then(setHist).catch(() => {}); h(); const id = setInterval(h, 30000); return () => clearInterval(id) }, [cid])
  const run = (b) => call('/command', { chal_id: cid, ...b }).then((r) => { setS(r); setErr(''); toast.success(w(b.what === 'threshold' ? 'Thresholds saved.' : 'Command sent.')); return r }).catch((e) => { setErr(clean(e)); toast.error(w(clean(e))); return null })
  if (!s) return err ? <p className="px-note">{w(err)}</p> : <SkCards n={4} />
  const none = s.zones.every((z) => z.temp == null)
  return <>
    {err && <p className="px-err" role="alert">{w(err)}</p>}
    <div className={'px-status ' + (s.live ? 'ok' : 'off')}><span className="px-dot" />{s.live ? w('Device online') : w('Device offline')}{none && <em>{w('Waiting for the first reading from your device.')}</em>}</div>
    <section className="px-alerts"><h3>{w('Active alerts')}</h3>
      {al.length ? al.map((a) => <p key={a.id} className={'px-alert ' + a.severity}><b>{w(ALERT[a.alert_type] || a.title, a.partition_id)}</b><span>{ago(a.created_at, w)}</span></p>) : <p className="px-note">{w('No active alerts')}</p>}
    </section>
    {!s.live && !none && s.can_control && <p className="px-note">{w('Device is offline. A command expires after one minute.')}</p>}
    <div className="px-grid">{s.zones.map((z) => <Zone key={z.id} z={z} hist={hist[z.id]} can={s.can_control} run={run} cid={cid} w={w} />)}</div>
    <div className="px-grid two"><Curtain c={s.curtain} can={s.can_control} run={run} w={w} />
      <article className="px-card"><h3>{w('Recent commands')}</h3>
        {s.commands.length ? <table className="px-log"><tbody>{s.commands.map((c) => <tr key={c.id}><td>{c.device_type === 'FAN' ? w('Fan') + ' ' + c.partition_id : w('Curtain')}</td><td>{c.command}</td><td className={'st ' + c.status}>{w(STATUS[c.status])}</td><td>{ago(c.created_at, w)}</td></tr>)}</tbody></table> : <p className="px-note">—</p>}
      </article></div>
    {s.can_control && <Team cid={cid} w={w} />}
  </>
}

const blank = { partition_id: 1, batch_code: '', variety: '', harvest_date: '', initial_quantity_kg: '', purchase_price_per_kg: '', initial_quality_score: '', curing_score: '' }
function Shelf({ cid, w, can }) {
  const [rows, setRows] = useState(null), [f, setF] = useState(blank), [err, setErr] = useState('')
  const load = useCallback(() => call(`/batches?chal_id=${cid}`).then((r) => { setRows(r); setErr('') }).catch((e) => setErr(clean(e))), [cid])
  useEffect(() => { setRows(null); load(); const id = setInterval(load, 30000); return () => clearInterval(id) }, [load])
  const save = (e) => { e.preventDefault(); call('/batches', { chal_id: cid, ...f, partition_id: +f.partition_id, initial_quantity_kg: +f.initial_quantity_kg }).then(() => { setF(blank); load(); toast.success(w('Batch saved.')) }).catch((x) => setErr(clean(x))) }
  const rec = (id, sold, spoiled) => call(`/batches/${id}/record`, { sold_kg: +sold || 0, spoiled_kg: +spoiled || 0 }).then(() => { load(); toast.success(w('Batch updated.')) }).catch((x) => setErr(clean(x)))
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  return <>
    <p className="px-note">{w('Predictions come from the ML service. Nothing here is estimated by the website.')}</p>
    {err && <p className="px-err" role="alert">{w(err)}</p>}
    {can && <form className="px-card px-form" onSubmit={save}><h3>{w('Add a batch')}</h3>
      <label>{w('Partition')}<select value={f.partition_id} onChange={set('partition_id')}>{[1, 2, 3, 4].map((i) => <option key={i} value={i}>{i}</option>)}</select></label>
      <label>{w('Batch code')}<input required value={f.batch_code} onChange={set('batch_code')} /></label>
      <label>{w('Variety')}<input required value={f.variety} onChange={set('variety')} /></label>
      <label>{w('Quantity (kg)')}<input required type="number" min="1" value={f.initial_quantity_kg} onChange={set('initial_quantity_kg')} /></label>
      <label>{w('Harvest date')}<input type="date" value={f.harvest_date} onChange={set('harvest_date')} /></label>
      <label>{w('Purchase price per kg')}<input type="number" min="0" step="0.01" value={f.purchase_price_per_kg} onChange={set('purchase_price_per_kg')} /></label>
      <label>{w('Initial quality score (0-1)')}<input type="number" min="0" max="1" step="0.01" value={f.initial_quality_score} onChange={set('initial_quality_score')} /></label>
      <label>{w('Curing score (0-1)')}<input type="number" min="0" max="1" step="0.01" value={f.curing_score} onChange={set('curing_score')} /></label>
      <button className="btn solid">{w('Save batch')}</button></form>}
    {!rows && !err && <SkCards n={3} />}
    {rows && [1, 2, 3, 4].map((i) => { const list = rows.filter((b) => b.partition_id === i); return (
      <section key={i} className="px-sec"><h3>{w('Partition {n}', i)}</h3>
        {list.length ? <div className="px-grid">{list.map((b) => <Batch key={b.id} b={b} w={w} can={can} rec={rec} />)}</div> : <p className="px-note">{w('No batches in this partition.')}</p>}
      </section>) })}
  </>
}
function Batch({ b, w, can, rec }) {
  const p = b.prediction, [sold, setSold] = useState(''), [sp, setSp] = useState('')
  const lvl = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical' }[p?.risk_level]
  return (
    <article className="px-card px-batch">
      <header><h3>{b.batch_code}</h3>{p && lvl && <span className={'px-lvl ' + p.risk_level}>{w(lvl)}</span>}</header>
      <p className="px-sub">{b.variety} · {w('In store {n} kg', Number(b.current_quantity_kg).toLocaleString())}</p>
      {p ? <dl className="px-kv">
        <div><dt>{w('Remaining life')}</dt><dd>{w('{n} days left', Math.round(p.remaining_shelf_life_days))}</dd></div>
        {p.prediction_lower_days != null && <div><dt>{w('Range {n} days', `${Math.round(p.prediction_lower_days)}–${Math.round(p.prediction_upper_days)}`)}</dt><dd /></div>}
        {p.spoilage_risk_pct != null && <div><dt>{w('Spoilage risk {n}%', Math.round(p.spoilage_risk_pct))}</dt><dd /></div>}
        {p.recommended_sell_date && <div><dt>{w('Sell by {n}', p.recommended_sell_date)}</dt><dd /></div>}
        <div><dt>{w('Model')}</dt><dd>{p.model_version} · {p.data_source}</dd></div>
      </dl> : <p className="px-note">{w('No prediction yet. It appears when the ML service saves one for this batch.')}</p>}
      {can && <div className="px-rec"><small>{w('Record sale or loss')}</small>
        <input type="number" min="0" placeholder={w('Sold (kg)')} value={sold} onChange={(e) => setSold(e.target.value)} />
        <input type="number" min="0" placeholder={w('Spoiled (kg)')} value={sp} onChange={(e) => setSp(e.target.value)} />
        <button className="btn ghost" disabled={!sold && !sp} onClick={() => { rec(b.id, sold, sp); setSold(''); setSp('') }}>{w('Update')}</button></div>}
    </article>
  )
}

export default function Dash({ page, user, lang }) {
  const w = tr(lang)
  const [chals, setChals] = useState(null), [cid, setCid] = useState(localStorage.getItem('or_chal') || ''), [err, setErr] = useState('')
  const [form, setForm] = useState({ name: '', location: '' })
  const pick = (id) => { setCid(id); localStorage.setItem('or_chal', id) }
  const load = useCallback(() => call('/chals').then((r) => { setChals(r); setCid((c) => { const id = r.find((x) => x.id === c) ? c : r[0]?.id || ''; localStorage.setItem('or_chal', id); return id }) }).catch((e) => setErr(clean(e))), [])
  useEffect(() => { load() }, [load])
  const create = (e) => { e.preventDefault(); call('/chals', form).then((c) => { setForm({ name: '', location: '' }); load().then(() => pick(c.id)); toast.success(w('Storehouse created.')) }).catch((x) => setErr(clean(x))) }
  const mine = chals?.find((c) => c.id === cid)
  const canEdit = user?.role !== 'trader'
  return (
    <main className="px">
      <section className="px-hero">
        <Photo slot="control" src={BG} className="px-hero-img" alt="" /><div className="px-hero-shade" />
        <div className="px-hero-in">
          <span className="px-eyebrow">{w(page === 'shelf' ? 'Shelf life by partition' : 'Control room')}</span>
          <h1>{mine ? mine.name : w('Control room')}</h1>
          <p>{w('Live data straight from your devices. Nothing on this page is simulated.')}</p>
          {chals?.length > 0 && <label className="px-pick">{w('Storehouse')}<select value={cid} onChange={(e) => pick(e.target.value)}>{chals.map((c) => <option key={c.id} value={c.id}>{c.name}{c.location ? ` · ${c.location}` : ''}</option>)}</select></label>}
        </div>
      </section>
      <div className="px-body">
        {err && <p className="px-err" role="alert">{w(err)}</p>}
        {!chals && !err && <SkCards n={2} />}
        {chals && !chals.length && (canEdit
          ? <form className="px-card px-form" onSubmit={create}><h3>{w('Create your storehouse')}</h3>
              <label>{w('Storehouse name')}<input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label>{w('Location')}<input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></label>
              <button className="btn solid">{w('Create')}</button></form>
          : <p className="px-note">{w('You are not part of any storehouse yet. Ask an owner to add your mobile number.')}</p>)}
        {cid && (page === 'shelf' ? <Shelf key={cid} cid={cid} w={w} can={canEdit} /> : <Control key={cid} cid={cid} w={w} user={user} />)}
      </div>
    </main>
  )
}