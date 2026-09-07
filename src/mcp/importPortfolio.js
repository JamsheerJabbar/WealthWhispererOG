/**
 * Portfolio overview import — Screen 3, right after consent.
 *
 * Calls the Python backend (server/portfolio_data.py via POST
 * /api/import-portfolio), which picks a random mock portfolio each time —
 * standing in for a real, consent-gated broker/RTA read until that's built.
 * Reports progress through the stages an agent doing this for real would go
 * through, so the loading screen is honest about what it's "doing" even
 * though today it's just this one call — the fuller agentic version (actually
 * reasoning over the import, not just fetching it) comes later.
 */
import localPortfolios from '../data/portfolios.json'

export const IMPORT_STAGES = [
  { key: 'connect', label: 'Connecting to your linked accounts', ms: 700 },
  { key: 'auth', label: 'Requesting read-only access', ms: 550 },
  { key: 'fetch', label: 'Fetching your portfolio overview', ms: 900 },
  { key: 'normalise', label: 'Reconciling holdings against the fund universe', ms: 550 },
]

async function fetchPortfolio() {
  const res = await fetch('/api/import-portfolio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  })
  if (!res.ok) throw new Error(`import-portfolio responded ${res.status}`)
  return res.json()
}

function randomLocalPortfolio() {
  const all = localPortfolios.portfolios
  return all[Math.floor(Math.random() * all.length)]
}

/**
 * @param {(stage, index) => void} onStage called as each stage begins
 * @returns the imported portfolio overview
 */
export async function importPortfolio(onStage) {
  const stages = (async () => {
    for (let i = 0; i < IMPORT_STAGES.length; i++) {
      onStage?.(IMPORT_STAGES[i], i)
      await new Promise((r) => setTimeout(r, IMPORT_STAGES[i].ms))
    }
  })()

  const fetchWithFallback = fetchPortfolio().catch((err) => {
    console.warn('Portfolio import API unavailable, using local mock data:', err)
    return randomLocalPortfolio()
  })

  const [data] = await Promise.all([fetchWithFallback, stages])
  return data
}
