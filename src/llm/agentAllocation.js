/**
 * Calls the allocation agent (server/allocation_agent.py, via
 * POST /api/agent-allocation) — the 4-step pipeline that decides target
 * mutual-fund/stock/debt/gold weightage, blends it against the user's
 * current holdings, and picks a rebalancing strategy + specific fund.
 *
 * No local fallback: there's no sensible deterministic stand-in for a
 * multi-agent reasoning pipeline. On failure this throws — the screen shows
 * an explicit error state rather than faking a plan.
 */
export async function runAllocationAgent({ goal, goalDescription, age, horizonYears, monthlySurplus, risk, portfolio, target }) {
  const res = await fetch('/api/agent-allocation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      goal,
      goalDescription,
      age,
      horizonYears,
      monthlySurplus,
      risk,
      portfolio,
      target,
    }),
  })
  if (!res.ok) throw new Error(`agent-allocation responded ${res.status}`)
  return res.json()
}
