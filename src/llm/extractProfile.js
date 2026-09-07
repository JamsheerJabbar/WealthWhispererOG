/**
 * LLM-integrated Screen 2 attribute extraction.
 *
 * Each turn sends the user's message, the profile captured so far, and which
 * field is currently being asked about to the /api/extract-profile route
 * (a Vite dev-server middleware — see vite.config.js — that holds the
 * Anthropic API key server-side and calls Claude with a forced tool call).
 * Claude returns only the structured fields it can confidently read off this
 * message; this file merges that into the running profile, decides what's
 * still missing, and writes the reply. If the API is unreachable (no key
 * configured, offline, etc.) it falls back to the deterministic keyword
 * parser below so the flow still works.
 */

import { inr } from '../utils/format.js'
import { PROFILE_FIELDS } from './profileFields.js'

export { PROFILE_FIELDS }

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

/** "5 years", "in ~5 yrs", "five years", "by 2031" → number of years */
function parseHorizon(text) {
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20 }
  const wordMatch = text.match(new RegExp(`\\b(${Object.keys(words).join('|')})\\s*(?:-|\\s)?\\s*(?:years?|yrs?)\\b`, 'i'))
  if (wordMatch) return words[wordMatch[1].toLowerCase()]

  const num = text.match(/(\d+(?:\.\d+)?)\s*(?:-|\s)?\s*(years?|yrs?|y\b)/i)
  if (num) return Number(num[1])

  const months = text.match(/(\d+)\s*(months?|mos?)\b/i)
  if (months) return Number(months[1]) / 12

  const year = text.match(/\bby\s+(20\d\d)\b/i)
  if (year) return Number(year[1]) - new Date().getFullYear()

  return null
}

/** "500k", "5 lakh", "5L", "12,00,000", "1.2 crore" → number */
function parseAmount(text) {
  const cleaned = text.replace(/,/g, '')
  const crore = cleaned.match(/(\d+(?:\.\d+)?)\s*(crore|cr)\b/i)
  if (crore) return Number(crore[1]) * 1e7
  const lakh = cleaned.match(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|l)\b/i)
  if (lakh) return Number(lakh[1]) * 1e5
  const k = cleaned.match(/(\d+(?:\.\d+)?)\s*k\b/i)
  if (k) return Number(k[1]) * 1e3
  const plain = cleaned.match(/(?:₹|rs\.?\s*)?(\d{3,})/i)
  if (plain) return Number(plain[1])
  return null
}

/** "62", "62 years old", "I'm 62" → number, only asked for when expecting === 'age' */
function parseAge(text) {
  const explicit = text.match(/\b(\d{1,3})\s*(?:years?\s*old|yrs?\s*old|y\/?o)\b/i)
  if (explicit) return Number(explicit[1])
  const bare = text.match(/\b(\d{1,3})\b/)
  if (bare) return Number(bare[1])
  return null
}

/**
 * Drops negated clauses before keyword matching, so "I wouldn't sell" doesn't
 * read as a sell signal. A real model handles this for free; the fallback
 * parser has to be explicit about it.
 */
function stripNegated(text) {
  return text.replace(
    /\b(?:would\s*n[o']?t|wo\s*n[o']?t|do\s*n[o']?t|did\s*n[o']?t|ca\s*n[o']?t|never|no\s+way\s+i(?:'d)?)\s+\S+(?:\s+\S+)?/gi,
    ' ',
  )
}

const NEGATED_PANIC = /\b(?:would\s*n[o']?t|wo\s*n[o']?t|do\s*n[o']?t|ca\s*n[o']?t|never)\s+(?:sell|panic|exit|pull out|touch it)\b/i

function parseRisk(text) {
  const t = stripNegated(text)
  // most specific intent first — "hold and add" is aggressive, not moderate
  if (/\b(buy more|add more|aggressive|high growth|max(?:imum)? returns?|hold and add|double down)\b/i.test(t)) return 'Aggressive'
  if (/\b(hold|stay put|wait it out|sit tight|ride it out|moderate|balanced|leave it alone)\b/i.test(t)) return 'Moderate'
  // "I'd never sell" is a hold, stated in the negative
  if (NEGATED_PANIC.test(text)) return 'Moderate'
  if (/\b(sell|panic|exit|pull out|scared|worried|afraid|safe|conservative|capital protection|lose sleep)\b/i.test(t))
    return 'Conservative'
  return null
}

