import { tr } from './words.js'
import { call } from './api.js'
import { useEffect, useRef, useState } from 'react'
import { Photo, Video } from './Brand.jsx'

// Drop your own HD clip at public/media/login.mp4 and it plays first; the Pexels footage is the fallback.
const V = (id) => `https://videos.pexels.com/video-files/${id}/${id}-hd_1920_1080_60fps.mp4`
const CLIPS = ['/media/login.mp4', V(13457535), V(13457413), V(13457410)]
const BG = 'https://images.pexels.com/photos/37354232/pexels-photo-37354232.jpeg?auto=compress&cs=tinysrgb&w=1600'
const ICON = {
  farmer: 'M12 21V9m0 0c0-3 2-5 5-5 0 3-2 5-5 5zm0 4c0-3-2-5-5-5 0 3 2 5 5 5z',
  storage_owner: 'M3 20V9l9-5 9 5v11M3 20h18M9 20v-6h6v6',
  trader: 'M4 7h16M4 12h16M4 17h10M18 15l2 2 3-4',
}
const ROLES = [['farmer', 'Farmer', 'I grow and store onions'], ['storage_owner', 'Storage owner', 'I run the chal'], ['trader', 'Trader', 'I buy and sell']]

export default function Auth({ mode, go, onAuth, lang, notice }) {
  const w = tr(lang), box = useRef()
  const [phone, setPhone] = useState(''), [name, setName] = useState(''), [role, setRole] = useState('farmer')
  const [remember, setRemember] = useState(true)
  const [sent, setSent] = useState(null), [otp, setOtp] = useState(''), [msg, setMsg] = useState(''), [wait, setWait] = useState(0), [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  useEffect(() => { setSent(null); setOtp(''); setMsg('') }, [mode])
  useEffect(() => { if (!wait) return; const id = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(id) }, [wait])
  const fail = (e) => { setMsg(e.message.replace(/^\d+ /, '')); setBusy(false) }
  const send = () => { setBusy(true); call('/auth/otp', { phone, mode }).then((r) => { setSent(r); setOtp(''); setMsg(''); setWait(30); setBusy(false) }).catch(fail) }
  const submit = (e) => {
    e.preventDefault()
    if (busy) return
    if (sent) { setBusy(true); return call('/auth/verify', { phone, mode, name, role, code: otp, remember }).then(onAuth).catch(fail) }
    if (signup && !name.trim()) return setMsg('Enter your full name.')
    if (phone.length !== 10) return setMsg('Enter a 10-digit mobile number.')
    send()
  }
  return (
    <section className="ax">
      <aside className="ax-media">
        <Video src={CLIPS} className="cover" label=""><Photo slot="login" src={BG} className="ax-photo" alt="" /></Video>
        <div className="ax-shade" />
        <div className="ax-copy">
          <span className="ax-eyebrow">OnioRakshak</span>
          <h2>{w('Protect every quintal.')}</h2>
          <p>{w('Live storehouse monitoring, shelf-life insight and device control for onion growers.')}</p>
        </div>
      </aside>
      <div className="ax-pane">
        <form className="ax-card" onSubmit={submit} noValidate key={mode + !!sent}>
          <ol className="ax-steps" aria-hidden="true"><li className="on">{w('Details')}</li><li className={sent ? 'on' : ''}>{w('Verify')}</li></ol>
          <h1>{w(sent ? 'Enter your code' : signup ? 'Create your account' : 'Welcome back')}</h1>
          {notice && !sent && <p className="ax-note" role="status">{w(notice)}</p>}
          {!sent ? <>
            <p className="ax-sub">{w('We will text a one-time code to verify your number.')}</p>
            {signup && <label className="ax-f"><span>{w('Full name')}</span><input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>}
            <label className="ax-f"><span>{w('Mobile number')}</span>
              <div className="ax-tel"><b>+91</b><input inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} /></div>
            </label>
            <label className="ax-rem"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></i><span>{w('Keep me signed in on this device')}</span></label>
            {signup && <fieldset className="ax-roles"><legend>{w('Choose your role')}</legend>
              {ROLES.map(([v, n, d]) => (
                <button type="button" key={v} role="radio" aria-checked={role === v} onClick={() => setRole(v)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[v]} /></svg><b>{w(n)}</b><small>{w(d)}</small>
                </button>))}
            </fieldset>}
          </> : <>
            <p className="ax-sub">{w('We sent a code to +91 {n}', phone)}</p>
            {sent.demo_code && <p className="ax-demo">{w('Demo code')}: <b>{sent.demo_code}</b></p>}
            <div className="ax-otp" onClick={() => box.current?.focus()}>
              {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className={otp.length === i ? 'cur' : ''}>{otp[i] || ''}</span>)}
              <input ref={box} autoFocus aria-label={w('6-digit code')} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} />
            </div>
          </>}
          {msg && <p className="ax-err" role="alert">{w(msg)}</p>}
          <button className="btn solid ax-go" disabled={busy || (sent && otp.length < 6)}>{w(sent ? 'Verify and continue' : 'Send code')}</button>
          {sent && <p className="ax-row"><button type="button" className="link" disabled={wait > 0 || busy} onClick={send}>{w(wait ? 'Resend in {n}s' : 'Resend code', wait)}</button><button type="button" className="link" onClick={() => setSent(null)}>{w('Change number')}</button></p>}
          <p className="ax-row"><button type="button" className="link" onClick={() => go(signup ? 'login' : 'signup')}>{w(signup ? 'Have an account? Log in' : 'New here? Sign up')}</button></p>
        </form>
      </div>
    </section>
  )
}