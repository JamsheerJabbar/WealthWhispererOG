/**
 * Projection maths — Screens 6 and 8.
 *
 * Standard SIP future value, run at three return scenarios so the user sees a
 * range rather than a single false-precision number.
 */

/** Future value of a monthly contribution stream at an annual rate. */
export function sipFutureValue(monthly, years, annualRatePct, lumpSum = 0) {
  const months = Math.round(years * 12)
  const r = annualRatePct / 100 / 12
  if (r === 0) return monthly * months + lumpSum
  const contributions = monthly * ((Math.pow(1 + r, months) - 1) / r) * (1 + r)
  const growthOnLumpSum = lumpSum * Math.pow(1 + r, months)
  return contributions + growthOnLumpSum
}

/** Months of contributions needed to reach a target. Null if unreachable. */
export function monthsToTarget(monthly, target, annualRatePct, lumpSum = 0) {
  for (let m = 1; m <= 12 * 60; m++) {
    const value = sipFutureValue(monthly, m / 12, annualRatePct, lumpSum)
    if (value >= target) return m
  }
  return null
}

/**
 * Projects a plan across pessimistic / expected / optimistic scenarios.
 * The spread widens with the expected return, since a growthier mix is a
 * less certain one.
 */
export function projectPlan({ monthly, years, expectedReturn, target, lumpSum = 0 }) {
  const spread = 2 + (expectedReturn - 7) * 0.45 // pp either side of expected
  const scenarios = [
    { key: 'low', label: 'Weak markets', rate: Math.max(2, expectedReturn - spread) },
    { key: 'base', label: 'Expected', rate: expectedReturn },
    { key: 'high', label: 'Strong markets', rate: expectedReturn + spread },
  ].map((s) => ({ ...s, value: Math.round(sipFutureValue(monthly, years, s.rate, lumpSum)) }))

  const invested = Math.round(monthly * years * 12 + lumpSum)
  const base = scenarios.find((s) => s.key === 'base')

  let goal = null
  if (target) {
    const months = monthsToTarget(monthly, target, expectedReturn, lumpSum)
    const shortfall = target - base.value
    goal = {
      target,
      months,
      years: months ? Number((months / 12).toFixed(1)) : null,
      reachable: months !== null && months <= years * 12,
      shortfall: Math.round(Math.max(0, shortfall)),
      coverage: base.value / target,
      // what monthly contribution would close the gap inside the horizon
      requiredMonthly:
        shortfall > 0 ? Math.ceil((monthly * target) / base.value / 100) * 100 : monthly,
    }
  }

  return { scenarios, invested, base, goal, spread: Number(spread.toFixed(1)) }
}

/** Year-by-year series for the projection chart. */
export function projectionSeries({ monthly, years, expectedReturn, lumpSum = 0 }) {
  const spread = 2 + (expectedReturn - 7) * 0.45
  const out = []
  for (let y = 0; y <= years; y++) {
    out.push({
      year: y,
      invested: Math.round(monthly * y * 12 + lumpSum),
      low: Math.round(sipFutureValue(monthly, y, Math.max(2, expectedReturn - spread), lumpSum)),
      base: Math.round(sipFutureValue(monthly, y, expectedReturn, lumpSum)),
      high: Math.round(sipFutureValue(monthly, y, expectedReturn + spread, lumpSum)),
    })
  }
  return out
}
