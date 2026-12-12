// Small shared controls.

export function Stepper({ label, value, min, max, step, unit = '', onChange, track = true }) {
  const set = (x) => onChange(+Math.min(max, Math.max(min, x)).toFixed(2))
  const key = (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); set(value + step) }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); set(value - step) }
    else if (e.key === 'Home') { e.preventDefault(); set(min) } else if (e.key === 'End') { e.preventDefault(); set(max) }
  }
  const p = ((value - min) / ((max - min) || 1)) * 100
  return (
    <div className="stp">
      <span>{label}</span>
      <div className="stp-row">
        <button type="button" tabIndex={-1} aria-label={`${label} −`} onClick={() => set(value - step)} disabled={value <= min}>−</button>
        <b role="spinbutton" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max} onKeyDown={key}>{value}{unit && <small>{unit}</small>}</b>
        <button type="button" tabIndex={-1} aria-label={`${label} +`} onClick={() => set(value + step)} disabled={value >= max}>+</button>
      </div>
      {track && <i className="stp-track"><u style={{ width: `${p}%` }} /></i>}
    </div>
  )
}
