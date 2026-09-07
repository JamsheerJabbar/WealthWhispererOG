import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { runAllocationAgent } from '../llm/agentAllocation'
import { rankFunds, shortReason } from '../engine/ranking'
import { explainFund } from '../llm/explain'
import HoverCard from '../components/HoverCard'
import { inr, inrCompact, pct } from '../utils/format'
import fundsData from '../data/funds.json'

const STAGES = [
  'Weighing your goal against your current holdings…',
  'Computing your ideal fresh-start allocation…',
  'Deciding how to bridge the gap…',
  'Ranking funds for your plan…',
]

const VEHICLE_LABEL = { mutualFund: 'Mutual Funds', stock: 'Direct Stocks', debt: 'Debt', gold: 'Gold' }
const VEHICLE_COLOR = { mutualFund: 'var(--c-equity)', stock: 'var(--c-cash)', debt: 'var(--c-debt)', gold: 'var(--c-gold)' }
const VEHICLE_KEYS = ['mutualFund', 'stock', 'debt', 'gold']

/**
 * Screen 4 — the allocation agent's plan. Replaces the old lookup-table
 * Allocation screen and the separate per-sleeve Funds screen: target
 * weightage across mutual funds / direct stocks / debt / gold, how to get
 * there, and the ranked equity funds to actually invest in — the agent's
 * pick is grounded and pre-selected, every other ranked option stays one
 * click away.
 */
