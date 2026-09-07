"""
explain_fund(fund, profile) — Screen 5's "why this fund for you" text, ported
from explainFund in src/llm/explain.js. Deterministic and rule-based: every
string is built from values the ranking step already computed (matchChecks,
components, sharpe, consistency). No model call.

Reworked alongside ranking.py's schema fix: "consistency" is now the share
of the 5 tracked years with a positive return (no benchmark data exists to
compare against anymore), and the old maxDrawdown-based volatility caveat is
replaced with the volatility figure itself, since maxDrawdown no longer
exists in funds.json.
"""


def explain_fund(fund: dict, profile: dict) -> dict:
    profile = profile or {}
    components = fund.get("components", {})
    checks = [{"ok": c["ok"], "label": c["label"]} for c in fund.get("matchChecks", [])]

    strengths = []
    if components.get("cost", 0) > 0.7:
        strengths.append(f"its {fund['expenseRatio']}% expense ratio is among the lowest in this bucket")
    if components.get("consistency", 0) > 0.7:
        strengths.append(f"{round(fund['consistency'] * 100)}% of its tracked years were positive")
    if components.get("riskAdjusted", 0) > 0.7:
        strengths.append(f"it returned {fund['sharpe']} points of excess return per unit of volatility")

    caveats = []
    if fund.get("volatility", 0) > 15:
        caveats.append(f"its returns have swung by about {fund['volatility']} points year to year — sizeable for a {profile.get('horizonYears')}-year goal")
    if fund.get("lockInMonths"):
        caveats.append(f"money is locked for {fund['lockInMonths'] // 12} years")
    if fund.get("expenseRatio", 0) > 0.9:
        caveats.append(f"at {fund['expenseRatio']}% it is a costly way to hold this exposure")

    strength_text = ", and ".join(strengths) if strengths else f"it gives clean {fund['category'].lower()} exposure"
    text = f"Ranked #{fund['rank']} for you because {strength_text}."
    if caveats:
        text += f" Worth knowing: {'; '.join(caveats)}."

    return {
        "text": text,
        "checks": checks,
        "grounding": [
            f"fundHouse = {fund.get('fundHouse')}",
            f"5yr avg return = {fund.get('avgReturn')}%",
            f"profile.risk = {profile.get('risk')}",
            f"profile.horizon = {profile.get('horizonYears')}y",
        ],
        "confidence": 0.94 if components.get("fit", 0) > 0.8 else 0.81,
    }
