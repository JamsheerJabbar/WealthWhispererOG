import { Link, useLocation } from 'react-router-dom'
import { useApp } from '../store/AppStore'

/** The 6 screens of the flow, in order, for the progress rail. */
const STEPS = [
  { n: 1, path: '/', label: 'Cashflow' },
  { n: 2, path: '/chat', label: 'Your goal' },
  { n: 3, path: '/confirm', label: 'Confirm' },
  { n: 4, path: '/allocation', label: 'Plan' },
  { n: 5, path: '/plan', label: 'Term' },
  { n: 6, path: '/insights', label: 'Portfolio' },
]

export default function AppHeader() {
  const { pathname } = useLocation()
  const { dispatch } = useApp()

  const activeIndex = STEPS.reduce((best, step, i) => {
    if (step.path === '/') return pathname === '/' ? i : best
    return pathname.startsWith(step.path) ? i : best
  }, 0)

  return (
    <header className="app-header">
      <div className="app-header__bar">
        <Link to="/" className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__name">MyWealth</span>
        </Link>

        <nav className="steps" aria-label="Progress">
          {STEPS.map((step, i) => (
            <span
              key={step.n}
              className={`step ${i === activeIndex ? 'is-active' : ''} ${i < activeIndex ? 'is-done' : ''}`}
              aria-current={i === activeIndex ? 'step' : undefined}
            >
              <span className="step__dot">{step.n}</span>
              <span className="step__label">{step.label}</span>
            </span>
          ))}
        </nav>

        <div className="app-header__actions">
          <span className="pill pill--muted" title="All data on this screen is synthetic">
            Demo data
          </span>
          <button className="icon-btn" onClick={() => dispatch({ type: 'reset' })} title="Start over">
            ↻
          </button>
        </div>
      </div>
    </header>
  )
}
