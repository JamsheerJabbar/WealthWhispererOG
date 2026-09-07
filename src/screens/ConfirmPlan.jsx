import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { RISK_BANDS } from '../engine/allocation'
import { formatProfileValue, inr } from '../utils/format'
import { importPortfolio, IMPORT_STAGES } from '../mcp/importPortfolio'

const ROWS = [
  { key: 'goal', label: 'Goal', type: 'text' },
  { key: 'horizonYears', label: 'Horizon', type: 'number', suffix: 'years' },
  { key: 'maxHorizonYears', label: 'Max commitment', type: 'number', suffix: 'years' },
  { key: 'target', label: 'Target', type: 'number', prefix: '₹' },
  { key: 'monthly', label: 'Monthly', type: 'number', prefix: '₹' },
  { key: 'risk', label: 'Risk', type: 'select', options: RISK_BANDS },
  { key: 'age', label: 'Age', type: 'number' },
  { key: 'liquidity', label: 'Liquidity', type: 'select', options: ['Low', 'Medium', 'High'] },
]

const BRACKETS = ['0%', '5%', '20%', '30%']

/**
 * Screen 3 — the confirmed struct everything downstream is computed from,
 * then the last personal details, then (with consent) a portfolio overview
 * import before handing off to allocation. Name and age aren't asked again
 * here — the Screen 2 intake form already captured both.
 */
export default function ConfirmPlan() {
  const navigate = useNavigate()
  const { profile, personal, insights, dispatch } = useApp()
  const [step, setStep] = useState('confirm') // confirm -> details -> consent -> importing

  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(profile)
  const overCommitted = (editing ? draft : profile).monthly > insights.avgSurplus

  const [form, setForm] = useState(personal)
  const setDetail = (patch) => setForm((f) => ({ ...f, ...patch }))
  const detailsValid = form.taxBracket && form.hasExisting !== null

  const [stage, setStage] = useState(-1)

  function saveProfile() {
    dispatch({ type: 'profile/set', patch: draft })
    setEditing(false)
  }

  function confirmProfile() {
    dispatch({ type: 'profile/confirm' })
    setStep('details')
  }

  function submitDetails() {
    dispatch({ type: 'personal/set', patch: form })
    dispatch({ type: 'personal/complete' })
    if (form.hasExisting) {
      setStep('consent')
    } else {
      navigate('/allocation')
    }
  }

  async function startImport() {
    setStep('importing')
    const data = await importPortfolio((_s, i) => setStage(i))
    dispatch({ type: 'portfolio/set', portfolio: data })
    navigate('/allocation')
  }

  if (step === 'importing') {
    return (
      <div className="screen screen--narrow">
        <section className="card card--importing">
          <div className="spinner" aria-hidden="true" />
          <h2>Importing your portfolio overview…</h2>
          <ol className="stage-list">
            {IMPORT_STAGES.map((s, i) => (
              <li key={s.key} className={i < stage ? 'is-done' : i === stage ? 'is-active' : ''}>
                <span className="stage-list__dot" aria-hidden="true">
                  {i < stage ? '✓' : i === stage ? '•' : '○'}
                </span>
                {s.label}
              </li>
            ))}
          </ol>
          <p className="hint">Read-only. Synthetic holdings — nothing here touches a real account.</p>
        </section>
      </div>
    )
  }

  if (step === 'consent') {
    return (
      <div className="screen screen--narrow">
        <div className="screen__head">
          <div>
            <h1>Connect your existing portfolio?</h1>
            <p className="screen__sub">
              Optional — but the plan is sharper when it can see what you already hold, not just what you're about
              to add.
            </p>
          </div>
        </div>

        <section className="card">
          <p className="callout">
            We'll pull a <strong>read-only overview</strong> of your existing investments — total value, allocation
            across equity/debt/gold, and fund-level holdings. Nothing here can move money, place trades, or change
            anything in your account. For this demo the data is synthetic — no real account is contacted.
          </p>

          <div className="card__foot">
            <button className="btn" onClick={() => navigate('/allocation')}>
              Skip for now
            </button>
            <button className="btn btn--primary" onClick={startImport}>
              I agree — import my portfolio ▸
            </button>
          </div>
        </section>
      </div>
    )
  }

  if (step === 'details') {
    return (
      <div className="screen screen--narrow">
        <div className="screen__head">
          <div>
            <h1>A few details to finalize</h1>
            <p className="screen__sub">
              Tax bracket changes which sleeve is worth holding where — it feeds the deep dive later on.
            </p>
          </div>
        </div>

        <section className="card">
          <div className="form-grid">
            <div className="form-field">
              <span>Tax bracket</span>
              <div className="radio-row">
                {BRACKETS.map((b) => (
                  <button
                    key={b}
                    className={`radio-chip ${form.taxBracket === b ? 'is-on' : ''}`}
                    onClick={() => setDetail({ taxBracket: b })}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-field">
              <span>Existing investments?</span>
              <div className="radio-row">
                <button
                  className={`radio-chip ${form.hasExisting === true ? 'is-on' : ''}`}
                  onClick={() => setDetail({ hasExisting: true })}
                >
                  Yes
                </button>
                <button
                  className={`radio-chip ${form.hasExisting === false ? 'is-on' : ''}`}
                  onClick={() => setDetail({ hasExisting: false })}
                >
                  No
                </button>
              </div>
            </div>
          </div>

          {form.hasExisting && (
            <p className="callout">
              Next, we'll ask to import a read-only overview of what you already hold, so the plan accounts for it
              alongside what you're about to add.
            </p>
          )}

          <div className="card__foot">
            <button className="btn btn--primary" disabled={!detailsValid} onClick={submitDetails}>
              Continue ▸
            </button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="screen screen--narrow">
      <div className="screen__head">
        <div>
          <h1>Confirm your plan inputs</h1>
          <p className="screen__sub">
            Everything after this — allocation, fund ranking, projections — is computed from exactly these eight values.
          </p>
        </div>
      </div>

      <section className="card">
        <div className="card__head">
          <h2>Extracted profile</h2>
          <span className="tag tag--rule">grounding struct</span>
        </div>

        <dl className="confirm-list">
          {ROWS.map((row) => (
            <div key={row.key} className="confirm-list__row">
              <dt>{row.label}</dt>
              <dd>
                {!editing ? (
                  formatProfileValue(row.key, profile[row.key])
                ) : row.type === 'select' ? (
                  <select
                    value={draft[row.key] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [row.key]: e.target.value })}
                  >
                    {row.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="field">
                    {row.prefix && <span className="field__affix">{row.prefix}</span>}
                    <input
                      type={row.type}
                      value={draft[row.key] ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [row.key]: row.type === 'number' ? Number(e.target.value) : e.target.value,
                        })
                      }
                    />
                    {row.suffix && <span className="field__affix">{row.suffix}</span>}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>

        {overCommitted && (
          <p className="callout callout--warn">
            The monthly amount is above your measured surplus of {inr(insights.avgSurplus)}. Workable, but it means
            trimming discretionary spend to keep it up.
          </p>
        )}

        <div className="card__foot">
          {editing ? (
            <>
              <button className="btn" onClick={() => { setDraft(profile); setEditing(false) }}>
                Cancel
              </button>
              <button className="btn btn--primary" onClick={saveProfile}>
                Save changes
              </button>
            </>
          ) : (
            <>
              <button className="btn" onClick={() => { setDraft(profile); setEditing(true) }}>
                Edit
              </button>
              <button className="btn btn--primary" onClick={confirmProfile}>
                Looks right ▸
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
