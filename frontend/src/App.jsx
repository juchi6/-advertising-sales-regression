import { useEffect, useState } from 'react'

// The backend's address. Set VITE_API_URL on the host; locally it defaults to the uvicorn dev server.
const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/+$/, '')
const API_URL = `${API_BASE}/predict`

// Same limits as the backend: the range of the training data.
const LIMITS = {
  tv: { min: 0.7, max: 296.4, step: 0.1 },
  radio: { min: 0, max: 49.6, step: 0.1 },
}

// ---------- formatting ----------
// Plain numbers, no units, exactly as they appear in the data.
const money = (k) => Number(k).toLocaleString(undefined, { maximumFractionDigits: 1 })
const units = (k) => Math.abs(k).toFixed(2)
const change = (k) => (k >= 0 ? `add about ${units(k)} to sales` : `lower sales by about ${units(k)}`)

// ---------- slider ----------
function Channel({ id, label, value, onChange }) {
  const { min, max, step } = LIMITS[id]
  const num = value === '' ? min : Number(value)
  const pct = ((Math.min(Math.max(num, min), max) - min) / (max - min)) * 100
  return (
    <div className="channel" data-ch={id}>
      <div className="channel-head">
        <label htmlFor={`${id}-amount`}>
          <span className="swatch" aria-hidden="true" />
          {label}
        </label>
        <span className="amount">
          <input
            id={`${id}-amount`}
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </span>
      </div>
      <input
        type="range"
        aria-label={`${label} spend`}
        min={min}
        max={max}
        step={step}
        value={num}
        style={{ '--pct': `${pct}%` }}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="range-ends">
        <span>{money(min)}</span>
        <span>{money(max)}</span>
      </div>
    </div>
  )
}

// ---------- chart: sales against TV budget at the chosen radio level ----------
const W = 560
const H = 300
const PAD = { left: 44, right: 16, top: 16, bottom: 44 }
const X_MAX = 300
const Y_MAX = 30
const sx = (tv) => PAD.left + (tv / X_MAX) * (W - PAD.left - PAD.right)
const sy = (s) => H - PAD.bottom - (Math.max(0, s) / Y_MAX) * (H - PAD.top - PAD.bottom)

function line(xs, ys) {
  return xs.map((x, i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(ys[i]).toFixed(1)}`).join(' ')
}

function Chart({ result, tv, radio }) {
  const { curve, predicted_sales: p, low, high } = result
  const withRadio = line(curve.tv, curve.sales)
  const noRadio = line(curve.tv, curve.sales_no_radio)
  const backTv = [...curve.tv].reverse()
  const backNoRadio = [...curve.sales_no_radio].reverse()
  const area = `${withRadio} ${line(backTv, backNoRadio).replace(/^M/, 'L')} Z`
  const px = sx(tv)
  const py = sy(p)
  const labelLeft = tv > 200

  return (
    <figure className="chart" style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Forecast sales rise with TV spend, more steeply at first. Your mix of ${money(tv)} TV and ${money(radio)} radio has forecast sales of ${p.toFixed(1)}.`}
      >
        {[0, 10, 20, 30].map((s) => (
          <g key={s}>
            <line className="grid" x1={PAD.left} x2={W - PAD.right} y1={sy(s)} y2={sy(s)} />
            <text className="tick" x={PAD.left - 8} y={sy(s) + 4} textAnchor="end">{s}</text>
          </g>
        ))}
        {[0, 100, 200, 300].map((t) => (
          <text key={t} className="tick" x={sx(t)} y={H - PAD.bottom + 18} textAnchor="middle">{t}</text>
        ))}
        <text className="axis-title" x={(PAD.left + W - PAD.right) / 2} y={H - 6} textAnchor="middle">
          TV spend
        </text>
        <text className="axis-title" x={-(PAD.top + H - PAD.bottom) / 2} y={12} transform="rotate(-90)" textAnchor="middle">
          Sales
        </text>

        <path d={area} fill="var(--radio-soft)" />
        <path d={noRadio} fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 5" />
        <path d={withRadio} fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />

        <line x1={px} x2={px} y1={sy(0)} y2={py} stroke="var(--tv)" strokeWidth="1" strokeDasharray="2 4" />
        <line x1={px} x2={px} y1={sy(low)} y2={sy(high)} stroke="var(--tv)" strokeWidth="6" strokeLinecap="round" opacity="0.35" />
        <circle cx={px} cy={py} r="8" fill="#fff" stroke="var(--tv)" strokeWidth="4" />
        <text
          x={labelLeft ? px - 14 : px + 14}
          y={py - 16}
          textAnchor={labelLeft ? 'end' : 'start'}
          fill="var(--tv)"
          stroke="#fff"
          strokeWidth="5"
          paintOrder="stroke"
          strokeLinejoin="round"
          fontWeight="700"
          fontSize="15"
        >
          {p.toFixed(1)}
        </text>
      </svg>
      <ul className="legend">
        <li><span className="key dot" />Your mix, with its likely range</li>
        <li><span className="key" />Sales at your radio budget</li>
        <li><span className="key dashed" />Sales with no radio</li>
        <li><span className="key area" />What your radio budget adds</li>
      </ul>
    </figure>
  )
}

