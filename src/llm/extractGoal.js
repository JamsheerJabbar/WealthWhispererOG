/**
 * One-shot extraction for the Screen 2 intake form — replaces the old
 * conversational extraction. Given the form fields (name, age, location,
 * surplus) and a free-text goal description, returns a complete planning
 * profile in a single call: { goal, horizonYears, maxHorizonYears, target,
 * monthly, risk, liquidity }.
 *
 * Calls /api/extract-goal (server/profile_fields.py's goal-extraction tool)
 * first; falls back to the local heuristics below if that's unreachable, so
 * the intake form still works offline — same resilience pattern used
 * everywhere else in this app.
 */

const GOAL_PATTERNS = [
  { re: /\b(house|home|flat|apartment|property|down ?payment)\b/i, value: 'House purchase' },
  { re: /\b(retire|retirement|pension)\b/i, value: 'Retirement' },
  { re: /\b(car|vehicle|bike)\b/i, value: 'Vehicle purchase' },
  { re: /\b(child|kid|daughter|son|education|college|university|school)\b/i, value: "Child's education" },
  { re: /\b(wedding|marriage)\b/i, value: 'Wedding' },
  { re: /\b(travel|trip|vacation|holiday)\b/i, value: 'Travel fund' },
  { re: /\b(emergency|rainy day|buffer|safety net)\b/i, value: 'Emergency fund' },
  { re: /\b(business|startup|venture)\b/i, value: 'Business capital' },
]

const DEFAULT_HORIZON_YEARS = {
  'House purchase': 6,
  Retirement: 20,
  'Vehicle purchase': 3,
  "Child's education": 12,
  Wedding: 2,
  'Travel fund': 1,
  'Emergency fund': 1,
  'Business capital': 4,
}

const DEFAULT_TARGET = {
  'House purchase': 5000000,
  Retirement: 20000000,
  'Vehicle purchase': 1000000,
  "Child's education": 3000000,
  Wedding: 1500000,
  'Travel fund': 500000,
  'Emergency fund': 300000,
  'Business capital': 2000000,
}

/** "in ~5 years", "5 yrs" → number, or null if the text doesn't state one */
function parseExplicitHorizon(text) {
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20 }
  const wordMatch = text.match(new RegExp(`\\b(${Object.keys(words).join('|')})\\s*(?:-|\\s)?\\s*(?:years?|yrs?)\\b`, 'i'))
  if (wordMatch) return words[wordMatch[1].toLowerCase()]
  const num = text.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?\s*(years?|yrs?)\b/i)
  if (num) return Number(num[1])
  return null
}

/** "5 lakh", "500k", "1.2 crore" → number, or null if the text doesn't state one */
function parseExplicitAmount(text) {
  const cleaned = text.replace(/,/g, '')
  const crore = cleaned.match(/(\d+(?:\.\d+)?)\s*(crore|cr)\b/i)
  if (crore) return Number(crore[1]) * 1e7
  const lakh = cleaned.match(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l)\b/i)
  if (lakh) return Number(lakh[1]) * 1e5
  const k = cleaned.match(/(\d+(?:\.\d+)?)\s*k\b/i)
  if (k) return Number(k[1]) * 1e3
  const plain = cleaned.match(/(?:₹|rs\.?\s*)?(\d{5,})/i) // 5+ digits so it doesn't grab a bare year or age
  if (plain) return Number(plain[1])
  return null
}

function extractGoalLocally({ age, goalText }) {
  const match = GOAL_PATTERNS.find((g) => g.re.test(goalText))
  const goal = match?.value ?? 'General investing'

  const horizonYears = parseExplicitHorizon(goalText) ?? (goal === 'Retirement' && age ? Math.max(65 - age, 10) : DEFAULT_HORIZON_YEARS[goal] ?? 5)
  const target = parseExplicitAmount(goalText) ?? DEFAULT_TARGET[goal] ?? 1000000
  const liquidity = goal === 'Emergency fund' ? 'High' : 'Low'

  return {
    goal,
    horizonYears,
    maxHorizonYears: horizonYears,
    target,
    risk: 'Moderate',
    liquidity,
  }
}

/**
 * @param {{ name: string, age: number, location: string, surplus: number, goalText: string }} form
 * @returns a complete profile: { goal, horizonYears, maxHorizonYears, target, monthly, risk, liquidity }
 */
export async function extractGoal({ name, age, location, surplus, goalText }) {
  let extracted
  try {
    const res = await fetch('/api/extract-goal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, age, location, surplus, goalText }),
    })
    if (!res.ok) throw new Error(`extract-goal responded ${res.status}`)
    const data = await res.json()
    extracted = data.profile
  } catch (err) {
    console.warn('Goal extraction API unavailable, falling back to local heuristics:', err)
    extracted = extractGoalLocally({ age, goalText })
  }

  // monthly is form-supplied (the surplus figure) unless the model read an explicit override from the goal text
  return { monthly: surplus, ...extracted }
}
