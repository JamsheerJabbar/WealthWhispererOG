/**
 * rankFunds(funds, assetClass, profile) — Screen 4.
 *
 * The actual scoring now runs server-side (server/ranking.py) — see the
 * network call at the bottom of this file. What's left here is the same
 * algorithm kept as an offline fallback (used if the Python backend is
 * unreachable, same pattern as extractProfile's local parser), plus WEIGHTS
 * and shortReason, which are cosmetic label helpers the UI renders directly
 * without a round trip.
 *
 * Reworked alongside ranking.py's schema fix: funds.json no longer has
 * returns/volatility/consistency/riskGrade/minSip fields — return and
 * volatility are derived from the 5-year `history` array instead, and
 * riskAppetite/minHorizonYears replace riskGrade/minSip in the fit score.
 */
const RISK_FREE = 6.5 // short-gilt proxy, used for the risk-adjusted term

export const WEIGHTS = [
  { key: 'riskAdjusted', short: 'Risk-adj', label: 'Risk-adjusted return', weight: 0.35, note: 'excess return per unit of volatility' },
  { key: 'consistency', short: 'Consist.', label: 'Consistency', weight: 0.25, note: 'share of the last 5 years with a positive return' },
  { key: 'cost', short: 'Cost', label: 'Cost', weight: 0.2, note: 'expense ratio — a certain drag, every year' },
  { key: 'fit', short: 'Fit', label: 'Fit to your profile', weight: 0.2, note: 'risk band, horizon, lock-in, liquidity' },
]

const RISK_ORDINAL = { conservative: 1, moderate: 2, aggressive: 3 }
const TARGET_ORDINAL = { Conservative: 1, Moderate: 2, Aggressive: 3 }

const clamp01 = (n) => Math.min(1, Math.max(0, n))

const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const pstdev = (values) => {
  const m = mean(values)
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)))
}

/** Scales a raw value to 0–1 against the min/max of the candidate set. */
function normalise(values, invert = false) {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  return values.map((v) => {
    if (span === 0) return 0.5
    const n = (v - min) / span
    return invert ? 1 - n : n
  })
}

/**
 * Fit is the only profile-dependent term. It is scored, and it also produces
 * the ✓/✕ match list the hover card shows.
 */
function scoreFit(fund, profile) {
  const horizonYears = profile.horizonYears ?? 5
  const horizonMonths = horizonYears * 12
  const target = TARGET_ORDINAL[profile.risk] ?? 2
  const checks = []

  // risk band alignment
  const distance = Math.abs(RISK_ORDINAL[fund.riskAppetite] - target)
  const riskScore = clamp01(1 - distance / 2)
  checks.push({
    ok: distance <= 1,
    label: `${fund.riskAppetite} risk vs your ${profile.risk?.toLowerCase() ?? 'moderate'} band`,
    weight: 0.4,
  })

  // lock-in must clear the horizon
  const lockOk = fund.lockInMonths <= horizonMonths
  const lockComfortable = fund.lockInMonths === 0 || fund.lockInMonths <= horizonMonths * 0.5
  checks.push({
    ok: lockComfortable,
    label: fund.lockInMonths ? `${fund.lockInMonths / 12}-yr lock-in vs ${horizonYears}-yr horizon` : 'No lock-in — exit any time',
    weight: 0.25,
  })

  // suggested minimum holding horizon vs the user's actual horizon
  const minHorizonOk = fund.minHorizonYears <= horizonYears
  checks.push({
    ok: minHorizonOk,
    label: `Suggests a ${fund.minHorizonYears}-yr+ horizon vs your ${horizonYears}-yr plan`,
    weight: 0.2,
  })

  // liquidity need
  const liquidityOk = profile.liquidity === 'High' ? fund.lockInMonths === 0 : true
  checks.push({
    ok: liquidityOk,
    label: profile.liquidity === 'High' ? 'Liquid enough for your access needs' : 'Suits a low day-to-day access need',
    weight: 0.15,
  })

  const score =
    riskScore * 0.4 + (lockComfortable ? 1 : lockOk ? 0.4 : 0) * 0.25 + (minHorizonOk ? 1 : 0.3) * 0.2 + (liquidityOk ? 1 : 0.3) * 0.15

  return { score: clamp01(score), checks }
}

/** Offline fallback — same algorithm as server/ranking.py's rank_funds. */
function rankFundsLocally(funds, assetClass, profile) {
  const pool = funds.filter((f) => f.assetClass.toLowerCase() === (assetClass || '').toLowerCase())
  if (!pool.length) return []

  const avgReturn = pool.map((f) => mean(f.history))
  const volatility = pool.map((f) => Math.max(pstdev(f.history), 0.5)) // floor avoids div-by-~0 on flat history
  const sharpe = pool.map((f, i) => (avgReturn[i] - RISK_FREE) / volatility[i])
  const nRiskAdj = normalise(sharpe)
  const nCost = normalise(
    pool.map((f) => f.expenseRatio),
    true, // lower is better
  )
  const consistency = pool.map((f) => f.history.filter((r) => r > 0).length / f.history.length)
  const nConsistency = normalise(consistency)
  const fits = pool.map((f) => scoreFit(f, profile))

  const scored = pool.map((fund, i) => {
    const components = {
      riskAdjusted: nRiskAdj[i],
      consistency: nConsistency[i],
      cost: nCost[i],
      fit: fits[i].score,
    }
    const score = WEIGHTS.reduce((acc, w) => acc + components[w.key] * w.weight, 0)
    return {
      ...fund,
      score: Number(score.toFixed(4)),
      avgReturn: Number(avgReturn[i].toFixed(2)),
      volatility: Number(volatility[i].toFixed(2)),
      consistency: Number(consistency[i].toFixed(2)),
      sharpe: Number(sharpe[i].toFixed(2)),
      components,
      matchChecks: fits[i].checks,
    }
  })

  return scored
    .sort((a, b) => b.score - a.score)
    .map((f, i) => ({ ...f, rank: i + 1 }))
}

/**
 * Ranks the pool for one asset class against the profile. Calls the Python
 * backend (server/ranking.py) first; falls back to the identical local
 * algorithm above if that's unreachable.
 */
export async function rankFunds(funds, assetClass, profile) {
  try {
    const res = await fetch('/api/rank-funds', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ funds, assetClass, profile }),
    })
    if (!res.ok) throw new Error(`rank-funds responded ${res.status}`)
    const data = await res.json()
    return data.ranked
  } catch (err) {
    console.warn('Fund ranking API unavailable, falling back to local ranking:', err)
    return rankFundsLocally(funds, assetClass, profile)
  }
}

/** One-line summary shown under each fund name. */
export function shortReason(fund) {
  const bits = []
  if (fund.components.cost > 0.7) bits.push('low cost')
  if (fund.components.consistency > 0.7) bits.push('consistent year to year')
  if (fund.components.riskAdjusted > 0.7) bits.push('strong return per unit of risk')
  if (fund.components.fit > 0.8) bits.push('close fit to your profile')
  if (!bits.length) bits.push(`${fund.category.toLowerCase()} exposure`)
  return bits.slice(0, 2).join(', ')
}