// ---------- explainer ----------
function Explainer({ result, tv, radio }) {
  const { gain, reference: ref, step, typical_sales: typical, predicted_sales: p } = result
  const tvWins = gain.tv > gain.radio
  const close = Math.abs(gain.tv - gain.radio) < 0.1 * Math.max(Math.abs(gain.tv), Math.abs(gain.radio))
  const diff = p - typical

  return (
    <section className="panel explainer" aria-labelledby="explainer-title">
      <h2 id="explainer-title">What this forecast tells you</h2>
      <ul className="findings">
        <li className="finding" data-ch={close ? undefined : tvWins ? 'tv' : 'radio'}>
          <h3>
            {close
              ? `The next ${money(step)} works about as well on either channel`
              : `The next ${money(step)} works harder on ${tvWins ? 'TV' : 'radio'}`}
          </h3>
          <p>
            Adding {money(step)} to radio would <strong>{change(gain.radio)}</strong>. Adding {money(step)} to TV
            would <strong>{change(gain.tv)}</strong>.
            {!close && ` With this mix, ${tvWins ? 'TV' : 'radio'} is the better place for extra budget.`}
          </p>
        </li>

        <li className="finding" data-ch="tv">
          <h3>TV pays back less as spend grows</h3>
          <p>
            At your TV spend of {money(tv)}, another {money(step)} would <strong>{change(gain.tv)}</strong>. At{' '}
            {money(ref.tv)} it would {change(ref.tv_gain)}.{' '}
            {tv >= 150
              ? 'You are on the flatter part of the curve, where TV money buys less.'
              : 'You are still on the steep part of the curve, where TV money buys the most.'}
          </p>
        </li>

        <li className="finding" data-ch="radio">
          <h3>Radio works better with more TV behind it</h3>
          <p>
            With TV at {money(tv)}, another {money(step)} on radio would <strong>{change(gain.radio)}</strong>. With TV
            at {money(ref.tv)}, the same radio money would {change(ref.radio_gain)}. In the chart, the shaded area
            widens as TV grows.
          </p>
        </li>

        <li className="finding">
          <h3>
            {Math.abs(diff) < 0.05
              ? 'About the same as an average campaign'
              : diff > 0
                ? 'Above an average campaign'
                : 'Below an average campaign'}
          </h3>
          <p>
            The average past campaign had sales of {typical.toFixed(1)}. This mix of {money(tv)} TV and{' '}
            {money(radio)} radio is forecast to have sales{' '}
            <strong>
              {Math.abs(diff) < 0.05 ? 'about the same' : `${units(diff)} ${diff > 0 ? 'higher' : 'lower'}`}
            </strong>
            .
          </p>
        </li>
      </ul>

      {result.low_tv && (
        <p className="caution">
          TV spend under 20 is where the model made its biggest errors, so treat this forecast as rougher
          than its range suggests.
        </p>
      )}
    </section>
  )
}

