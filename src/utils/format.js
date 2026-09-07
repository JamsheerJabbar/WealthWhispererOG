/** Indian-format currency helpers. Amounts throughout the app are in ₹. */

export const inr = (n) =>
  '₹' + Math.round(n).toLocaleString('en-IN', { maximumFractionDigits: 0 })

/** Compact Indian notation — ₹2.9L, ₹1.4Cr. Used where space is tight. */
export function inrCompact(n) {
  const abs = Math.abs(n)
  if (abs >= 1e7) return `₹${(n / 1e7).toFixed(abs >= 1e8 ? 0 : 2)}Cr`
  if (abs >= 1e5) return `₹${(n / 1e5).toFixed(abs >= 1e6 ? 1 : 2)}L`
  if (abs >= 1e3) return `₹${(n / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`
  return `₹${Math.round(n)}`
}

export const pct = (n, digits = 0) => `${Number(n).toFixed(digits)}%`

/** Renders a profile field for display (Screens 2 and 3). */
export function formatProfileValue(key, value) {
  switch (key) {
    case 'horizonYears':
    case 'maxHorizonYears':
      return `${value} ${value === 1 ? 'year' : 'years'}`
    case 'target':
      return inr(value)
    case 'monthly':
      return `${inr(value)}/mo`
    case 'liquidity':
      return `${value} need`
    case 'age':
      return `${value} yrs`
    default:
      return String(value)
  }
}

export const monthsLabel = (months) => {
  if (months == null) return '—'
  const y = Math.floor(months / 12)
  const m = Math.round(months % 12)
  if (!y) return `${m} mo`
  if (!m) return `${y} yr${y === 1 ? '' : 's'}`
  return `${y}y ${m}m`
}
