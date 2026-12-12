// A cross-section of a real onion chaal: stacked crates, ventilation slats, a sensor node on
// the ceiling, and an airflow path. This is the hero visual, so it needs to be accurate.

// A calibrated gauge: arc + tick marks + a needle. Used in the storage result panel.
// An onion cross-section that visualises remaining shelf life.
// Each ellipse is a "layer" of the onion; layers dim as stock ages.
export function OnionGauge({ daysLeft = 60, maxDays = 120, label = 'days left' }) {
  const pct = Math.max(0, Math.min(1, daysLeft / maxDays))
  const layers = [
    { rx: 92, ry: 78, threshold: 0.15 },
    { rx: 74, ry: 62, threshold: 0.35 },
    { rx: 56, ry: 47, threshold: 0.55 },
    { rx: 38, ry: 32, threshold: 0.75 },
    { rx: 20, ry: 17, threshold: 0.92 },
  ]
  const active = (i) => pct >= layers[i].threshold
  return (
    <svg className="onion-gauge" viewBox="0 0 200 200" role="img" aria-label={`${daysLeft} ${label}`}>
      <defs>
        <radialGradient id="og-glow">
          <stop offset="0" stopColor="var(--leaf)" stopOpacity=".18" />
          <stop offset="1" stopColor="var(--leaf)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill="url(#og-glow)" />
      {layers.map((l, i) => (
        <ellipse
          key={i}
          cx="100" cy="100"
          rx={l.rx} ry={l.ry}
          className={'og-layer' + (active(i) ? ' on' : '')}
          style={{ '--i': i }}
        />
      ))}
      <path d="M100 6 q4 -3 6 2 q-4 3 -6 -2z" className="og-sprout" opacity={pct > 0.6 ? 1 : 0.25} />
      <text x="100" y="98" textAnchor="middle" className="og-count">{daysLeft}</text>
      <text x="100" y="122" textAnchor="middle" className="og-label">{label}</text>
    </svg>
  )
}

export function ChaalCrossSection({ h = 0, risk = false }) {
  const temp = 27 - 5 * Math.sin((Math.PI * h) / 12)
  const hum = 52 + 14 * Math.sin((Math.PI * h) / 12)
  const gas = 100 + 75 * Math.exp(-((h - 9) ** 2) / 3)
  return (
    <svg className="scene chaal" viewBox="0 0 480 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3B2A22" /><stop offset="1" stopColor="#241610" />
        </linearGradient>
        <linearGradient id="onion" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#B8466A" /><stop offset="1" stopColor="#7A2A44" />
        </linearGradient>
        <radialGradient id="lamp"><stop offset="0" stopColor="#F0D56A" stopOpacity=".55" /><stop offset="1" stopColor="#F0D56A" stopOpacity="0" /></radialGradient>
      </defs>

      {/* back wall + slats */}
      <rect width="480" height="600" fill="url(#wall)" />
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} x="40" y={70 + i * 46} width="400" height="6" fill="#15100C" opacity=".55" />
      ))}

      {/* ceiling lamp + sensor node */}
      <circle cx="240" cy="60" r="90" fill="url(#lamp)" />
      <rect x="232" y="20" width="16" height="14" rx="3" fill="#4A3A2E" />
      <circle cx="240" cy="42" r="9" fill={risk ? '#EE857B' : '#6CC592'} className="sensor-led" />
      <circle cx="240" cy="42" r="16" fill="none" stroke={risk ? '#EE857B' : '#6CC592'} strokeWidth="1.2" opacity=".5" className="sensor-ring" />

      {/* stacked crates of onions */}
      {[0, 1, 2, 3].map((row) =>
        Array.from({ length: 5 }, (_, col) => {
          const x = 70 + col * 70, y = 300 - row * 62
          return (
            <g key={row + '-' + col} transform={`translate(${x} ${y})`}>
              <rect x="0" y="0" width="60" height="54" rx="3" fill="#6B4A2E" stroke="#3A2616" strokeWidth="1.5" />
              {[0, 1, 2].map((i) => (
                <circle key={i} cx={14 + i * 16} cy={20} r="9" fill="url(#onion)" opacity=".95" />
              ))}
              {[0, 1, 2].map((i) => (
                <circle key={'b' + i} cx={20 + i * 14} cy={40} r="8" fill="url(#onion)" opacity=".85" />
              ))}
            </g>
          )
        })
      )}

      {/* airflow path — a thin cyan stream that moves faster when the curtain is open */}
      <path d="M40 200 C 140 180, 340 220, 440 200" className={'airflow' + (risk ? ' fast' : '')} />
      <path d="M40 260 C 160 240, 320 280, 440 260" className={'airflow' + (risk ? ' fast' : '')} style={{ animationDelay: '.4s' }} />

      {/* floor shadow */}
      <rect y="540" width="480" height="60" fill="#120B08" />
      <rect y="538" width="480" height="3" fill="#2A1B12" />
    </svg>
  )
}

