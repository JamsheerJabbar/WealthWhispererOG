import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { drillSnapshot, getSnapshot } from '../api.js'
import { money } from '../utils/format.js'

const PIE_COLORS = ['#c4a35a', '#6fbf8a', '#7aa2e0', '#e07a6a', '#9bb5a8', '#d4b483', '#5c8f7a']

export default function Dashboard({ config, snapshot, setSnapshot }) {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [category, setCategory] = useState('')
  const [activeFigure, setActiveFigure] = useState('outflow')
  const [drill, setDrill] = useState([])
  const symbol = config.currency_symbol || '₹'

  useEffect(() => {
    getSnapshot({ date_from: dateFrom, date_to: dateTo, category })
      .then((res) => setSnapshot(res.snapshot))
      .catch(() => {})
  }, [dateFrom, dateTo, category, setSnapshot])

  useEffect(() => {
    if (!snapshot) return
    drillSnapshot({
      figure: activeFigure,
      category: activeFigure === 'category' ? category || snapshot.category_breakdown?.[0]?.category : undefined,
      month:
        activeFigure === 'month_surplus' ? snapshot.monthly_surplus?.at(-1)?.month : undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    })
      .then((res) => setDrill(res.transactions || []))
      .catch(() => setDrill([]))
  }, [snapshot, activeFigure, category, dateFrom, dateTo])

  const categories = useMemo(() => {
    const fromSnap = (snapshot?.category_breakdown || []).map((c) => c.category)
    return ['', ...fromSnap]
  }, [snapshot])

  const totals = snapshot?.totals || { inflow: 0, outflow: 0, net: 0, transaction_count: 0 }

  return (
    <section className="panel">
      <h2>Dashboard</h2>
      <p className="hint">
        Figures recompute when the notepad changes. Click a stat or chart slice to drill into
        transactions.
      </p>

      <div className="filters">
        <label>
          From
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        <label>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c || 'all'} value={c}>
                {c || 'All'}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setDateFrom('')
            setDateTo('')
            setCategory('')
          }}
        >
          Clear filters
        </button>
      </div>

      <div className="stats">
        <button
          type="button"
          className={`stat ${activeFigure === 'inflow' ? 'active' : ''}`}
          onClick={() => setActiveFigure('inflow')}
        >
          <div className="label">Inflow</div>
          <div className="value">{money(totals.inflow, symbol)}</div>
        </button>
        <button
          type="button"
          className={`stat ${activeFigure === 'outflow' ? 'active' : ''}`}
          onClick={() => setActiveFigure('outflow')}
        >
          <div className="label">Outflow</div>
          <div className="value">{money(totals.outflow, symbol)}</div>
        </button>
        <button
          type="button"
          className={`stat ${activeFigure === 'last_7' ? 'active' : ''}`}
          onClick={() => setActiveFigure('last_7')}
        >
          <div className="label">Last 7 days</div>
          <div className="value">{money(snapshot?.last_7_day_spend || 0, symbol)}</div>
        </button>
        <button
          type="button"
          className={`stat ${activeFigure === 'last_30' ? 'active' : ''}`}
          onClick={() => setActiveFigure('last_30')}
        >
          <div className="label">Last 30 days</div>
          <div className="value">{money(snapshot?.last_30_day_spend || 0, symbol)}</div>
        </button>
        <button
          type="button"
          className={`stat ${activeFigure === 'month_surplus' ? 'active' : ''}`}
          onClick={() => setActiveFigure('month_surplus')}
        >
          <div className="label">Net</div>
          <div className="value">{money(totals.net, symbol)}</div>
        </button>
      </div>

      <div className="charts">
        <div className="chart-box">
          <h3>Monthly surplus</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={snapshot?.monthly_surplus || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(232,242,236,0.12)" />
              <XAxis dataKey="month" stroke="#9bb5a8" />
              <YAxis stroke="#9bb5a8" />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="surplus"
                fill="#c4a35a"
                name="Surplus"
                onClick={(d) => {
                  setActiveFigure('month_surplus')
                  setCategory('')
                  if (d?.month) {
                    drillSnapshot({ figure: 'month_surplus', month: d.month }).then((res) =>
                      setDrill(res.transactions || []),
                    )
                  }
                }}
              />
              <Bar dataKey="inflow" fill="#6fbf8a" name="Inflow" />
              <Bar dataKey="outflow" fill="#e07a6a" name="Outflow" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-box">
          <h3>Spend by category</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={snapshot?.category_breakdown || []}
                dataKey="amount"
                nameKey="category"
                cx="50%"
                cy="50%"
                outerRadius={80}
                onClick={(d) => {
                  setActiveFigure('category')
                  setCategory(d.category)
                }}
              >
                {(snapshot?.category_breakdown || []).map((_, i) => (
                  <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="drill">
        <h3 style={{ margin: '0 0 0.5rem', fontFamily: 'var(--font-display)' }}>
          Drill-down · {activeFigure}
          {category ? ` · ${category}` : ''} ({drill.length})
        </h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Category</th>
              <th>Dir</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {drill.map((t) => (
              <tr key={`${t.line_no}-${t.date}-${t.amount}`}>
                <td>{t.date}</td>
                <td>{t.description}</td>
                <td>{t.category}</td>
                <td>{t.direction}</td>
                <td>{money(t.direction === 'out' ? -t.amount : t.amount, symbol)}</td>
              </tr>
            ))}
            {!drill.length && (
              <tr>
                <td colSpan={5} style={{ color: 'var(--ink-muted)' }}>
                  No transactions for this figure.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
