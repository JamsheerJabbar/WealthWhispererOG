/**
 * Calls the feasibility agent (server/feasibility_agent.py, via
 * POST /api/assess-feasibility) for goal categories with vendor coverage —
 * House purchase, Vehicle purchase, Business capital. No local fallback:
 * there's no sensible deterministic stand-in for "research a real price,
 * reason about affordability, step down if it doesn't fit" — on failure
 * this just reports unsupported, and the intake flow skips straight to
 * Confirm rather than faking a result.
 */

export const FEASIBILITY_GOALS = new Set(['House purchase', 'Vehicle purchase', 'Business capital'])

export async function assessFeasibility({ goal, goalDescription, age, monthly, horizonYears, location }) {
  try {
    const res = await fetch('/api/assess-feasibility', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal, goalDescription, age, monthly, horizonYears, location }),
    })
    if (!res.ok) throw new Error(`assess-feasibility responded ${res.status}`)
    return await res.json()
  } catch (err) {
    console.warn('Feasibility agent unavailable:', err)
    return { supported: false, reason: 'unavailable' }
  }
}