// A simple field-at-dusk scene, used only as the auth-page illustration.
export function NightScene() {
  return (
    <svg className="scene" viewBox="0 0 480 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1A1226" /><stop offset=".55" stopColor="#3B1F44" /><stop offset="1" stopColor="#8B3A5C" />
        </linearGradient>
      </defs>
      <rect width="480" height="600" fill="url(#dusk)" />
      <circle cx="360" cy="120" r="46" fill="#F0D56A" opacity=".9" />
      <circle cx="360" cy="120" r="90" fill="#F0D56A" opacity=".12" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <line key={i} x1={360 + Math.cos((i * Math.PI) / 4) * 60} y1={120 + Math.sin((i * Math.PI) / 4) * 60}
          x2={360 + Math.cos((i * Math.PI) / 4) * 120} y2={120 + Math.sin((i * Math.PI) / 4) * 120}
          stroke="#F0D56A" strokeWidth="1" opacity=".18" />
      ))}
      <path d="M0 420 Q120 380 240 410 T480 390 V600 H0Z" fill="#241633" />
      <path d="M0 470 Q160 430 300 460 T480 445 V600 H0Z" fill="#1A0F26" />
      {Array.from({ length: 14 }, (_, i) => {
        const x = 20 + i * 34, y = 500 + (i % 2) * 22
        return <path key={i} d={`M${x} ${y} q3 -18 0 -34 M${x} ${y} q-8 -12 -12 -24 M${x} ${y} q8 -12 12 -24`} stroke="#3F7A55" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity=".8" />
      })}
    </svg>
  )
}

function Farmer({ kind, color }) {
  const skin = '#A9683F'
  return (
    <g className="farmer">
      <rect className="leg" x="-9" y="-36" width="8" height="36" rx="3" fill="#F2E6D0" />
      <rect className="leg l2" x="1" y="-36" width="8" height="36" rx="3" fill="#F2E6D0" />
      {kind === 'sack' && <ellipse cx="-14" cy="-62" rx="15" ry="19" fill="#C9A66B" />}
      <rect x="-14" y="-76" width="28" height="46" rx="12" fill={color} />
      <circle cy="-86" r="10" fill={skin} />
      {kind === 'basket' ? <>
        <path d="M-11 -90 q11 -14 22 0z" fill="#C8456B" />
        <ellipse cy="-103" rx="17" ry="6" fill="#8a5a3a" />{[-9, -2, 6].map((x) => <circle key={x} cx={x} cy="-108" r="6" fill="#C8456B" />)}
      </> : <path d="M-13 -89 q13 -17 26 0 q-13 7 -26 0z" fill="#E39A2D" />}
      {kind === 'hoe' && <g className="arm"><line x1="8" y1="-70" x2="30" y2="-30" stroke="#5a3a2a" strokeWidth="4" strokeLinecap="round" /><path d="M26 -34 l14 8 -6 6z" fill="#7a7f86" /></g>}
      <rect className="arm" x="-3" y="-72" width="6" height="28" rx="3" fill={skin} />
    </g>
  )
}

export function FieldScene() {
  const walkers = [['sack', '#3B7F5B', 220, 258, 1.1], ['basket', '#C0577A', 640, 280, 1.25], ['hoe', '#58306B', 960, 246, .95]]
  return (
    <svg className="scene day" viewBox="0 0 1200 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><linearGradient id="dsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F7C98B" /><stop offset="1" stopColor="#F6EFE3" /></linearGradient></defs>
      <rect width="1200" height="320" fill="url(#dsky)" />
      <g transform="translate(990 84)"><circle r="40" fill="#F0AA45" /></g>
      <path d="M0 200 Q250 120 520 190 T1200 170 V320 H0Z" fill="#B8CF8A" /><path d="M0 235 Q300 190 620 230 T1200 215 V320 H0Z" fill="#86B56C" />
      <rect y="250" width="1200" height="70" fill="#4F8F4E" />
      {Array.from({ length: 3 }, (_, r) => Array.from({ length: 34 }, (_, i) => { const x = 14 + i * 36 + r * 12, y = 262 + r * 22; return <path key={r + '-' + i} d={`M${x} ${y} q3 -16 0 -30 M${x} ${y} q-8 -11 -11 -23 M${x} ${y} q8 -11 11 -23`} stroke="#2F6B3C" strokeWidth="3" fill="none" strokeLinecap="round" /> }))}
      {walkers.map(([k, c, x, y, s]) => <g key={k} transform={`translate(${x} ${y}) scale(${s})`}><Farmer kind={k} color={c} /></g>)}
    </svg>
  )
}