// ---------- page ----------
export default function App() {
  const [tv, setTv] = useState('150')
  const [radio, setRadio] = useState('23')
  const [result, setResult] = useState(null)
  const [pending, setPending] = useState(true)
  const [error, setError] = useState('')

  const tvNum = Number(tv)
  const radioNum = Number(radio)
  const inRange = (v, { min, max }) => v >= min && v <= max
  const valid = tv !== '' && radio !== '' && inRange(tvNum, LIMITS.tv) && inRange(radioNum, LIMITS.radio)

  useEffect(() => {
    if (!valid) {
      setError('range')
      return
    }
    setPending(true)
    // Wait briefly so dragging a slider doesn't send a request for every step.
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tv: tvNum, radio: radioNum }),
          signal: controller.signal,
        })
        if (!res.ok) throw new Error(`Server responded ${res.status}`)
        setResult({ ...(await res.json()), tv: tvNum, radio: radioNum })
        setError('')
        setPending(false)
      } catch (err) {
        if (err.name === 'AbortError') return
        setError('offline')
        setPending(false)
      }
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [tvNum, radioNum, valid])

  const total = (valid ? tvNum + radioNum : 0) || 1
  const shown = result && !error

  return (
    <div className="page">
      <header className="masthead">
        <h1>What sales will this budget bring?</h1>
        <p>
          Set a TV and radio budget to see the forecast, its likely range, and where more money would do the most good.
        </p>
      </header>

      <div className="workspace">
        <section className="panel budget" aria-labelledby="budget-title">
          <h2 id="budget-title">Your budget</h2>
          <Channel id="tv" label="TV" value={tv} onChange={setTv} />
          <Channel id="radio" label="Radio" value={radio} onChange={setRadio} />
          <div className="total">
            <span>Total</span>
            <span>{valid ? money(tvNum + radioNum) : '–'}</span>
          </div>
          <div className="split-bar" aria-hidden="true">
            <span style={{ width: `${valid ? (tvNum / total) * 100 : 0}%` }} />
            <span style={{ width: `${valid ? (radioNum / total) * 100 : 0}%` }} />
          </div>
          <p className="budget-note">Newspaper spend isn’t included: it had no clear effect on sales.</p>
        </section>

        <section className="panel forecast" aria-labelledby="forecast-title" aria-live="polite">
          <h2 id="forecast-title">Forecast sales</h2>
          {error === 'offline' && (
            <div className="error-box">
              <p>The forecast server isn’t responding.</p>
              <p>
                If it was idle, it may be starting up: wait up to a minute, then move a slider. Running it yourself?
                Start it from the backend folder with <code>uvicorn app:app --reload</code>.
              </p>
            </div>
          )}
          {error === 'range' && (
            <div className="error-box">
              <p>
                Enter TV spend from {money(LIMITS.tv.min)} to {money(LIMITS.tv.max)} and radio spend from{' '}
                {money(LIMITS.radio.min)} to {money(LIMITS.radio.max)}. The model has only seen budgets in these ranges.
              </p>
            </div>
          )}
          {shown && (
            <div className={pending ? 'stale' : undefined}>
              <div className="forecast-top">
                <div className="forecast-figure">
                  <span className="big">{result.predicted_sales.toFixed(1)}</span>
                </div>
                <p className="forecast-range">
                  Likely between <strong>{result.low.toFixed(1)}</strong> and <strong>{result.high.toFixed(1)}</strong>
                </p>
              </div>
              <Chart result={result} tv={result.tv} radio={result.radio} />
            </div>
          )}
          {!result && !error && <p className="forecast-range">Loading the forecast…</p>}
        </section>
      </div>

      {shown && <Explainer result={result} tv={result.tv} radio={result.radio} />}

      <p className="footnote">
        Forecasts come from a regression model trained on 160 past campaigns. The likely range is a 95% prediction
        interval: most campaigns with this budget should land inside it. The model shows how sales and advertising
        moved together in the past; it can’t prove that the advertising caused the sales.
      </p>
    </div>
  )
}
