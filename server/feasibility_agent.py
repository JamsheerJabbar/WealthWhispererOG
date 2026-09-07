"""
The feasibility agent — Screen 3+ (post-extraction). For asset-purchase-style
goals (vehicle, property, business), this runs a real multi-turn tool-use
loop with Claude:

  1. search_asset_options — query our mock vendor catalogs (vendor_data.py)
     for a specific variant/option matching the goal description.
  2. The model reasons about feasibility itself: given the user's age and
     monthly surplus, it constructs a comfortable min/max budget range (using
     the age-band heuristics below — this reasoning is deliberately left to
     the model, not a fixed formula, since "how fast does surplus grow" is a
     fuzzy, person-specific judgment call, not something to hard-code).
  3. If the top option doesn't fit that range, it searches again with a
     cheaper/smaller description and re-checks — repeating until something
     fits or the iteration budget runs out.
  4. finalize_assessment — ends the loop with the selected option, the
     feasibility range, a 0-100 score, and a plain-language explanation.

Every search_asset_options call is logged into a trace so the caller (and,
eventually, the UI) can show the agent's work — same "grounding" principle
used everywhere else in this app.
"""

import json
from typing import Optional

from vendor_data import search_asset_options

MAX_ITERATIONS = 5


def build_search_tool() -> dict:
    return {
        "name": "search_asset_options",
        "description": (
            "Searches our vendor catalog for options matching a query, returned sorted priciest-first with a "
            "'scale' ordinal. If the affordable ones aren't visible in the results, or nothing in the returned "
            "list fits the feasibility range you've established, call this again with a smaller/cheaper "
            "description (a lower trim, a smaller city-tier, a smaller property type, a smaller business scale)."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "assetType": {"type": "string", "enum": ["vehicle", "property", "business"]},
                "query": {
                    "type": "string",
                    "description": (
                        "Free-text description of what to search for, e.g. 'compact SUV', '2BHK apartment', "
                        "'quick-service restaurant franchise'. Narrow it (cheaper/smaller) on a repeat call."
                    ),
                },
                "location": {
                    "type": "string",
                    "description": "City — used for vehicle on-road pricing and property pricing. Omit for business.",
                },
            },
            "required": ["assetType", "query"],
            "additionalProperties": False,
        },
    }


def build_finalize_tool() -> dict:
    return {
        "name": "finalize_assessment",
        "description": (
            "Ends the research loop with your final answer, once you've settled on a specific option that best "
            "fits — or is the closest achievable fit within — the user's feasibility range."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "selectedOption": {
                    "type": "string",
                    "description": "Name/description of the specific variant or option you settled on.",
                },
                "selectedPrice": {"type": "number", "description": "Its price in Indian Rupees."},
                "minFeasibleBudget": {
                    "type": "number",
                    "description": (
                        "The lower end of a comfortable spending band for this goal — a price at or above this "
                        "is where the scoring treats things as solidly affordable, not a strict cutoff. A "
                        "selectedPrice below this is still absolutely a fit — there's no such thing as too "
                        "affordable — it should just score high (it's easily within reach)."
                    ),
                },
                "maxFeasibleBudget": {
                    "type": "number",
                    "description": (
                        "Upper bound (₹) of what this user could realistically grow into affording by their "
                        "horizon, accounting for how their surplus is likely to grow given their age. This IS "
                        "the real affordability ceiling."
                    ),
                },
                "feasibilityScore": {
                    "type": "number",
                    "description": (
                        "0-100. 100 = at or below minFeasibleBudget (easily affordable). Scores taper down as "
                        "selectedPrice climbs from minFeasibleBudget toward maxFeasibleBudget (still a fit, but "
                        "more of a stretch). If selectedPrice exceeds maxFeasibleBudget, score should be well "
                        "below 50, scaling down the further past it the price sits."
                    ),
                },
                "fits": {
                    "type": "boolean",
                    "description": (
                        "True whenever selectedPrice <= maxFeasibleBudget (being cheaper than expected is "
                        "always a fit). False only when selectedPrice exceeds maxFeasibleBudget."
                    ),
                },
                "explanation": {
                    "type": "string",
                    "description": (
                        "2-4 plain-language sentences for the user: reference their age-driven surplus "
                        "trajectory and how the price compares to it. No jargon, no raw formulas."
                    ),
                },
            },
            "required": [
                "selectedOption",
                "selectedPrice",
                "minFeasibleBudget",
                "maxFeasibleBudget",
                "feasibilityScore",
                "fits",
                "explanation",
            ],
            "additionalProperties": False,
        },
    }