export default function InvestmentPlan() {
  const navigate = useNavigate()
  const { profile, goalDescription, portfolio, personal, investmentPlan, rankedFunds, selectedFundId, dispatch } = useApp()

  const [loading, setLoading] = useState(!investmentPlan)
  const [error, setError] = useState(null)
  const [stageIndex, setStageIndex] = useState(0)
  const [showAllEquity, setShowAllEquity] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (investmentPlan) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    let cancelled = false
    const stageTimer = setInterval(() => setStageIndex((i) => (i + 1) % STAGES.length), 3200)

    Promise.all([
      runAllocationAgent({
        goal: profile.goal,
        goalDescription,
        age: profile.age,
        horizonYears: profile.horizonYears,
        monthlySurplus: profile.monthly,
        risk: profile.risk,
        portfolio,
        target: profile.target,
      }),
      rankFunds(fundsData.funds, 'equity', profile),
      rankFunds(fundsData.funds, 'debt', profile),
      rankFunds(fundsData.funds, 'gold', profile),
    ])
      .then(([plan, equity, debt, gold]) => {
        if (cancelled) return
        dispatch({ type: 'investmentPlan/set', plan, rankedFunds: { equity, debt, gold } })
        if (!selectedFundId && plan?.rebalancing?.recommendedFund) {
          const match = equity.find((f) => f.name.toLowerCase() === plan.rebalancing.recommendedFund.toLowerCase())
          if (match) dispatch({ type: 'fund/select', fundId: match.id })
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
      clearInterval(stageTimer)
    }
  }, [investmentPlan, retryCount])

  if (loading) {
    return (
      <div className="screen screen--narrow">
        <section className="card card--importing">
          <div className="spinner" aria-hidden="true" />
          <h2>{STAGES[stageIndex]}</h2>
          <p className="hint">A multi-step research pass — this can take up to 15–20 seconds.</p>
        </section>
      </div>
    )
  }

  if (error || !investmentPlan) {
    return (
      <div className="screen screen--narrow">
        <section className="card">
          <h2>Couldn't build your plan</h2>
          <p className="hint">
            The planning agent didn't respond — this screen needs the Python backend running with an API key
            configured.
          </p>
          <div className="card__foot">
            <button className="btn btn--primary" onClick={() => setRetryCount((c) => c + 1)}>
              Try again
            </button>
          </div>
        </section>
      </div>
    )
  }

  const { targetAllocation, currentAllocation, rebalancing, projection } = investmentPlan
  const monthly = profile.monthly ?? 0
  const equityFunds = rankedFunds.equity ?? []
  const recommendedName = rebalancing?.recommendedFund?.toLowerCase()
  const visibleEquity = showAllEquity ? equityFunds : equityFunds.slice(0, 3)
  const base = projection.scenarios.find((s) => s.key === 'base')
  const low = projection.scenarios.find((s) => s.key === 'low')
  const high = projection.scenarios.find((s) => s.key === 'high')

  function selectFund(fundId) {
    dispatch({ type: 'fund/select', fundId })
  }

  function proceed() {
    navigate('/plan')
  }

  return (
    <div className="screen">
      <div className="screen__head">
        <div>
          <h1>{personal.name ? `${personal.name}, here's` : "Here's"} your investment plan</h1>
          <p className="screen__sub">
            Researched against your goal, age and surplus{currentAllocation.total > 0 ? ', and your current holdings' : ''}.
          </p>
        </div>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Target allocation</h2>
          <span className="tag tag--llm">agent-researched</span>
        </div>
        <ul className="alloc-cards">
          {VEHICLE_KEYS.map((key) => (
            <li key={key} className="alloc-card">
              <div className="alloc-card__head">
                <span className="alloc-card__name">{VEHICLE_LABEL[key]}</span>
                <span className="alloc-card__pct">{targetAllocation[key]}%</span>
              </div>
              <div className="alloc-card__meter" aria-hidden="true">
                <span
                  className="alloc-card__fill"
                  style={{ width: `${targetAllocation[key]}%`, background: VEHICLE_COLOR[key] }}
                />
              </div>
              <div className="alloc-card__amount">
                {inr((monthly * targetAllocation[key]) / 100)}
                <span>/mo</span>
              </div>
            </li>
          ))}
        </ul>
        {currentAllocation.total > 0 && (
          <p className="hint">
            You're currently at {currentAllocation.mutualFund}% mutual funds, {currentAllocation.stock}% stocks,{' '}
            {currentAllocation.debt}% debt, {currentAllocation.gold}% gold ({inr(currentAllocation.total)} invested).
          </p>
        )}
      </section>

      <section className="card">
        <div className="card__head">
          <h2>How to get there</h2>
          <span className="tag tag--rule">
            {rebalancing.strategy === 'divert_surplus_only'
              ? 'direct new surplus'
              : rebalancing.strategy === 'sell_and_reinvest'
                ? 'rebalance existing holdings'
                : 'mixed approach'}
          </span>
        </div>
        <p className="callout">{rebalancing.explanation}</p>
      </section>

      <section className="card">
        <div className="card__head">
          <h2>Mutual funds — equity</h2>
          <span className="tag tag--rule">ranked</span>
        </div>
        <ol className="fund-list">
          {visibleEquity.map((fund) => {
            const isRecommended = fund.name.toLowerCase() === recommendedName
            const selected = fund.id === selectedFundId
            return (
              <li key={fund.id} className={`fund ${selected ? 'is-selected' : ''}`}>
                <div className="fund__rank">{fund.rank}</div>
                <div className="fund__body">
                  <div className="fund__title">
                    <h3>{fund.name}</h3>
                    {isRecommended && <span className="tag tag--llm">agent's pick</span>}
                    <span className="fund__short">{shortReason(fund)}</span>
                  </div>
                  <div className="fund__meta">
                    <span>{fund.category}</span>
                    <span>ER {fund.expenseRatio}%</span>
                    <span>{fund.riskAppetite} risk</span>
                    <span>{fund.lockInMonths ? `${fund.lockInMonths / 12}y lock-in` : 'No lock-in'}</span>
                  </div>
                </div>
                <div className="fund__actions">
                  <div className="fund__score">
                    <span className="fund__score-value">{(fund.score * 100).toFixed(0)}</span>
                    <span className="fund__score-label">blend score</span>
                  </div>
                  <HoverCard label="why for you" placement="left" load={() => explainFund(fund, profile)} />
                  <button className={`btn ${selected ? 'btn--primary' : ''}`} onClick={() => selectFund(fund.id)}>
                    {selected ? 'Selected ✓' : 'Select'}
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
        {equityFunds.length > 3 && (
          <button className="linkish" onClick={() => setShowAllEquity((s) => !s)}>
            {showAllEquity ? 'Show fewer' : `View ${equityFunds.length - 3} more ranked options`}
          </button>
        )}
      </section>

      <div className="grid-2">
        <ReferenceFundList title="Debt funds" note={`for your ${targetAllocation.debt}% debt sleeve`} funds={rankedFunds.debt} />
        <ReferenceFundList title="Gold funds" note={`for your ${targetAllocation.gold}% gold sleeve`} funds={rankedFunds.gold} />
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Projected outcome</h2>
          <span className="legend-note">blended {pct(projection.expectedReturn, 1)} expected return</span>
        </div>
        <div className="dive-grid">
          <DiveCell label="Invested over the horizon" value={inrCompact(projection.invested)} note="contributions only" />
          <DiveCell
            label="Projected value"
            value={inrCompact(base.value)}
            note={`range ${inrCompact(low.value)} – ${inrCompact(high.value)}`}
          />
          {projection.goal && (
            <DiveCell
              label="Time to goal"
              value={projection.goal.reachable ? `~${projection.goal.years} yrs` : 'Beyond horizon'}
              note={
                projection.goal.reachable
                  ? `clears ${inr(projection.goal.target)}`
                  : `${inr(projection.goal.requiredMonthly)}/mo would close the gap`
              }
              tone={projection.goal.reachable ? 'neutral' : 'warn'}
            />
          )}
        </div>
      </section>

      <div className="sticky-foot">
        <span className="sticky-foot__note">
          {selectedFundId ? 'Ready to set your term and amount.' : 'Select a fund to continue.'}
        </span>
        <button className="btn btn--primary" disabled={!selectedFundId} onClick={proceed}>
          Continue ▸
        </button>
      </div>
    </div>
  )
}

function ReferenceFundList({ title, note, funds = [] }) {
  return (
    <section className="card">
      <div className="card__head">
        <h2>{title}</h2>
        <span className="legend-note">{note}</span>
      </div>
      {funds.length === 0 ? (
        <p className="hint">Nothing ranked in this category.</p>
      ) : (
        <ul className="mini-list">
          {funds.slice(0, 3).map((fund) => (
            <li key={fund.id}>
              <span>
                #{fund.rank} {fund.name}
              </span>
              <span className="mono">{(fund.score * 100).toFixed(0)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function DiveCell({ label, value, note, tone }) {
  return (
    <div className={`dive-cell ${tone === 'warn' ? 'is-warn' : ''}`}>
      <span className="dive-cell__label">{label}</span>
      <span className="dive-cell__value">{value}</span>
      <span className="dive-cell__note">{note}</span>
    </div>
  )
}
