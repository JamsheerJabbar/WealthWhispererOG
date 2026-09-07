/**
 * Mock LLM — grounded explanation text for a ranked fund (Screen 5's match
 * list). Built from values the deterministic ranking engine already
 * produced — the model's job is phrasing, never arithmetic.
 */

/** Offline fallback — same logic as server/explain.py's explain_fund. */
function explainFundLocally(fund, profile) {
  const checks = fund.matchChecks.map((c) => ({ ok: c.ok, label: c.label }))

  const strengths = []
  if (fund.components.cost > 0.7) strengths.push(`its ${fund.expenseRatio}% expense ratio is among the lowest in this bucket`)
  if (fund.components.consistency > 0.7) strengths.push(`${(fund.consistency * 100).toFixed(0)}% of its tracked years were positive`)
  if (fund.components.riskAdjusted > 0.7) strengths.push(`it returned ${fund.sharpe} points of excess return per unit of volatility`)

  const caveats = []
  if (fund.volatility > 15) caveats.push(`its returns have swung by about ${fund.volatility} points year to year — sizeable for a ${profile.horizonYears}-year goal`)
  if (fund.lockInMonths) caveats.push(`money is locked for ${fund.lockInMonths / 12} years`)
  if (fund.expenseRatio > 0.9) caveats.push(`at ${fund.expenseRatio}% it is a costly way to hold this exposure`)

  const text =
    `Ranked #${fund.rank} for you because ${strengths.length ? strengths.join(', and ') : `it gives clean ${fund.category.toLowerCase()} exposure`}.` +
    (caveats.length ? ` Worth knowing: ${caveats.join('; ')}.` : '')

  return {
    text,
    checks,
    grounding: [
      `fundHouse = ${fund.fundHouse}`,
      `5yr avg return = ${fund.avgReturn}%`,
      `profile.risk = ${profile.risk}`,
      `profile.horizon = ${profile.horizonYears}y`,
    ],
    confidence: fund.components.fit > 0.8 ? 0.94 : 0.81,
  }
}

/**
 * Screen 5 — personalised match list for a ranked fund. Calls the Python
 * backend (server/explain.py) first; falls back to the identical local
 * logic above if that's unreachable.
 */
export async function explainFund(fund, profile) {
  try {
    const res = await fetch('/api/explain-fund', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fund, profile }),
    })
    if (!res.ok) throw new Error(`explain-fund responded ${res.status}`)
    return await res.json()
  } catch (err) {
    console.warn('Explain-fund API unavailable, falling back to local explanation:', err)
    return explainFundLocally(fund, profile)
  }
}