function parseLiquidity(text) {
  if (/\b(no|nope|won'?t need|not really|untouched|locked away|leave it)\b/i.test(text)) return 'Low'
  if (/\b(maybe|possibly|might|perhaps|sometimes|not sure)\b/i.test(text)) return 'Medium'
  if (/\b(yes|yeah|likely|probably|definitely|often|need access|emergency)\b/i.test(text)) return 'High'
  return null
}

/**
 * Deterministic fallback extractor — used when the LLM route is unreachable
 * (no API key configured, offline, etc.) and by the offline unit tests.
 * `expecting` is the field the agent just asked about — it disambiguates bare
 * numbers ("500k" means a target if we asked for a target, monthly if we
 * asked for that).
 */
export function extractFields(text, expecting, current) {
  const found = {}

  if (!current.goal) {
    const goal = GOAL_PATTERNS.find((g) => g.re.test(text))
    if (goal) found.goal = goal.value
  }

  const horizon = parseHorizon(text)
  if (horizon && !current.horizonYears) found.horizonYears = horizon

  if (expecting === 'maxHorizonYears' && !current.maxHorizonYears) {
    const maxHorizon = parseHorizon(text)
    if (maxHorizon) found.maxHorizonYears = maxHorizon
  }

  const risk = parseRisk(text)
  if (risk && !current.risk) found.risk = risk

  if (expecting === 'age' && !current.age) {
    const age = parseAge(text)
    if (age !== null && age > 0 && age < 120) found.age = age
  }

  // amounts: a bare number resolves against whatever was asked
  const amount = expecting === 'age' ? null : parseAmount(text)
  if (amount !== null) {
    const perMonth = /\b(per month|a month|monthly|\/mo|each month|every month)\b/i.test(text)
    if (perMonth && !current.monthly) {
      found.monthly = amount
    } else if (expecting === 'monthly' && !current.monthly) {
      found.monthly = amount
    } else if (expecting === 'target' && !current.target) {
      found.target = amount
    } else if (!current.target && amount >= 50000) {
      found.target = amount
    } else if (!current.monthly && amount < 50000) {
      found.monthly = amount
    }
  }

  if (expecting === 'liquidity' && !current.liquidity) {
    const liq = parseLiquidity(text)
    if (liq) found.liquidity = liq
  }

  // "hold" answers the risk question even when phrased minimally
  if (expecting === 'risk' && !found.risk && !current.risk) {
    if (/\b(hold|nothing|do nothing|leave it)\b/i.test(text)) found.risk = 'Moderate'
  }

  return found
}

const FIELD_KEYS = new Set(PROFILE_FIELDS.map((f) => f.key))

/** Keeps only known fields that aren't already captured, from whatever Claude's tool call returned. */
function sanitizeExtracted(extracted, current) {
  const found = {}
  if (!extracted || typeof extracted !== 'object') return found
  for (const [key, value] of Object.entries(extracted)) {
    if (!FIELD_KEYS.has(key)) continue
    if (current[key] !== null && current[key] !== undefined) continue
    if (value === null || value === undefined) continue
    found[key] = value
  }
  return found
}

async function callExtractionApi({ message, profile, expecting, history }) {
  const res = await fetch('/api/extract-profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message,
      profile,
      expecting,
      history: history.map((m) => ({ role: m.role, content: m.text })),
    }),
  })
  if (!res.ok) throw new Error(`extract-profile responded ${res.status}`)
  const data = await res.json()
  return { found: sanitizeExtracted(data.extracted, profile), reply: data.reply || null }
}

const ACK = {
  goal: (v) => `${v} — good, that gives the plan a shape.`,
  horizonYears: (v) => `${v} year${v === 1 ? '' : 's'} noted.`,
  maxHorizonYears: (v) => `${v} year${v === 1 ? '' : 's'} max, noted.`,
  target: (v) => `Target of ${inr(v)} noted.`,
  monthly: (v) => `${inr(v)} a month — that sits inside your surplus.`,
  risk: (v) => `That reads as a ${v.toLowerCase()} risk appetite.`,
  age: () => `Got it.`,
  liquidity: (v) => `${v} access need, noted.`,
}

const missingFields = (profile) => PROFILE_FIELDS.filter((f) => profile[f.key] === undefined || profile[f.key] === null)

/**
 * One conversational turn. Claude writes the actual reply — it has the full
 * conversation history, so it can fold several still-open questions into one
 * natural sentence and pick up whatever the user volunteers mid-message,
 * rather than marching through PROFILE_FIELDS one at a time. The deterministic
 * templates below only kick in if the API call itself fails (no key
 * configured, offline, etc.), so the flow still works either way.
 *
 * The profile only ever lives in memory (the app's store) — this screen
 * doesn't need to show the captured values back to the user, just confirm
 * once everything's in and hand off to the next screen for review.
 */
export async function extractProfile({ message, profile, expecting, history = [] }) {
  let found
  let modelReply = null
  try {
    const result = await callExtractionApi({ message, profile, expecting, history })
    found = result.found
    modelReply = result.reply
  } catch (err) {
    console.warn('LLM extraction unavailable, falling back to local parsing:', err)
    found = extractFields(message, expecting, profile)
  }

  const next = { ...profile, ...found }
  const missing = missingFields(next)
  const done = missing.length === 0

  let reply
  if (modelReply) {
    // trust Claude's own phrasing — it's instructed not to recite captured values, done or not
    reply = modelReply
  } else if (done) {
    reply = "Perfect — that's everything I need. I'll take you through to review it next."
  } else {
    const acks = Object.entries(found)
      .filter(([k]) => ACK[k])
      .map(([k, v]) => ACK[k](v))
    // offline fallback — no live model reply available
    reply = acks.length ? `${acks.join(' ')} ${missing[0].question}` : `Sorry, I didn't catch that. ${missing[0].question}`
  }

  return { profile: next, reply, done, expecting: done ? null : missing[0].key, captured: Object.keys(found) }
}

export const OPENING_MESSAGE = {
  role: 'assistant',
  text: "You've got about 4,400 a month sitting idle. Before I suggest anything — what are you saving for?",
  expecting: 'goal',
}
