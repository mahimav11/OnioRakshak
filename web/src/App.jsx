import { useCallback, useEffect, useRef, useState } from 'react'
import { LANGS, T } from './i18n.js'
import Landing from './Landing.jsx'
import Dash from './Dash.jsx'
import Price from './Price.jsx'
import { tr } from './words.js'
import Chat, { ChatWidget } from './Chat.jsx'
import Auth from './Auth.jsx'
import { call } from './api.js'
import { getSession, setSession, clearSession, announce, onOtherTab } from './auth.js'
import { ToastHost, toast } from './toast.jsx'
import { SessionGuard, ErrorBoundary } from './Session.jsx'
import { useConn, ConnPill, ConnBanner } from './Conn.jsx'
import { Logo, Splash } from './Brand.jsx'
import { X, Y, Z } from './extras.js'

const API = import.meta.env.VITE_API_BASE ?? '/api'
const PAGES = ['storage', 'shelf', 'price']
const path = () => (location.hash.replace('#/', '') || 'home').split('?')[0]

export default function App() {
  const [lang, setLang] = useState(() => localStorage.getItem('lang') || 'en')
  const [route, setRoute] = useState(path())
  const conn = useConn()
  const [boot, setBoot] = useState(true)
  const [scrolled, setScrolled] = useState(false)
  const [user, setUser] = useState(getSession())
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const [notice, setNotice] = useState('')
  const prevUp = useRef(null)
  const w = tr(lang)
  const t = {  shelf: tr(lang)('Shelf life'), ...X.en, ...Y.en, ...Z.en, ...X[lang], ...Y[lang], ...Z[lang], ...T[lang] }

  useEffect(() => {
    const f = () => { setRoute(path()); window.scrollTo(0, 0) }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  useEffect(() => { localStorage.setItem('lang', lang); document.documentElement.lang = lang }, [lang])
  useEffect(() => { const id = setTimeout(() => setBoot(false), 2600); return () => clearTimeout(id) }, [])
  useEffect(() => { document.documentElement.classList.toggle('ready', !boot) }, [boot])
  useEffect(() => { document.title = (t[route] ? t[route] + ' · ' : '') + 'OnioRakshak' }, [route, lang]) // eslint-disable-line
  useEffect(() => { localStorage.setItem('theme', theme); document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => {   // tell the person when the server comes back after an outage
    if (prevUp.current === 'down' && conn.level && conn.level !== 'down') toast.success(w('Back online.'))
    if (conn.level) prevUp.current = conn.level
  }, [conn.level]) // eslint-disable-line

  useEffect(() => {
    const f = () => setScrolled(scrollY > 12)
    f(); addEventListener('scroll', f, { passive: true })
    return () => removeEventListener('scroll', f)
  }, [])
  // Gentle scroll-reveal: elements fade in once as they enter the viewport.
  useEffect(() => {
    const root = document.documentElement
    if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) { root.classList.remove('rv'); return }
    root.classList.add('rv')
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' })
    const id = setTimeout(() => document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el)), 60)
    return () => { clearTimeout(id); io.disconnect() }
  }, [route])

  // One place that ends a session. why: 'manual' | 'idle' | 'expired' | 'other-tab'.
  // The hash is left alone, so after signing in again the person lands back on the page they were using.
  const signOut = useCallback((why = 'manual') => {
    if (why === 'manual') call('/auth/logout', {}).catch(() => {})
    clearSession(); if (why !== 'other-tab') announce('logout')
    setUser(null)
    if (why === 'manual') { setNotice(''); location.hash = '#/'; toast.success(w('Signed out. See you soon.')) }
    else setNotice(why === 'idle' ? 'You were signed out after a period of inactivity.' : why === 'other-tab' ? 'You were signed out in another tab.' : 'Session expired. Please sign in again.')
  }, [lang]) // eslint-disable-line
  useEffect(() => {
    const exp = () => signOut('expired')
    addEventListener('or:expired', exp)
    const off = onOtherTab((type) => { if (type === 'logout') signOut('other-tab'); else if (type === 'login') setUser(getSession()) })
    return () => { removeEventListener('or:expired', exp); off() }
  }, [signOut])

  const go = (r) => { location.hash = r === 'home' ? '#/' : `#/${r}` }

  return (
    <>
      <Splash gone={!boot} onSkip={() => setBoot(false)} />
      <i key={route} className="rbar" aria-hidden="true" />
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>{t.skip}</a>
      <header className={'top' + (scrolled ? ' lifted' : '')}>
        <a className="brand" href="#/"><span className="tile"><Logo size={34} /></span>OnioRakshak</a>
        <nav aria-label="Main">
          {(user ? PAGES : []).map((p) => (
            <a key={p} href={`#/${p}`} className={route === p ? 'on' : ''} aria-current={route === p ? 'page' : undefined}>{t[p]}</a>
          ))}
        </nav>
        <div className="tools">
          <ConnPill conn={conn} t={t} w={w} />
          {user
            ? <span className="who">{user.name.split(' ')[0]}<button onClick={() => signOut('manual')}>{t.logout}</button></span>
            : <><a className="btn ghost sm" href="#/login">{t.login}</a><a className="btn solid sm" href="#/signup">{t.signup}</a></>}
          <button className="theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" title="Toggle theme">{theme === 'dark'
            ? <svg viewBox="0 0 24 24" className="ti"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            : <svg viewBox="0 0 24 24" className="ti"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" /></svg>}</button>
          <div className="lang" role="group" aria-label="Language">
            {LANGS.map(([c, n]) => (
              <button key={c} className={lang === c ? 'on' : ''} aria-pressed={lang === c} onClick={() => setLang(c)}>{n}</button>
            ))}
          </div>
        </div>
      </header>

      <ConnBanner conn={conn} w={w} />
      <main id="main" tabIndex={-1}>
        <ErrorBoundary key={route + lang} w={w}>
        {route === 'login' || route === 'signup' || (PAGES.includes(route) && !user)
          ? <Auth lang={lang} mode={route === 'signup' ? 'signup' : 'login'} go={go} notice={notice} onAuth={(u) => { setSession(u); announce('login'); setUser(u); setNotice(''); toast.success(w('Welcome back')); go(PAGES.includes(route) ? route : 'storage') }} />
          : route === 'price' ? <Price t={t} lang={lang} user={user} /> : PAGES.includes(route) ? <Dash page={route} user={user} lang={lang} /> : route === 'chat' ? <Chat t={t} lang={lang} /> : <Landing t={t} go={go} lang={lang} />}
        </ErrorBoundary>
      </main>
      <footer className="foot">
        <div className="foot-top">
          <a className="brand" href="#/"><span className="tile"><Logo size={34} /></span>OnioRakshak</a>
          <div className="foot-cols">
            <div><h4>{t.product}</h4>{PAGES.map((p) => <a key={p} href={`#/${p}`}>{t[p]}</a>)}</div>
            <div><h4>{t.account}</h4><a href="#/login">{t.login}</a><a href="#/signup">{t.signup}</a></div>
            <div className="about"><h4>{t.project}</h4><p>{t.foot}</p></div>
          </div>
        </div>
        <div className="wordmark" aria-hidden="true"><b>Onio</b>Rakshak</div>
      </footer>
      {user && <SessionGuard user={user} w={w} onSignOut={signOut} onRenew={setUser} />}
      <ToastHost dismiss={w('Dismiss')} />
      <button className={'totop' + (scrolled ? ' show' : '')} onClick={() => scrollTo({ top: 0 })} aria-label={t.top} title={t.top} tabIndex={scrolled ? 0 : -1}><svg viewBox="0 0 24 24"><path d="M6 14l6-6 6 6" /></svg></button>
      {!['chat', 'login', 'signup'].includes(route) && <ChatWidget t={t} lang={lang} />}
    </>
  )
}