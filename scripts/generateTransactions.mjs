/**
 * Generates src/data/transactions.json — 6 months of synthetic transactions.
 * Seeded so the dashboard numbers are stable across runs.
 *
 * Target shape of the resulting month (see wireframe Screen 1):
 *   income ~52,000 · essentials ~37,600 · discretionary ~10,000
 *   → dining ~3,200/mo · 5 recurring subs · idle surplus ~4,500/mo
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/transactions.json')

// mulberry32 — small deterministic PRNG
function rng(seed) {
  return function () {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = rng(20260904)
const jitter = (base, pct) => Math.round(base * (1 + (rand() * 2 - 1) * pct))
const pick = (arr) => arr[Math.floor(rand() * arr.length)]

const MONTHS = [
  { y: 2026, m: 2 }, // Mar 2026 (0-indexed month)
  { y: 2026, m: 3 },
  { y: 2026, m: 4 },
  { y: 2026, m: 5 },
  { y: 2026, m: 6 },
  { y: 2026, m: 7 }, // Aug 2026
]

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

// Fixed monthly commitments — same merchant, same day, near-identical amount.
// computeInsights() detects these as "recurring" purely from the transaction stream.
const RECURRING = [
  { merchant: 'Skyline Properties', category: 'Rent', amount: 16000, day: 3, essential: true },
  { merchant: 'HomeLoan EMI — Meridian Bank', category: 'Loans', amount: 6000, day: 5, essential: true },
  { merchant: 'SecureLife Insurance', category: 'Insurance', amount: 1800, day: 7, essential: true },
  { merchant: 'CityPower Utilities', category: 'Utilities', amount: 1450, day: 11, essential: true },
  { merchant: 'FibreNet Broadband', category: 'Utilities', amount: 950, day: 12, essential: true },
  // the 5 subscriptions
  { merchant: 'Streamly', category: 'Subscriptions', amount: 499, day: 14, essential: false },
  { merchant: 'TuneBox Music', category: 'Subscriptions', amount: 129, day: 16, essential: false },
  { merchant: 'CloudDrive 200GB', category: 'Subscriptions', amount: 210, day: 18, essential: false },
  { merchant: 'FitPass Gym', category: 'Subscriptions', amount: 1100, day: 21, essential: false },
  { merchant: 'NewsDaily Digital', category: 'Subscriptions', amount: 199, day: 24, essential: false },
]

const GROCERY_MERCHANTS = ['FreshMart', 'DailyBasket', 'GreenGrocer', 'SuperSave']
const DINING_MERCHANTS = ['Cafe Aroma', 'Spice Route', 'The Noodle Bar', 'Burger Yard', 'Tandoor House', 'Sushi Counter']
const TRANSPORT_MERCHANTS = ['QuickCab', 'Metro Card Topup', 'FuelStop', 'ParkEasy']
const SHOPPING_MERCHANTS = ['Zentra Online', 'UrbanThreads', 'HomeNest', 'GadgetHub']
const ENTERTAINMENT_MERCHANTS = ['Cineplex 8', 'BookWorld', 'GameZone']
const HEALTH_MERCHANTS = ['WellCare Pharmacy', 'Dr. Rao Clinic', 'LabTest Plus']

const txns = []
let id = 1
const push = (t) => txns.push({ id: `t${String(id++).padStart(4, '0')}`, ...t })

for (const { y, m } of MONTHS) {
  // ── income ───────────────────────────────────────────────────────────
  push({
    date: iso(y, m, 1),
    merchant: 'Northwind Technologies — Salary',
    category: 'Salary',
    type: 'income',
    amount: jitter(52000, 0.01),
    essential: false,
  })
  // freelance shows up in ~2 of 6 months, so income isn't perfectly flat
  if (rand() < 0.35) {
    push({
      date: iso(y, m, 19 + Math.floor(rand() * 6)),
      merchant: 'Freelance — Aster Studio',
      category: 'Freelance',
      type: 'income',
      amount: jitter(8000, 0.25),
      essential: false,
    })
  }

  // ── recurring commitments ────────────────────────────────────────────
  for (const r of RECURRING) {
    push({
      date: iso(y, m, r.day),
      merchant: r.merchant,
      category: r.category,
      type: 'expense',
      amount: r.category === 'Subscriptions' ? r.amount : jitter(r.amount, 0.02),
      essential: r.essential,
    })
  }

  // ── variable spend ───────────────────────────────────────────────────
  const variable = [
    { n: 6, cat: 'Groceries', merchants: GROCERY_MERCHANTS, avg: 1130, essential: true },
    { n: 11, cat: 'Dining', merchants: DINING_MERCHANTS, avg: 305, essential: false },
    { n: 9, cat: 'Transport', merchants: TRANSPORT_MERCHANTS, avg: 378, essential: true },
    { n: 3, cat: 'Shopping', merchants: SHOPPING_MERCHANTS, avg: 2050, essential: false },
    { n: 3, cat: 'Entertainment', merchants: ENTERTAINMENT_MERCHANTS, avg: 500, essential: false },
    { n: 2, cat: 'Health', merchants: HEALTH_MERCHANTS, avg: 600, essential: true },
  ]
  for (const v of variable) {
    for (let i = 0; i < v.n; i++) {
      push({
        date: iso(y, m, 1 + Math.floor(rand() * 27)),
        merchant: pick(v.merchants),
        category: v.cat,
        type: 'expense',
        amount: jitter(v.avg, 0.4),
        essential: v.essential,
      })
    }
  }
}

txns.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, JSON.stringify(txns, null, 2) + '\n')

// ── report what we produced, so the numbers can be sanity-checked ──────
const income = txns.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
const spend = txns.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
const essential = txns.filter((t) => t.type === 'expense' && t.essential).reduce((s, t) => s + t.amount, 0)
const dining = txns.filter((t) => t.category === 'Dining').reduce((s, t) => s + t.amount, 0)
console.log(`${txns.length} transactions written to ${OUT}`)
console.log(`per month — income ${(income / 6).toFixed(0)} · spend ${(spend / 6).toFixed(0)} · essential ${(essential / 6).toFixed(0)}`)
console.log(`per month — dining ${(dining / 6).toFixed(0)} · idle surplus ${((income - spend) / 6).toFixed(0)}`)
