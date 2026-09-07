/**
 * Checks the extraction layer against the phrasings a real user would type —
 * especially negation, which is where a keyword matcher breaks first.
 */
import { extractFields } from '../src/llm/extractProfile.js'

let failed = 0
const check = (label, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : `\n      got ${JSON.stringify(actual)} want ${JSON.stringify(expected)}`}`)
}

console.log('\nrisk — negation must not flip the reading')
const risk = (s) => extractFields(s, 'risk', {}).risk
check('"I\'d hold and wait it out, I wouldn\'t sell"', risk("I'd hold and wait it out, I wouldn't sell"), 'Moderate')
check('"I would sell immediately"', risk('I would sell immediately'), 'Conservative')
check('"I\'d probably panic"', risk("I'd probably panic"), 'Conservative')
check('"I\'d buy more at that price"', risk("I'd buy more at that price"), 'Aggressive')
check('"I would never sell" (a hold, stated in the negative)', risk('I would never sell'), 'Moderate')
check('"not sure honestly" (no signal → re-ask)', risk('not sure honestly'), undefined)
check('"sit tight"', risk('sit tight'), 'Moderate')

console.log('\namounts — Indian notation and context')
const amt = (s, expecting, cur = {}) => extractFields(s, expecting, cur)
check('"5 lakh" as target', amt('Roughly 5 lakh', 'target').target, 500000)
check('"500k" as target', amt('about 500k', 'target').target, 500000)
check('"1.2 crore" as target', amt('1.2 crore', 'target').target, 12000000)
check('"4000 a month" → monthly', amt('I could do 4000 a month', 'monthly').monthly, 4000)
check('"12,00,000" grouped digits', amt('12,00,000', 'target').target, 1200000)
check('bare "4000" while asked monthly', amt('4000', 'monthly').monthly, 4000)
check('"₹6,000/mo" mid-sentence', amt('maybe ₹6,000/mo', 'monthly').monthly, 6000)

console.log('\nhorizon')
const hz = (s) => extractFields(s, 'horizonYears', {}).horizonYears
check('"in ~5 years"', hz('A house in ~5 years'), 5)
check('"five years"', hz('about five years'), 5)
check('"18 months"', hz('18 months'), 1.5)
check('"by 2031"', hz('by 2031'), 2031 - new Date().getFullYear())

console.log('\ngoal + liquidity')
check('house goal', extractFields('a house in 5 years', 'goal', {}).goal, 'House purchase')
check("child's education", extractFields('my daughter\'s college', 'goal', {}).goal, "Child's education")
check('liquidity "no"', extractFields("No, I won't need it", 'liquidity', {}).liquidity, 'Low')
check('liquidity "maybe"', extractFields('maybe, not sure', 'liquidity', {}).liquidity, 'Medium')

console.log('\nage — only read when asked, never mistaken for an amount')
const age = (s) => extractFields(s, 'age', {}).age
check('bare "34" while asked age', age('34'), 34)
check('"I\'m 41 years old"', age("I'm 41 years old"), 41)
check('age question does not fall through to amount parsing', extractFields('34', 'age', {}).target, undefined)

console.log('\nmax commitment horizon — distinct from the goal horizon')
check(
  '"3 years" answers maxHorizonYears, not horizonYears, once horizon is set',
  extractFields('3 years', 'maxHorizonYears', { horizonYears: 5 }),
  { maxHorizonYears: 3 },
)
check(
  'does not overwrite an already-captured maxHorizonYears',
  extractFields('3 years', 'maxHorizonYears', { horizonYears: 5, maxHorizonYears: 4 }),
  {},
)

console.log(`\n${failed ? `✗ ${failed} failing` : '✓ all extraction checks pass'}`)
process.exit(failed ? 1 : 0)
