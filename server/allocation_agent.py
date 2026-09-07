"""
The allocation agent — decides how a person's money should actually be
split, not just by risk x horizon (that's allocation.py's job) but across
four *vehicle types*: mutual funds, direct stocks, debt, and gold, weighing
in their existing portfolio. Four steps:

  1. Agent 1 (LLM, single tool call) — reasons about the ideal weightage for
     THIS goal, factoring in goal safety, age, surplus, AND their current
     concentration (if they're already heavy in stocks, it's the model's
     call whether to reinforce or diversify away from that).
  2. Agent 2 (LLM, single tool call) — the same reasoning, but assuming a
     clean slate: no existing portfolio at all. Runs concurrently with
     Agent 1 (asyncio.gather over asyncio.to_thread, since the Anthropic
     client here is synchronous).
  3. Deterministic blend of Agent 1 + Agent 2 — no model call. The blend
     weight toward Agent 1 (the current-portfolio-aware one) scales with how
     much of the eventual pool is already sitting in the current portfolio
     vs. still to be built from surplus: a large existing corpus pulls the
     blend toward Agent 1's real-world-adjusted call; a near-empty portfolio
     pulls it toward Agent 2's clean-slate ideal (there's nothing to weight
     toward yet).
  4. Agent 4 (LLM, multi-turn tool loop) — decides HOW to close the gap
     between current and target allocation (divert future surplus only, or
     sell and reinvest existing holdings), using rank_funds (ranking.py) as
     a tool to find a specific real fund recommendation.

Finishes with a deterministic SIP projection (projection.py) for the
blended target allocation, so the caller gets an estimated time-to-goal and
expected growth alongside the plan.
"""

import asyncio
import json
from typing import Optional

from current_holdings import compute_current_allocation
from portfolio_data import load_funds
from projection import project_plan
from ranking import rank_funds

VEHICLE_KEYS = ["mutualFund", "stock", "debt", "gold"]

# Expected long-run return per vehicle, for the final projection's blended rate.
VEHICLE_RETURNS = {"mutualFund": 12.0, "stock": 14.0, "debt": 7.0, "gold": 9.0}


# ── Agents 1 & 2 — weightage reasoning ──────────────────────────────────

def build_weightage_tool(name: str, description: str) -> dict:
    return {
        "name": name,
        "description": description,
        "input_schema": {
            "type": "object",
            "properties": {
                "mutualFund": {"type": "number", "description": "% weight for mutual funds (professionally managed, diversified). 0-100."},
                "stock": {"type": "number", "description": "% weight for direct stock-picking. 0-100."},
                "debt": {"type": "number", "description": "% weight for debt instruments. 0-100."},
                "gold": {"type": "number", "description": "% weight for gold. 0-100."},
                "reasoning": {"type": "string", "description": "2-3 plain-language sentences explaining the call."},
            },
            "required": ["mutualFund", "stock", "debt", "gold", "reasoning"],
            "additionalProperties": False,
        },
    }


def build_agent1_system_prompt(
    goal: str, goal_description: str, age: Optional[float], horizon_years: Optional[float],
    monthly_surplus: Optional[float], risk: str, current_allocation: dict,
) -> str:
    return f"""You are a wealth-planning agent deciding how a person's investable money should be split across four \
vehicle types — mutual funds, direct stocks, debt, and gold — specifically for this goal.

Goal: "{goal}" — described as: "{goal_description}"
Age: {age}, Risk appetite: {risk}, Horizon: {horizon_years} years, Monthly surplus: ₹{monthly_surplus}

Their CURRENT portfolio (percent of current value, already invested):
- Mutual funds: {current_allocation['mutualFund']}%
- Direct stocks: {current_allocation['stock']}%
- Debt: {current_allocation['debt']}%
- Gold: {current_allocation['gold']}%
(Total currently invested: ₹{current_allocation['total']})

Reason about the right weightage considering ALL of:
- How safe this goal needs the money to be. A long-term, high-stakes commitment (like a house) generally favors \
the diversification and professional management of mutual funds over concentrated stock-picking risk; a shorter \
or more flexible goal can tolerate more direct-stock exposure.
- Age — more room to recover from stock-picking mistakes when younger, less as retirement nears.
- Their existing concentration. If they're already heavily in one vehicle type, it's your call whether that's a \
reason to reinforce it (shown skill/preference, already comfortable with the risk) or to diversify away from it \
(concentration risk) — there's no fixed rule, weigh it against everything else about this goal and person.
- Surplus size and horizon — how much room there is to build meaningfully into any single vehicle.

Call record_weightage with your decision. The four percentages must sum to 100."""


