/**
 * Single store for the whole flow — profile, plan, selection and portfolio.
 * Screens read from here rather than passing state down a chain of routes,
 * which keeps the screens independently reachable during development.
 */
import { createContext, useContext, useMemo, useReducer } from 'react'
import transactions from '../data/transactions.json'
import fundsData from '../data/funds.json'
import { computeInsights } from '../engine/insights'
import { OPENING_MESSAGE } from '../llm/extractProfile'

const AppContext = createContext(null)

const initialState = {
  // Screen 2 — kept for the dormant conversational flow (AdvisorChat.jsx),
  // not used by the current form-based intake (GoalIntake.jsx)
  messages: [{ id: 'm0', role: 'assistant', text: OPENING_MESSAGE.text }],
  expecting: OPENING_MESSAGE.expecting,
  // Screen 2 — the free-text goal description, kept for grounding/audit
  goalDescription: '',
  // Screen 2 — the feasibility agent's result, for goal categories with vendor
  // coverage (House/Vehicle/Business purchase). Null when not applicable.
  feasibility: null,
  profile: {
    goal: null,
    horizonYears: null,
    maxHorizonYears: null,
    target: null,
    monthly: null,
    risk: null,
    age: null,
    liquidity: null,
  },
  profileConfirmed: false,
  // Screen 4 — the allocation agent's result (server/allocation_agent.py) and
  // the per-category ranked fund lists it's shown alongside. Cached here once
  // fetched so navigating away and back doesn't re-run the ~15s agent pipeline.
  investmentPlan: null,
  rankedFunds: { equity: [], debt: [], gold: [] },
  selectedFundId: null,
  // Screen 5 (Term & Amount)
  plan: { termYears: null, monthly: null },
  // Screen 2 — name/location captured on the intake form; taxBracket/hasExisting on Screen 3
  personal: { name: '', location: '', taxBracket: '', hasExisting: null },
  personalComplete: false,
  // Screen 3 — imported portfolio overview (consent-gated), consumed by the
  // allocation agent and (eventually) Screen 6's deep dive
  portfolio: null,
  // Screen 6 — RAG document Q&A session (server/document_store.py). Kept here
  // rather than local component state so re-visiting the screen doesn't lose
  // already-uploaded documents; the server-side session itself is in-memory
  // and resets if the backend restarts.
  documentSessionId: null,
  documents: [],
}

function reducer(state, action) {
  switch (action.type) {
    case 'chat/append':
      return { ...state, messages: [...state.messages, action.message] }
    case 'chat/turn':
      return {
        ...state,
        messages: [...state.messages, action.message],
        profile: action.profile,
        expecting: action.expecting,
      }
    case 'profile/set':
      return { ...state, profile: { ...state.profile, ...action.patch } }
    case 'intake/submit':
      // One atomic update from the form-based intake screen — name, location,
      // the free-text goal, extracted profile, and (when applicable) the
      // feasibility agent's result all land together, since (unlike the old
      // chat) there's no incremental turn-by-turn fill.
      return {
        ...state,
        personal: { ...state.personal, name: action.name, location: action.location },
        goalDescription: action.goalDescription,
        feasibility: action.feasibility ?? null,
        profile: { ...state.profile, ...action.profile },
      }
    case 'profile/confirm':
      return { ...state, profileConfirmed: true }
    case 'investmentPlan/set':
      return { ...state, investmentPlan: action.plan, rankedFunds: action.rankedFunds }
    case 'fund/select':
      return { ...state, selectedFundId: action.fundId }
    case 'plan/set':
      return { ...state, plan: { ...state.plan, ...action.patch } }
    case 'personal/set':
      return { ...state, personal: { ...state.personal, ...action.patch } }
    case 'personal/complete':
      return { ...state, personalComplete: true }
    case 'portfolio/set':
      return { ...state, portfolio: action.portfolio }
    case 'documents/added':
      return {
        ...state,
        documentSessionId: action.sessionId,
        documents: [...state.documents, ...action.documents],
      }
    case 'documents/removed':
      return { ...state, documents: state.documents.filter((d) => d.id !== action.documentId) }
    case 'reset':
      return { ...initialState, messages: [...initialState.messages] }
    default:
      return state
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState)

  // ── derived, deterministic ───────────────────────────────────────────
  const insights = useMemo(() => computeInsights(transactions), [])

  const selectedFund = useMemo(() => {
    if (!state.selectedFundId) return null
    const all = [...state.rankedFunds.equity, ...state.rankedFunds.debt, ...state.rankedFunds.gold]
    return all.find((f) => f.id === state.selectedFundId) ?? null
  }, [state.selectedFundId, state.rankedFunds])

  const profileComplete = useMemo(
    () => Object.values(state.profile).every((v) => v !== null && v !== undefined),
    [state.profile],
  )

  const value = useMemo(
    () => ({
      ...state,
      dispatch,
      funds: fundsData,
      transactions,
      insights,
      selectedFund,
      profileComplete,
    }),
    [state, insights, selectedFund, profileComplete],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>')
  return ctx
}