def build_agent_system_prompt(
    goal: str,
    goal_description: str,
    age: Optional[float],
    monthly_surplus: Optional[float],
    horizon_years: Optional[float],
    location: str,
) -> str:
    return f"""You are a research agent for a wealth-planning app. The user's goal has already been categorized as \
"{goal}" and they described it as: "{goal_description}". Your job: find a specific, real-world-priced option for \
this goal, judge whether it's realistically affordable for this person, and — if not — find one that is.

Their details:
- Age: {age if age is not None else "not given"}
- Location: {location or "not given"}
- Current monthly investable surplus: {monthly_surplus if monthly_surplus is not None else "not given"}
- Horizon for this goal: {horizon_years if horizon_years is not None else "not given"} years

How to build the feasibility range (this is a judgment call — you make it, there's no fixed formula):
Someone's monthly surplus tends to grow over their career, and how much it grows depends heavily on age:
- Under 40: surplus can increase rapidly over the years (raises, promotions, career growth still ahead).
- Roughly 40-45: growth starts slowing — treat this as a transitional band between rapid and minimal growth.
- Above 45: surplus growth is very little from here on.
- Above 60: surplus growth is essentially flat — assume little to no further increase.
Weigh their age against this, then reason about a realistic min/max budget range: the minimum is what they could \
stretch to today or soon; the maximum is what their surplus, compounded toward this goal over their horizon, could \
realistically reach given how much room their age band leaves for growth. Be a realistic, slightly conservative \
judge — don't inflate the max just to make an expensive option "fit".

Your process, using the tools available:
1. Call search_asset_options with the assetType implied by the goal category ("{goal}" → vehicle, property, or \
business) and a query drawn from what they actually described (variant, size, type — read the goal description \
for specifics like a model, BHK count, or business type).
2. Build your feasibility range as above.
3. Check the returned option(s) against that range. If the closest realistic match doesn't fit, call \
search_asset_options again with a smaller/cheaper query — a lower trim, smaller property, smaller business scale \
— and re-check. Repeat up to a few times.
4. Once you've settled on the best fit (or the closest achievable one if nothing fits), call finalize_assessment. \
Do this even if nothing you found fits — pick the closest option and report fits=false honestly.

Never call finalize_assessment without having called search_asset_options at least once."""


def _run_search(tool_input: dict) -> dict:
    return {
        "query": tool_input.get("query"),
        "assetType": tool_input.get("assetType"),
        "location": tool_input.get("location"),
        "options": search_asset_options(
            tool_input.get("assetType"),
            tool_input.get("query", ""),
            tool_input.get("location"),
        ),
    }


def run_feasibility_agent(
    client,
    model: str,
    goal: str,
    goal_description: str,
    age: Optional[float],
    monthly_surplus: Optional[float],
    horizon_years: Optional[float],
    location: str,
) -> dict:
    system = build_agent_system_prompt(goal, goal_description, age, monthly_surplus, horizon_years, location)
    tools = [build_search_tool(), build_finalize_tool()]
    messages = [{"role": "user", "content": f'Assess feasibility for this goal: "{goal_description}"'}]
    trace = []

    for _ in range(MAX_ITERATIONS):
        response = client.messages.create(
            model=model,
            max_tokens=1024,
            system=system,
            messages=messages,
            tools=tools,
            tool_choice={"type": "any"},
        )
        messages.append({"role": "assistant", "content": response.content})

        tool_results = []
        for block in response.content:
            if block.type != "tool_use":
                continue
            if block.name == "finalize_assessment":
                return {"result": block.input, "trace": trace}
            if block.name == "search_asset_options":
                search_result = _run_search(block.input)
                trace.append(search_result)
                tool_results.append(
                    {"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(search_result)}
                )

        if not tool_results:
            break  # model produced neither a finalize nor a search — nothing left to continue on
        messages.append({"role": "user", "content": tool_results})

    # Iteration budget exhausted without a finalize call — force one more turn
    # that can only end the loop, so the caller still gets a real answer.
    messages.append(
        {"role": "user", "content": "You're out of search turns. Call finalize_assessment now with your best answer."}
    )
    response = client.messages.create(
        model=model,
        max_tokens=1024,
        system=system,
        messages=messages,
        tools=[build_finalize_tool()],
        tool_choice={"type": "tool", "name": "finalize_assessment"},
    )
    final = next((b for b in response.content if b.type == "tool_use"), None)
    return {"result": final.input if final else None, "trace": trace}
