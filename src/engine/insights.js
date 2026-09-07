/**
 * computeInsights() — Screen 1.
 *
 * Everything here is derived from the raw transaction stream with rules and
 * stats. No LLM involvement: the cashflow chart, the category split, the
 * recurring-subscription count and the investable surplus must all be correct.
 */
import { inr } from '../utils/format.js'

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const monthKey = (isoDate) => isoDate.slice(0, 7) // "2026-03"
const monthLabel = (key) => MONTH_LABELS[Number(key.slice(5, 7)) - 1]

const sum = (arr) => arr.reduce((s, n) => s + n, 0)
const mean = (arr) => (arr.length ? sum(arr) / arr.length : 0)

/**
 * A merchant is "recurring" when it bills in most months of the window at a
 * stable amount — i.e. a subscription or fixed commitment, not a coincidence.
 */
function detectRecurring(transactions, monthCount) {
  const byMerchant = new Map()
  for (const t of transactions) {
    if (t.type !== 'expense') continue
    if (!byMerchant.has(t.merchant)) byMerchant.set(t.merchant, [])
    byMerchant.get(t.merchant).push(t)
  }

  const recurring = []
  for (const [merchant, txns] of byMerchant) {
    const months = new Set(txns.map((t) => monthKey(t.date)))
    // present in at least 2/3 of the window, and roughly once per month
    if (months.size < Math.ceil(monthCount * 0.67)) continue
    if (txns.length > months.size * 1.5) continue

    const amounts = txns.map((t) => t.amount)
    const avg = mean(amounts)
    const spread = (Math.max(...amounts) - Math.min(...amounts)) / (avg || 1)
    // stable amount → a real commitment rather than variable spend
    if (spread > 0.15) continue

    recurring.push({
      merchant,
      category: txns[0].category,
      essential: txns[0].essential,
      monthlyAmount: Math.round(avg),
      months: months.size,
      cadence: 'monthly',
    })
  }
  return recurring.sort((a, b) => b.monthlyAmount - a.monthlyAmount)
}

export function computeInsights(transactions) {
  // ── monthly cashflow series ──────────────────────────────────────────
  const keys = [...new Set(transactions.map((t) => monthKey(t.date)))].sort()
  const monthly = keys.map((key) => {
    const inMonth = transactions.filter((t) => monthKey(t.date) === key)
    const income = sum(inMonth.filter((t) => t.type === 'income').map((t) => t.amount))
    const expenses = inMonth.filter((t) => t.type === 'expense')
    const spend = sum(expenses.map((t) => t.amount))
    const essential = sum(expenses.filter((t) => t.essential).map((t) => t.amount))
    return {
      key,
      month: monthLabel(key),
      income: Math.round(income),
      spend: Math.round(spend),
      essential: Math.round(essential),
      discretionary: Math.round(spend - essential),
      surplus: Math.round(income - spend),
    }
  })

  // ── spend by category ────────────────────────────────────────────────
  const catTotals = new Map()
  for (const t of transactions) {
    if (t.type !== 'expense') continue
    catTotals.set(t.category, (catTotals.get(t.category) ?? 0) + t.amount)
  }
  const totalSpend = sum([...catTotals.values()])
  const byCategory = [...catTotals.entries()]
    .map(([category, total]) => ({
      category,
      monthly: Math.round(total / monthly.length),
      total: Math.round(total),
      share: total / totalSpend,
    }))
    .sort((a, b) => b.monthly - a.monthly)

  // ── recurring ────────────────────────────────────────────────────────
  const recurring = detectRecurring(transactions, monthly.length)
  const subscriptions = recurring.filter((r) => r.category === 'Subscriptions')

  // ── headline numbers ─────────────────────────────────────────────────
  const avgIncome = Math.round(mean(monthly.map((m) => m.income)))
  const avgSpend = Math.round(mean(monthly.map((m) => m.spend)))
  const avgEssential = Math.round(mean(monthly.map((m) => m.essential)))
  const surpluses = monthly.map((m) => m.surplus)
  const avgSurplus = Math.round(mean(surpluses))

  // stability of the surplus decides how much of it is safe to commit
  const sd = Math.sqrt(mean(surpluses.map((s) => (s - avgSurplus) ** 2)))
  const stability = avgSurplus > 0 ? Math.max(0, 1 - sd / avgSurplus) : 0
  // conservative committable amount, rounded to a clean SIP figure
  const recommendedMonthly = Math.max(500, Math.round((avgSurplus * (stability > 0.6 ? 0.92 : 0.75)) / 500) * 500)

  // ── narrative bullets (template-driven, not generated) ───────────────
  const topDiscretionary = byCategory.find((c) => ['Dining', 'Shopping', 'Entertainment'].includes(c.category))
  const bullets = []
  if (topDiscretionary) {
    bullets.push({
      key: 'discretionary',
      text: `${topDiscretionary.category}: ${inr(topDiscretionary.monthly)}/mo`,
      detail: `${(topDiscretionary.share * 100).toFixed(0)}% of your total spend over ${monthly.length} months.`,
    })
  }
  if (subscriptions.length) {
    const subTotal = sum(subscriptions.map((s) => s.monthlyAmount))
    bullets.push({
      key: 'subscriptions',
      text: `${subscriptions.length} recurring subs — ${inr(subTotal)}/mo`,
      detail: subscriptions.map((s) => s.merchant).join(', '),
    })
  }
  bullets.push({
    key: 'surplus',
    text: `Investable surplus: ~${inr(avgSurplus)}/mo`,
    detail: `Income ${inr(avgIncome)} − spend ${inr(avgSpend)}, averaged over ${monthly.length} months.`,
    highlight: true,
  })

  return {
    monthly,
    byCategory,
    recurring,
    subscriptions,
    avgIncome,
    avgSpend,
    avgEssential,
    avgSurplus,
    surplusStability: stability,
    recommendedMonthly,
    bullets,
    monthCount: monthly.length,
  }
}
