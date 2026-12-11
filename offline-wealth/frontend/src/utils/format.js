export function money(n, symbol = '₹') {
  const v = Number(n) || 0
  const sign = v < 0 ? '-' : ''
  return `${sign}${symbol}${Math.abs(v).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}
