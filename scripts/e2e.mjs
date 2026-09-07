/**
 * Walks the whole flow in a real browser, screen by screen, and shoots a
 * screenshot at each one. Fails loudly on any console error.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const BASE = 'http://localhost:5173'
const SHOTS = new URL('../shots/', import.meta.url).pathname
mkdirSync(SHOTS, { recursive: true })

const errors = []
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })

page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))

const shot = async (name) => {
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true })
  console.log(`  ✓ ${name}`)
}

const step = (n, what) => console.log(`\n[${n}] ${what}`)

try {
  // ── 1 Dashboard ──────────────────────────────────────────────────────
  step(1, 'Dashboard')
  await page.goto(BASE, { waitUntil: 'networkidle' })
  const surplus = await page.locator('.stat--accent .stat__value').innerText()
  const bullets = await page.locator('.insight-list li').count()
  console.log(`  surplus stat: ${surplus} · ${bullets} insight bullets`)
  await shot('01-dashboard')

  // ── 2 Chat ───────────────────────────────────────────────────────────
  step(2, 'Advisor chat — free-text extraction')
  await page.locator('.nudge').click()
  await page.waitForURL('**/chat')

  const replies = [
    'I want to buy a house in about 5 years',
    'Roughly 5 lakh',
    'I could do 4000 a month',
    "I'd hold and wait it out, I wouldn't sell",
    "No, I won't need to touch it",
  ]
  for (const text of replies) {
    await page.fill('.composer input', text)
    await page.click('.composer button[type=submit]')
    await page.waitForTimeout(1100)
    const filled = await page.locator('.profile-list .is-filled').count()
    console.log(`  "${text.slice(0, 34)}…" → ${filled}/6 captured`)
  }
  await shot('02-chat')

  const continueBtn = page.locator('.profile-foot .btn--primary')
  if (await continueBtn.isDisabled()) throw new Error('profile never completed — Continue still disabled')

  // ── 3 Confirm ────────────────────────────────────────────────────────
  step(3, 'Confirm')
  await continueBtn.click()
  await page.waitForURL('**/confirm')
  const rows = await page.locator('.confirm-list__row').allInnerTexts()
  rows.forEach((r) => console.log(`  ${r.replace(/\n/g, ' → ')}`))
  await shot('03-confirm')

  // ── 4 Allocation ─────────────────────────────────────────────────────
  step(4, 'Allocation + hover explanation')
  await page.click('.card__foot .btn--primary')
  await page.waitForURL('**/allocation')
  const splits = await page.locator('.alloc-card').allInnerTexts()
  splits.forEach((s) => console.log(`  ${s.split('\n').slice(0, 3).join(' ')}`))

  await page.locator('.alloc-card').first().locator('.hovercard__trigger').hover()
  await page.waitForSelector('.hovercard__text', { timeout: 4000 })
  console.log(`  hover: ${(await page.locator('.hovercard__text').innerText()).slice(0, 90)}…`)
  const grounding = await page.locator('.hovercard__grounding code').count()
  console.log(`  grounding chips: ${grounding}`)
  await shot('04-allocation')

  // ── 5 Funds ──────────────────────────────────────────────────────────
  step(5, 'Ranked funds + match hover')
  await page.locator('.alloc-card').first().locator('.btn--ghost').click()
  await page.waitForURL('**/funds/**')
  const funds = await page.locator('.fund').count()
  const top = await page.locator('.fund').first().innerText()
  console.log(`  ${funds} funds ranked · #1 = ${top.split('\n')[1]}`)

  await page.locator('.fund').first().locator('.hovercard__trigger').hover()
  await page.waitForSelector('.checklist', { timeout: 4000 })
  const checks = await page.locator('.checklist li').allInnerTexts()
  checks.forEach((c) => console.log(`    ${c}`))
  await shot('05-funds')

  await page.locator('.fund').first().locator('.fund__actions .btn').last().click()
  await page.waitForTimeout(200)

  // ── 6 Term & amount ──────────────────────────────────────────────────
  step(6, 'Term & amount')
  await page.click('.sticky-foot .btn--primary')
  await page.waitForURL('**/plan')
  const kv = await page.locator('.kv-list li').allInnerTexts()
  kv.forEach((k) => console.log(`  ${k.replace(/\n/g, ': ')}`))
  console.log(`  goal box: ${(await page.locator('.goal-box p').innerText()).slice(0, 110)}…`)

  // exercise the recompute — switch term and confirm the numbers move
  const before = await page.locator('.kv-list li').last().innerText()
  await page.locator('.radio-chip', { hasText: '7y' }).click()
  await page.waitForTimeout(350)
  const after = await page.locator('.kv-list li').last().innerText()
  if (before === after) throw new Error('changing term did not recompute the projection')
  console.log(`  term 5y→7y recomputed range: ${after.replace(/\n/g, ' ')}`)
  await page.locator('.radio-chip', { hasText: '5y' }).click()
  await page.waitForTimeout(300)
  await shot('06-term')

  // ── 7 Personal details ───────────────────────────────────────────────
  step(7, 'Personal details')
  await page.click('.sticky-foot .btn--primary')
  await page.waitForURL('**/details')
  await page.fill('.form-field input[placeholder="Your name"]', 'Jamsheer')
  await page.fill('.form-field input[placeholder="32"]', '34')
  await page.locator('.radio-chip', { hasText: '30%' }).click()
  await page.locator('.radio-chip', { hasText: 'Yes' }).click()
  await shot('07-details')

  // ── 8 Portfolio insights via MCP ─────────────────────────────────────
  step(8, 'MCP import + deep dive')
  await page.locator('.card__foot .btn', { hasText: 'Connect portfolio' }).click()
  await page.waitForURL('**/insights')
  await page.waitForSelector('.card--importing', { timeout: 2000 })
  console.log('  import spinner shown')
  await shot('08a-importing')

  await page.waitForSelector('.dive-grid', { timeout: 15000 })
  const signals = await page.locator('.signal').allInnerTexts()
  signals.forEach((s) => console.log(`  • ${s.split('\n')[0]}`))
  const cells = await page.locator('.dive-cell').allInnerTexts()
  cells.forEach((c) => console.log(`  ▸ ${c.split('\n').join(' = ')}`))
  await shot('08b-insights')

  // drill-down question
  step('8b', 'Grounded drill-down')
  await page.locator('.chip').first().click()
  await page.waitForSelector('.ask-answer p', { timeout: 6000 })
  console.log(`  Q: ${await page.locator('.ask-thread .bubble--user').innerText()}`)
  console.log(`  A: ${(await page.locator('.ask-answer p').first().innerText()).slice(0, 160)}…`)
  await shot('08c-drilldown')

  // ── guard check ──────────────────────────────────────────────────────
  step('guard', 'Deep link without state redirects')
  const fresh = await browser.newPage()
  await fresh.goto(`${BASE}/insights`, { waitUntil: 'networkidle' })
  console.log(`  /insights on a cold session → ${new URL(fresh.url()).pathname}`)
  await fresh.close()
} finally {
  await browser.close()
}

console.log(`\n${errors.length ? `✗ ${errors.length} console error(s):` : '✓ no console errors'}`)
errors.forEach((e) => console.log(`  ${e}`))
process.exit(errors.length ? 1 : 0)