def build_agent2_system_prompt(
    goal: str, goal_description: str, age: Optional[float], horizon_years: Optional[float],
    monthly_surplus: Optional[float], risk: str,
) -> str:
    return f"""You are a wealth-planning agent deciding the textbook-ideal split of investable money across four \
vehicle types — mutual funds, direct stocks, debt, and gold — for this goal.

Goal: "{goal}" — described as: "{goal_description}"
Age: {age}, Risk appetite: {risk}, Horizon: {horizon_years} years, Monthly surplus: ₹{monthly_surplus}

Assume this person has ZERO existing investments — a completely clean slate. Ignore any notion of an existing \
portfolio; there isn't one to weigh in. Given only their goal, age, risk appetite, horizon and surplus, decide the \
ideal weightage considering:
- How safe this goal needs the money to be — a long-term, high-stakes commitment (like a house) generally favors \
mutual funds over concentrated stock-picking; a shorter or more flexible goal can tolerate more direct-stock risk.
- Age — more room to recover from stock-picking mistakes when younger, less as retirement nears.
- Surplus size and horizon — how much room there is to build meaningfully into any single vehicle.

Call record_weightage with your decision. The four percentages must sum to 100."""


def _run_agent1_sync(client, model: str, goal, goal_description, age, horizon_years, monthly_surplus, risk, current_allocation) -> dict:
    response = client.messages.create(
        model=model,
        max_tokens=768,
        system=build_agent1_system_prompt(goal, goal_description, age, horizon_years, monthly_surplus, risk, current_allocation),
        messages=[{"role": "user", "content": f'Decide the weightage for: "{goal_description}"'}],
        tools=[build_weightage_tool("record_weightage", "Records the reasoned, current-portfolio-aware weightage.")],
        tool_choice={"type": "tool", "name": "record_weightage"},
    )
    tool_use = next((b for b in response.content if b.type == "tool_use"), None)
    if tool_use is None:
        raise RuntimeError("agent1 did not return a weightage")
    return tool_use.input


def _run_agent2_sync(client, model: str, goal, goal_description, age, horizon_years, monthly_surplus, risk) -> dict:
    response = client.messages.create(
        model=model,
        max_tokens=768,
        system=build_agent2_system_prompt(goal, goal_description, age, horizon_years, monthly_surplus, risk),
        messages=[{"role": "user", "content": f'Decide the clean-slate ideal weightage for: "{goal_description}"'}],
        tools=[build_weightage_tool("record_weightage", "Records the reasoned, clean-slate-ideal weightage.")],
        tool_choice={"type": "tool", "name": "record_weightage"},
    )
    tool_use = next((b for b in response.content if b.type == "tool_use"), None)
    if tool_use is None:
        raise RuntimeError("agent2 did not return a weightage")
    return tool_use.input


# ── Agent 3 — deterministic blend, no model call ────────────────────────

