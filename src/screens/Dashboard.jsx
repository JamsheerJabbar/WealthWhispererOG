import { useNavigate } from 'react-router-dom'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useApp } from '../store/AppStore'
import { inr, inrCompact } from '../utils/format'

/** Screen 1 — cashflow, insights, category split, and the nudge into the flow. */
export default function Dashboard() {
  const navigate = useNavigate()
  const { insights, transactions } = useApp()
  const { monthly, byCategory, bullets, avgSurplus, monthCount } = insights

  const maxCategory = byCategory[0]?.monthly ?? 1

  return (
    <div className="screen screen--dashboard">
      <div className="screen__head">
        <div>
          <h1>Cashflow</h1>
          <p className="screen__sub">
            Last {monthCount} months · derived from {transactions.length} transactions
          </p>
        </div>
        <div className="stat-row">
          <Stat label="Avg income" value={inr(insights.avgIncome)} />
          <Stat label="Avg spend" value={inr(insights.avgSpend)} />
          <Stat label="Avg surplus" value={inr(avgSurplus)} accent />
        </div>
      </div>

      <section className="card card--chart">
        <div className="card__head">
          <h2>Income, spend and surplus</h2>
          <span className="legend-note">surplus = income − total spend, per month</span>
        </div>
        <div className="chart" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={monthly} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="2 4" vertical={false} className="grid" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} />
              <YAxis
                yAxisId="flow"
                domain={[0, 'auto']}
                tickFormatter={inrCompact}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              {/* surplus is an order of magnitude smaller than the bars, so it
                  gets its own scale — otherwise the line is a flat smear at zero */}
              <YAxis
                yAxisId="surplus"
                orientation="right"
                domain={[0, (max) => Math.ceil((max * 1.6) / 1000) * 1000]}
                tickFormatter={inrCompact}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip content={<CashflowTooltip />} />
              <Legend verticalAlign="top" height={32} iconType="circle" iconSize={8} />
              <Bar yAxisId="flow" dataKey="income" name="Income" fill="var(--c-income)" radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Bar yAxisId="flow" dataKey="spend" name="Spend" fill="var(--c-spend)" radius={[3, 3, 0, 0]} maxBarSize={26} />
              <Line
                yAxisId="surplus"
                type="monotone"
                dataKey="surplus"
                name="Surplus (right axis)"
                stroke="var(--c-accent)"
                strokeWidth={2.5}
                dot={{ r: 3, fill: 'var(--c-accent)', strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid-2">
        <section className="card">
          <div className="card__head">
            <h2>Insights</h2>
            <span className="tag tag--rule">rules + stats</span>
          </div>
          <ul className="insight-list">
            {bullets.map((b) => (
              <li key={b.key} className={b.highlight ? 'is-highlight' : ''}>
                <strong>{b.text}</strong>
                <span>{b.detail}</span>
              </li>
            ))}
          </ul>
          {insights.recurring.length > 0 && (
            <details className="disclosure">
              <summary>{insights.recurring.length} recurring commitments detected</summary>
              <ul className="mini-list">
                {insights.recurring.map((r) => (
                  <li key={r.merchant}>
                    <span>{r.merchant}</span>
                    <span className="mono">{inr(r.monthlyAmount)}/mo</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <section className="card">
          <div className="card__head">
            <h2>Spend by category</h2>
            <span className="legend-note">monthly average</span>
          </div>
          <ul className="cat-list">
            {byCategory.map((c) => (
              <li key={c.category}>
                <span className="cat-list__label">{c.category}</span>
                <span className="cat-list__bar">
                  <span
                    className={`cat-list__fill ${['Dining', 'Shopping', 'Entertainment', 'Subscriptions'].includes(c.category) ? 'is-discretionary' : ''}`}
                    style={{ width: `${(c.monthly / maxCategory) * 100}%` }}
                  />
                </span>
                <span className="cat-list__value mono">{inr(c.monthly)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <button className="nudge" onClick={() => navigate('/chat')}>
        <span className="nudge__icon" aria-hidden="true">💡</span>
        <span className="nudge__body">
          <strong>You have ~{inr(avgSurplus)}/mo idle.</strong>
          <span>Let's put it to work — tell me about your goal and I'll build a plan.</span>
        </span>
        <span className="nudge__arrow" aria-hidden="true">→</span>
      </button>
    </div>
  )
}

function Stat({ label, value, accent }) {
  return (
    <div className={`stat ${accent ? 'stat--accent' : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
    </div>
  )
}

function CashflowTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <div className="chart-tip">
      <div className="chart-tip__title">{label}</div>
      <Row label="Income" value={inr(row.income)} />
      <Row label="Spend" value={inr(row.spend)} />
      <Row label="— essential" value={inr(row.essential)} muted />
      <Row label="— discretionary" value={inr(row.discretionary)} muted />
      <Row label="Surplus" value={inr(row.surplus)} accent />
    </div>
  )
}

function Row({ label, value, muted, accent }) {
  return (
    <div className={`chart-tip__row ${muted ? 'is-muted' : ''} ${accent ? 'is-accent' : ''}`}>
      <span>{label}</span>
      <span className="mono">{value}</span>
    </div>
  )
}
