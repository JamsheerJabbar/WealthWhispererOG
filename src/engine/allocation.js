/**
 * RISK_BANDS — used by ConfirmPlan.jsx's risk selector.
 *
 * This file used to also export a risk x horizon lookup table
 * (computeAllocation()) and SLEEVE_RETURNS for a 3-sleeve equity/debt/gold
 * deep dive. Both are retired: Screen 4 (InvestmentPlan.jsx) gets its target
 * allocation from the allocation agent (server/allocation_agent.py, via
 * POST /api/agent-allocation), which reasons across mutual-fund/stock/debt/
 * gold weightage instead, and Screen 6's projection now runs directly off
 * that agent output (see PortfolioInsights.jsx) rather than a separate
 * deep-dive engine. The old lookup table still exists server-side
 * (server/allocation.py, POST /api/compute-allocation) in case it's useful
 * again, just unused from the frontend now.
 */

export const RISK_BANDS = ['Conservative', 'Moderate', 'Aggressive']