def blend_allocations(agent1: dict, agent2: dict, current_total: float, monthly_surplus: float, horizon_years: float) -> dict:
    projected_new = (monthly_surplus or 0) * (horizon_years or 0) * 12
    denom = current_total + projected_new
    agent1_weight = current_total / denom if denom > 0 else 0.5
    agent1_weight = min(0.85, max(0.15, agent1_weight))  # always keep both voices in the room
    agent2_weight = 1 - agent1_weight

    blended = {k: agent1[k] * agent1_weight + agent2[k] * agent2_weight for k in VEHICLE_KEYS}
    total = sum(blended.values())
    if total > 0:
        blended = {k: round(v / total * 100, 1) for k, v in blended.items()}

    return {**blended, "agent1Weight": round(agent1_weight, 2), "agent2Weight": round(agent2_weight, 2)}


# ── Agent 4 — rebalancing strategy + fund selection ─────────────────────

def build_rank_funds_tool() -> dict:
    return {
        "name": "rank_funds_by_risk",
        "description": (
            "Ranks equity mutual funds on our deterministic blend (risk-adjusted return, consistency, cost, fit) "
            "for a given risk band. Use this to find a specific real fund to recommend."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"riskBand": {"type": "string", "enum": ["Conservative", "Moderate", "Aggressive"]}},
            "required": ["riskBand"],
            "additionalProperties": False,
        },
    }


def build_rebalance_tool() -> dict:
    return {
        "name": "finalize_rebalancing_plan",
        "description": "Ends the analysis with your rebalancing recommendation.",
        "input_schema": {
            "type": "object",
            "properties": {
                "strategy": {
                    "type": "string",
                    "enum": ["divert_surplus_only", "sell_and_reinvest", "mixed"],
                    "description": (
                        "divert_surplus_only: keep existing holdings as-is, just direct future surplus "
                        "differently. sell_and_reinvest: sell some existing holdings and reinvest into the "
                        "recommended fund. mixed: some of both."
                    ),
                },
                "recommendedFund": {"type": "string", "description": "Name of the specific fund you recommend, from rank_funds_by_risk results."},
                "recommendedFundRiskBand": {"type": "string", "enum": ["Conservative", "Moderate", "Aggressive"]},
                "amountToRedirect": {"type": "number", "description": "₹ to sell and reinvest from existing holdings. 0 if divert_surplus_only."},
                "explanation": {
                    "type": "string",
                    "description": "2-4 plain-language sentences: what to actually do and why, referencing the gap between current and target allocation.",
                },
            },
            "required": ["strategy", "recommendedFund", "recommendedFundRiskBand", "amountToRedirect", "explanation"],
            "additionalProperties": False,
        },
    }


def build_agent4_system_prompt(current_allocation: dict, target_allocation: dict, monthly_surplus, horizon_years) -> str:
    return f"""You are deciding how to actually move this person from their current portfolio to their target \
allocation.

Current (% of ₹{current_allocation['total']} currently invested): mutual funds {current_allocation['mutualFund']}%, \
stocks {current_allocation['stock']}%, debt {current_allocation['debt']}%, gold {current_allocation['gold']}%
Target: mutual funds {target_allocation['mutualFund']}%, stocks {target_allocation['stock']}%, debt \
{target_allocation['debt']}%, gold {target_allocation['gold']}%
Monthly surplus available to direct: ₹{monthly_surplus}, over a {horizon_years}-year horizon.

Decide: can this gap be closed just by directing future surplus into the underweight vehicle \
(divert_surplus_only), or is the current concentration skewed enough that some existing holdings should be sold \
and reinvested (sell_and_reinvest), or a mix of both (mixed)? There's no fixed rule — weigh the size of the gap \
against the surplus and horizon to judge whether surplus alone closes it in reasonable time.

Use rank_funds_by_risk to find a specific real fund — pick a risk band that matches what the target allocation \
calls for (more debt-heavy target -> lean Conservative; equity-heavy and stretching for growth -> lean \
Aggressive). Then call finalize_rebalancing_plan with your recommendation."""


