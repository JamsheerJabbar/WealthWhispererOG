import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../store/AppStore'
import { extractGoal } from '../llm/extractGoal'
import { assessFeasibility, FEASIBILITY_GOALS } from '../llm/assessFeasibility'
import { inr } from '../utils/format'

const FEASIBILITY_STAGES = [
  'Researching real-world prices…',
  'Checking it against your budget…',
  'Looking for a better fit…',
  'Finalizing the recommendation…',
]

/**
 * Screen 2 — minimal intake form, then (for goal categories with vendor
 * coverage — house/vehicle/business) the feasibility agent's result. Name/
 * age/location/surplus are typed or pre-filled; everything else (goal
 * category, horizon, target, risk, liquidity) is derived from the free-text
 * goal description in one extraction call. Nothing here blocks on getting
 * it exactly right — every derived value, including the feasibility-agent's
 * budget, is editable, and Confirm remains the final review point.
 */
export default function GoalIntake() {
  const navigate = useNavigate()
  const { insights, dispatch } = useApp()

  const [step, setStep] = useState('form') // form -> feasibility-loading -> feasibility-result
  const [form, setForm] = useState({
    name: '',
    age: '',
    location: '',
    surplus: Math.round(insights.avgSurplus),
    goalText: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [pendingProfile, setPendingProfile] = useState(null)
  const [feasibility, setFeasibility] = useState(null)
  const [amount, setAmount] = useState('')
  const [stageIndex, setStageIndex] = useState(0)

  useEffect(() => {
    if (step !== 'feasibility-loading') return
    const id = setInterval(() => setStageIndex((i) => (i + 1) % FEASIBILITY_STAGES.length), 2200)
    return () => clearInterval(id)
  }, [step])

  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const valid =
    form.name.trim() &&
    Number(form.age) > 0 &&
    form.location.trim() &&
    Number(form.surplus) > 0 &&
    form.goalText.trim().length >= 10

  function finish(profile, feasibilityResult) {
    dispatch({
      type: 'intake/submit',
      name: form.name.trim(),
      location: form.location.trim(),
      goalDescription: form.goalText.trim(),
      profile,
      feasibility: feasibilityResult,
    })
    navigate('/confirm')
  }

  async function submit(e) {
    e.preventDefault()
    if (!valid || submitting) return
    setSubmitting(true)

    const age = Number(form.age)
    const surplus = Number(form.surplus)
    const extracted = await extractGoal({
      name: form.name.trim(),
      age,
      location: form.location.trim(),
      surplus,
      goalText: form.goalText.trim(),
    })
    const profile = { ...extracted, age }
    setSubmitting(false)

    if (!FEASIBILITY_GOALS.has(profile.goal)) {
      finish(profile, null)
      return
    }

    setPendingProfile(profile)
    setStep('feasibility-loading')
    const outcome = await assessFeasibility({
      goal: profile.goal,
      goalDescription: form.goalText.trim(),
      age,
      monthly: profile.monthly,
      horizonYears: profile.horizonYears,
      location: form.location.trim(),
    })

    if (!outcome.supported || !outcome.result) {
      finish(profile, null)
      return
    }

    setFeasibility(outcome.result)
    setAmount(outcome.result.selectedPrice)
    setStep('feasibility-result')
  }

  function confirmFeasibility() {
    finish({ ...pendingProfile, target: Number(amount) }, feasibility)
  }

  if (step === 'feasibility-loading') {
    return (
      <div className="screen screen--narrow">
        <section className="card card--importing">
          <div className="spinner" aria-hidden="true" />
          <h2>{FEASIBILITY_STAGES[stageIndex]}</h2>
          <p className="hint">Checking real-world prices against a budget your surplus can realistically grow into.</p>
        </section>
      </div>
    )
  }

  if (step === 'feasibility-result' && feasibility) {
    const reachable = feasibility.feasibilityScore >= 65
    return (
      <div className="screen screen--narrow">
        <div className="screen__head">
          <div>
            <h1>Here's what fits</h1>
            <p className="screen__sub">
              Researched against real prices, and what your surplus can realistically grow into by then.
            </p>
          </div>
        </div>

        <section className="card">
          <div className="card__head">
            <h2>{feasibility.selectedOption}</h2>
            <span className="tag tag--llm">agent-researched</span>
          </div>

          <div className={`goal-box ${reachable ? 'is-ok' : 'is-short'}`}>
            <div className="goal-box__head">
              <span>{reachable ? 'Comfortably within reach' : 'A stretch on your current numbers'}</span>
              <span className="mono">{Math.round(feasibility.feasibilityScore)}/100</span>
            </div>
            <div className="goal-box__meter">
              <span style={{ width: `${Math.min(100, Math.max(0, feasibility.feasibilityScore))}%` }} />
            </div>
            <p>{feasibility.explanation}</p>
          </div>

          <label className="form-field">
            <span>Budget for this goal</span>
            <span className="field">
              <span className="field__affix">₹</span>
              <input type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </span>
          </label>

          <p className="hint">
            Realistic range for you: {inr(feasibility.minFeasibleBudget)} – {inr(feasibility.maxFeasibleBudget)}. Adjust
            the budget above if you'd rather target something else — it carries through as your goal amount.
          </p>

          <div className="card__foot">
            <button className="btn btn--primary" onClick={confirmFeasibility} disabled={!(Number(amount) > 0)}>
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
          <h1>Let's shape the plan</h1>
          <p className="screen__sub">A few details, and a sentence about what you're saving for — I'll fill in the rest.</p>
        </div>
      </div>

      <form className="card" onSubmit={submit}>
        <div className="form-grid">
          <label className="form-field">
            <span>Name</span>
            <input
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Your name"
              disabled={submitting}
            />
          </label>

          <label className="form-field form-field--narrow">
            <span>Age</span>
            <input
              type="number"
              min={18}
              max={99}
              value={form.age}
              onChange={(e) => set({ age: e.target.value })}
              placeholder="32"
              disabled={submitting}
            />
          </label>

          <label className="form-field">
            <span>Location</span>
            <input
              value={form.location}
              onChange={(e) => set({ location: e.target.value })}
              placeholder="City, e.g. Bangalore"
              disabled={submitting}
            />
          </label>

          <label className="form-field form-field--narrow">
            <span>Monthly amount to invest</span>
            <span className="field">
              <span className="field__affix">₹</span>
              <input
                type="number"
                min={0}
                step="any"
                value={form.surplus}
                onChange={(e) => set({ surplus: e.target.value })}
                disabled={submitting}
              />
              <span className="field__affix">/mo</span>
            </span>
          </label>

          <label className="form-field">
            <span>What are you saving for?</span>
            <textarea
              rows={4}
              value={form.goalText}
              onChange={(e) => set({ goalText: e.target.value })}
              placeholder={
                'Be specific — where, how big, and who it\'s for. e.g. "A 3BHK house in Bangalore for my ' +
                'family, ideally within 5-6 years."'
              }
              disabled={submitting}
            />
          </label>
        </div>

        <p className="hint">
          The monthly amount is pre-filled from your last {insights.monthCount ?? 6} months of cashflow (
          {inr(insights.avgSurplus)}/mo idle) — adjust it if that doesn't look right.
        </p>

        <div className="card__foot">
          <button className="btn btn--primary" type="submit" disabled={!valid || submitting}>
            {submitting ? 'Shaping your plan…' : 'Continue ▸'}
          </button>
        </div>
      </form>
    </div>
  )
}
