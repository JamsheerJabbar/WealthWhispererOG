import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../store/AppStore'
import { projectPlan, projectionSeries } from '../engine/projection'
import { inr, inrCompact, pct } from '../utils/format'

const TERMS = [3, 5, 7, 10]

/** Screen 6 — term and starting amount, with the projection recomputing live. */
export default function TermAndAmount() {
  const navigate = useNavigate()
  const { profile, insights, investmentPlan, selectedFund, dispatch } = useApp()

  const [termYears, setTermYears] = useState(profile.horizonYears ?? 5)
  const [monthly, setMonthly] = useState(profile.monthly ?? insights.recommendedMonthly)

  const expectedReturn = investmentPlan.projection.expectedReturn

  const projection = useMemo(
    () => projectPlan({ monthly, years: termYears, expectedReturn, target: profile.target }),
    [monthly, termYears, expectedReturn, profile.target],
  )
  const series = useMemo(
    () => projectionSeries({ monthly, years: termYears, expectedReturn }),
    [monthly, termYears, expectedReturn],
  )

  const overSurplus = monthly > insights.avgSurplus

  function confirm() {
    dispatch({ type: 'plan/set', patch: { termYears, monthly, surplus: insights.avgSurplus } })
    navigate('/insights')
  }

  return (
    <div className="screen">
      <div className="screen__head">
        <div>
          <h1>How long, and how much to start?</h1>
          <p className="screen__sub">
            Investing in <strong>{selectedFund.name}</strong> · projections use the {pct(expectedReturn, 1)} blended
            return of your target mix
          </p>
        </div>
      </div>

      <div className="plan-layout">
        <section className="card">
          <div className="card__head">
            <h2>Your inputs</h2>
          </div>

          <div className="field-block">
            <span className="field-block__label">Term</span>
            <div className="radio-row">
              {TERMS.map((t) => (
                <button
                  key={t}
                  className={`radio-chip ${termYears === t ? 'is-on' : ''}`}
                  onClick={() => setTermYears(t)}
                >
                  {t}y
                  {t === profile.horizonYears && <span className="radio-chip__note">your horizon</span>}
                </button>
              ))}
            </div>
          </div>

          <div className="field-block">
            <span className="field-block__label">Monthly amount</span>
            <div className="amount-input">
              <span className="field__affix">₹</span>
              <input
                type="number"
                step={500}
                min={500}
                value={monthly}
                onChange={(e) => setMonthly(Math.max(0, Number(e.target.value)))}
              />
              <span className="field__affix">/mo</span>
            </div>
            <input
              className="slider"
              type="range"
              min={500}
              max={Math.round(insights.avgIncome - insights.avgEssential)}
              step={500}
              value={monthly}
              onChange={(e) => setMonthly(Number(e.target.value))}
              aria-label="Monthly amount"
            />
            <div className="slider-marks">
              <span>₹500</span>
              <button
                className="linkish"
                onClick={() => setMonthly(insights.recommendedMonthly)}
                title={`A margin below your ${inr(insights.avgSurplus)} surplus, sized to how steady that surplus has been month to month`}
              >
                recommended {inr(insights.recommendedMonthly)} — safely inside your {inr(insights.avgSurplus)} surplus
              </button>
              <span>{inrCompact(insights.avgIncome - insights.avgEssential)}</span>
            </div>
            {overSurplus && (
              <p className="callout callout--warn">
                Above your {inr(insights.avgSurplus)}/mo surplus — sustainable only if discretionary spend comes down.
              </p>
            )}
          </div>

          <ul className="kv-list">
            <li>
              <span>Total invested over {termYears}y</span>
              <span className="mono">{inr(projection.invested)}</span>
            </li>
            <li>
              <span>Projected value (expected)</span>
              <span className="mono">{inr(projection.base.value)}</span>
            </li>
            <li>
              <span>Range at {termYears}y</span>
              <span className="mono">
                {inrCompact(projection.scenarios[0].value)} – {inrCompact(projection.scenarios[2].value)}
              </span>
            </li>
          </ul>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>Projection</h2>
            <span className="legend-note">±{projection.spread}pp around expected</span>
          </div>

          <div className="chart" style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                <defs>
                  <linearGradient id="band" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--c-accent)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--c-accent)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 4" vertical={false} />
                <XAxis dataKey="year" tickFormatter={(y) => `${y}y`} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={inrCompact} tickLine={false} axisLine={false} width={54} />
                <Tooltip content={<ProjectionTooltip />} />
                <Area dataKey="high" stroke="none" fill="url(#band)" />
                <Area dataKey="low" stroke="none" fill="var(--c-surface)" />
                <Line type="monotone" dataKey="base" stroke="var(--c-accent)" strokeWidth={2.5} dot={false} />
                <Line
                  type="monotone"
                  dataKey="invested"
                  stroke="var(--c-text-dim)"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="chart-key">
            <span><i className="key key--accent" /> expected</span>
            <span><i className="key key--band" /> weak–strong range</span>
            <span><i className="key key--dashed" /> contributions only</span>
          </div>

          {projection.goal && (
            <div className={`goal-box ${projection.goal.reachable ? 'is-ok' : 'is-short'}`}>
              <div className="goal-box__head">
                <span>Against your {inr(projection.goal.target)} goal</span>
                <span className="mono">{Math.round(projection.goal.coverage * 100)}% covered</span>
              </div>
              <div className="goal-box__meter">
                <span style={{ width: `${Math.min(100, projection.goal.coverage * 100)}%` }} />
              </div>
              <p>
                {projection.goal.reachable ? (
                  <>
                    On the expected path you clear {inr(projection.goal.target)} in about{' '}
                    <strong>{projection.goal.years} years</strong>.
                  </>
                ) : (
                  <>
                    At {inr(monthly)}/mo you reach <strong>{inr(projection.base.value)}</strong> by year {termYears} — short
                    by {inr(projection.goal.shortfall)}. Closing it inside the term needs about{' '}
                    <strong>{inr(projection.goal.requiredMonthly)}/mo</strong>, or{' '}
                    <strong>{projection.goal.years} years</strong> at the current amount.
                  </>
                )}
              </p>
            </div>
          )}
        </section>
      </div>

      <div className="sticky-foot">
        <span className="sticky-foot__note">
          {inr(monthly)}/mo into {selectedFund.name} for {termYears} years
        </span>
        <button className="btn btn--primary" onClick={confirm}>
          Confirm ▸
        </button>
      </div>
    </div>
  )
}

function ProjectionTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="chart-tip">
      <div className="chart-tip__title">Year {label}</div>
      <div className="chart-tip__row"><span>Invested</span><span className="mono">{inr(row.invested)}</span></div>
      <div className="chart-tip__row is-accent"><span>Expected</span><span className="mono">{inr(row.base)}</span></div>
      <div className="chart-tip__row is-muted"><span>Weak</span><span className="mono">{inr(row.low)}</span></div>
      <div className="chart-tip__row is-muted"><span>Strong</span><span className="mono">{inr(row.high)}</span></div>
    </div>
  )
}
