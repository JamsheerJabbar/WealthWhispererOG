import { NavLink, Route, Routes } from 'react-router-dom'
import { useEffect, useState } from 'react'
import Dashboard from './screens/Dashboard.jsx'
import Notepad from './screens/Notepad.jsx'
import { getConfig, subscribeEvents } from './api.js'

export default function App() {
  const [config, setConfig] = useState({ currency_symbol: '₹', currency: 'INR' })
  const [live, setLive] = useState(false)
  const [snapshot, setSnapshot] = useState(null)

  useEffect(() => {
    getConfig().then(setConfig).catch(() => {})
  }, [])

  useEffect(() => {
    return subscribeEvents((ev) => {
      if (ev.type === 'snapshot' && ev.payload) {
        setSnapshot(ev.payload)
        setLive(true)
      } else if (ev.type === 'hello' || ev.type === 'ping') {
        setLive(true)
      } else if (ev.type === 'error') {
        setLive(false)
      }
    })
  }, [])

  return (
    <div className="app-shell">
      <header className="brand-bar">
        <div>
          <h1>Offline Wealth</h1>
          <p>Local notepad ledger · offline · no network at runtime</p>
        </div>
        <div style={{ color: 'var(--ink-muted)', fontSize: '0.85rem' }}>
          <span className={`live-dot ${live ? '' : 'off'}`} />
          {live ? 'Live' : 'Reconnecting'} · {config.currency}
        </div>
      </header>

      <nav className="tabs">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
          Notepad
        </NavLink>
        <NavLink to="/dashboard" className={({ isActive }) => (isActive ? 'active' : '')}>
          Dashboard
        </NavLink>
      </nav>

      <Routes>
        <Route
          path="/"
          element={<Notepad config={config} onSnapshot={setSnapshot} snapshot={snapshot} />}
        />
        <Route
          path="/dashboard"
          element={<Dashboard config={config} snapshot={snapshot} setSnapshot={setSnapshot} />}
        />
      </Routes>
    </div>
  )
}