def run_rebalancing_agent(client, model: str, current_allocation: dict, target_allocation: dict, monthly_surplus, horizon_years, profile: dict) -> dict:
    system = build_agent4_system_prompt(current_allocation, target_allocation, monthly_surplus, horizon_years)
    tools = [build_rank_funds_tool(), build_rebalance_tool()]
    messages = [{"role": "user", "content": "Decide the rebalancing plan and recommend a specific fund."}]
    trace = []

    for _ in range(4):
        response = client.messages.create(model=model, max_tokens=1024, system=system, messages=messages, tools=tools, tool_choice={"type": "any"})
        messages.append({"role": "assistant", "content": response.content})

        tool_results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            if block.name == "finalize_rebalancing_plan":
                return {"result": block.input, "trace": trace}
            if block.name == "rank_funds_by_risk":
                risk_band = block.input.get("riskBand")
                ranked = rank_funds(load_funds(), "equity", {**profile, "risk": risk_band})[:5]
                summary = [
                    {"name": f["name"], "score": f["score"], "riskAppetite": f["riskAppetite"], "expenseRatio": f["expenseRatio"]}
                    for f in ranked
                ]
                trace.append({"riskBand": risk_band, "funds": summary})
                tool_results.append({"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(summary)})

        if not tool_results:
            break
        messages.append({"role": "user", "content": tool_results})

    messages.append({"role": "user", "content": "You're out of turns. Call finalize_rebalancing_plan now with your best answer."})
    response = client.messages.create(
        model=model, max_tokens=1024, system=system, messages=messages,
        tools=[build_rebalance_tool()], tool_choice={"type": "tool", "name": "finalize_rebalancing_plan"},
    )
    final = next((b for b in response.content if b.type == "tool_use"), None)
    return {"result": final.input if final else None, "trace": trace}


# ── Orchestrator ─────────────────────────────────────────────────────────

async def run_allocation_agent(
    client, model: str, *, goal: str, goal_description: str, age: Optional[float], horizon_years: Optional[float],
    monthly_surplus: Optional[float], risk: str, portfolio: Optional[dict], target: Optional[float] = None,
) -> dict:
    current_allocation = compute_current_allocation(portfolio)

    agent1_result, agent2_result = await asyncio.gather(
        asyncio.to_thread(_run_agent1_sync, client, model, goal, goal_description, age, horizon_years, monthly_surplus, risk, current_allocation),
        asyncio.to_thread(_run_agent2_sync, client, model, goal, goal_description, age, horizon_years, monthly_surplus, risk),
    )

    blended = blend_allocations(agent1_result, agent2_result, current_allocation["total"], monthly_surplus, horizon_years)
    target_allocation = {k: blended[k] for k in VEHICLE_KEYS}

    profile_for_ranking = {"risk": risk, "horizonYears": horizon_years, "liquidity": "Low", "monthly": monthly_surplus}
    rebalancing = await asyncio.to_thread(
        run_rebalancing_agent, client, model, current_allocation, target_allocation, monthly_surplus, horizon_years, profile_for_ranking
    )

    blended_return = sum((target_allocation[k] / 100) * VEHICLE_RETURNS[k] for k in VEHICLE_KEYS)
    plan = project_plan(
        monthly=monthly_surplus or 0,
        years=horizon_years or 5,
        expected_return=round(blended_return, 2),
        target=target,
        lump_sum=current_allocation["total"],
    )

    return {
        "currentAllocation": current_allocation,
        "agent1": {"weightage": {k: agent1_result[k] for k in VEHICLE_KEYS}, "reasoning": agent1_result.get("reasoning")},
        "agent2": {"weightage": {k: agent2_result[k] for k in VEHICLE_KEYS}, "reasoning": agent2_result.get("reasoning")},
        "targetAllocation": blended,
        "rebalancing": rebalancing["result"],
        "rebalancingTrace": rebalancing["trace"],
        "projection": {
            "expectedReturn": round(blended_return, 2),
            "invested": plan["invested"],
            "existingCorpus": current_allocation["total"],
            "scenarios": plan["scenarios"],
            "goal": plan["goal"],
        },
    }
