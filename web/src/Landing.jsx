import { Fragment, useState } from 'react'
import { Photo, Video } from './Brand.jsx'
import { tr } from './words.js'

// Onion-farming footage from Pexels (free licence): harvesting and loading onions in the field.
// Clips play as a cross-fading playlist; the photo underneath shows while loading or if a clip cannot play.
const V = (id) => `https://videos.pexels.com/video-files/${id}/${id}-hd_1920_1080_60fps.mp4`
const PLAY = {
  hero: [V(13457535), V(13457413), V(13457410)],
  day: [V(13457413), V(13457535), V(13457410)],
  cta: [V(13457535), V(13457413)],
}
// All verified onion photos from Pexels.
const PX = (id, w = 1000) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`
const IMG = { harvest: 37354232, field: 31677158, market: 22668491, cured: 10444827, workers: 37405768 }

const sample = (h) => ({ temp: 27 - 5 * Math.sin((Math.PI * h) / 12), hum: 52 + 14 * Math.sin((Math.PI * h) / 12), gas: 100 + 75 * Math.exp(-((h - 9) ** 2) / 3) })
const clock = (h) => { const m = Math.round(((18 + h) % 24) * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const ICONS = ['M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0z', 'M12 10C12 4 17 4 17 7s-3 3-5 3zM14 12c6 0 6 5 3 5s-3-3-3-5zM12 14c0 6-5 6-5 3s3-3 5-3zM10 12C4 12 4 7 7 7s3 3 3 5z', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', 'M4 18l5-6 4 3 7-9M16 6h4v4', 'M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15zM10 21h4', 'M9 3h6v11H9zM5 11a7 7 0 0 0 14 0M12 18v3']

export function Rings({ risk, tone = '' }) {
  return (
    <svg className={'rings' + (risk ? ' risk' : '') + (tone ? ' ' + tone : '')} viewBox="-100 -100 200 200" aria-hidden="true">
      {[88, 72, 57, 43, 30, 18, 8].map((r, i) => <circle key={r} r={r} className="ring" style={{ '--i': i }} />)}
      <circle r="3" className="core" />
    </svg>
  )
}

const Words = ({ text }) => text.split(' ').map((w, i) => <Fragment key={i}><span className="w"><span style={{ '--i': i }}>{w}</span></span>{' '}</Fragment>)
const Arrow = () => <svg viewBox="0 0 24 24" className="arr" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>

export default function Landing({ t, go, lang }) {
  const w = tr(lang)
  const [h, setH] = useState(0)
  const v = sample(h), risk = v.gas > 140
  const feats = [['price', 'priceD', 'f1', IMG.market], ['storage', 'storageD', 'f2', IMG.cured], ['chat', 'chatD', 'f3', IMG.harvest]]
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><i />{t.eye}</p>
          <h1><Words text={t.h1} /></h1>
          <p className="lede">{t.sub}</p>
          <div className="actions">
            <button className="btn solid" onClick={() => go('signup')}>{t.signup}<Arrow /></button>
            <a className="btn ghost" href="#night">{t.scrub}</a>
          </div>
          <ul className="trust">{[t.t1, t.t2, t.t3].map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
        <div className="hero-art">
          <div className="arch">
            <Video src={PLAY.hero} t={t} label="Farm workers harvesting onions">
              <Photo slot="hero" src={PX(IMG.harvest, 1100)} className="cover-img" />
            </Video>
          </div>
          <figure className="ph ph1"><Photo slot="hero2" src={PX(IMG.cured, 600)} className="cover-img" alt="" /></figure>
          <figure className="ph ph2"><Photo slot="hero3" src={PX(IMG.market, 600)} className="cover-img" alt="" /></figure>
        </div>
      </section>

      <section className="story">
        <div className="sec-head reveal"><div><h2>{w('From the field to the mandi')}</h2></div><p className="sec-p">{w('OnioRakshak looks after the weeks in between, when your onions sit in storage.')}</p></div>
        <div className="mosaic">
          {[['field', IMG.field, 'In the field'], ['cured', IMG.cured, 'Curing and grading'], ['workers', IMG.workers, 'Loading the chal'], ['market', IMG.market, 'At the mandi']].map(([k, id, cap]) => (
            <figure key={k} className={'mo mo-' + k + ' reveal'}><Photo slot={'story-' + k} src={PX(id, 1100)} className="cover-img" alt="" /><figcaption>{w(cap)}</figcaption></figure>
          ))}
        </div>
      </section>

      <section className="dayband">
        <div className="sec-head reveal">
          <div><p className="eyebrow"><i />{t.secDay}</p><h2>{t.dayH}</h2></div>
          <p className="sec-p">{t.dayP}</p>
        </div>
        <div className="dayscene reveal">
          <Video src={PLAY.day} t={t} label="Onions being harvested and loaded in the field">
            <Photo slot="day" src={PX(IMG.field, 1600)} className="cover-img" />
          </Video>
        </div>
      </section>

      <section className="band" id="night">
        <div className="band-in">
          <div className="reveal"><p className="eyebrow light"><i />{t.secNight}</p><h2>{t.nightH}</h2><p>{t.nightP}</p></div>
          <div className="panel night-panel reveal">
            <div className="clock">{clock(h)}</div>
            <p className="px-note" style={{ textAlign: 'center', margin: 0 }}>{tr(lang)('Illustration only, not live data.')}</p>
            <input type="range" min="0" max="12" step="0.25" value={h} style={{ '--p': `${(h / 12) * 100}%` }} onChange={(e) => setH(+e.target.value)} aria-label={t.scrub} aria-valuetext={clock(h)} />
            <div className="chips quick" role="group" aria-label={t.scrub}>{[0, 3, 6, 9, 12].map((x) => <button key={x} type="button" className={h === x ? 'on' : ''} aria-pressed={h === x} onClick={() => setH(x)}>{clock(x)}</button>)}</div>
            <div className="readout">
              <div><span>{t.temp}</span><b>{v.temp.toFixed(1)}°C</b></div><div><span>{t.hum}</span><b>{Math.round(v.hum)}%</b></div>
              <div className={risk ? 'hot' : ''}><span>{t.gas}</span><b>{Math.round(v.gas)}</b></div><div><span>{t.curtain}</span><b>{risk ? 60 : 40}%</b></div>
            </div>
            <div className={'verdict' + (risk ? ' hot' : '')}>{risk ? t.warn : t.ok}</div>
            <small>{t.sample}</small>
          </div>
        </div>
      </section>

      <section className="sand">
        <div className="sec-head reveal"><div><p className="eyebrow"><i />{t.secDo}</p><h2>{t.whatH}</h2></div></div>
        <div className="tiles">
          {t.wf.map(([title, d], i) => (
            <div key={i} className="tile6 reveal">
              <span className="num">{String(i + 1).padStart(2, '0')}</span>
              <span className="ico-wrap"><svg viewBox="0 0 24 24" className="ico"><path d={ICONS[i]} /></svg></span>
              <h3>{title}</h3><p>{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="feats photos">
        <div className="sec-head reveal"><div><p className="eyebrow"><i />{t.secPages}</p><h2>{t.featH}</h2></div></div>
        <div className="grid">
          {feats.map(([r, d, slot, id]) => (
            <button key={r} className="feat reveal" onClick={() => go(r)}>
              <span className="feat-frame"><Photo slot={slot} src={PX(id, 900)} className="feat-img" /></span>
              <span className="feat-row"><span><h3>{t[r]}</h3><p>{t[d]}</p></span><span className="orb sm" aria-hidden="true"><Arrow /></span></span>
            </button>
          ))}
        </div>
      </section>

      <section className="cta">
        <Video src={PLAY.cta} t={t} className="cover" label="Workers loading onions onto a cart">
          <Photo slot="band" src={PX(IMG.workers, 1600)} className="cover-img" />
        </Video>
        <div className="cta-in reveal">
          <h2>{t.ctaH}</h2><p>{t.ctaP}</p>
          <div className="actions"><button className="btn amber" onClick={() => go('signup')}>{t.signup}<Arrow /></button><button className="btn ghost light" onClick={() => go('storage')}>{t.open}</button></div>
        </div>
      </section>
    </>
  )
}