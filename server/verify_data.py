"""
Data integrity checks for the fund universe and the mock portfolio-import
API, ported from src/engine/verify-data.ts. Run directly:

    cd app/server && python3 verify_data.py
"""

import sys

from portfolio_data import import_portfolio, list_portfolios, load_funds
from stock_data import load_stocks

failures = 0


def check(name: str, cond: bool, detail: str = "") -> None:
    global failures
    if not cond:
        failures += 1
    status = "PASS" if cond else "FAIL"
    suffix = f" — {detail}" if detail else ""
    print(f"  [{status}] {name}{suffix}")


def main() -> int:
    print("\n=== FUND UNIVERSE ===")
    funds = load_funds()
    by_class = {"equity": 0, "debt": 0, "gold": 0}
    for f in funds:
        by_class[f["assetClass"]] += 1
    print(f"  {len(funds)} funds — equity {by_class['equity']}, debt {by_class['debt']}, gold {by_class['gold']}")
    check("all 3 classes present", by_class["equity"] > 0 and by_class["debt"] > 0 and by_class["gold"] > 0)
    check("every fund has 5yr history", all(len(f["history"]) == 5 for f in funds))
    check("equity funds carry a cap", all(f["cap"] is not None for f in funds if f["assetClass"] == "equity"))
    check("debt/gold have null cap", all(f["cap"] is None for f in funds if f["assetClass"] != "equity"))
    check(
        "exit load has min-exit period",
        all(f.get("exitLoad") and isinstance(f["exitLoad"].get("minExitPeriodDays"), (int, float)) for f in funds),
    )
    houses = {f["fundHouse"] for f in funds}
    check("multiple fund houses", len(houses) >= 3, f"{len(houses)} houses")
    elss = next((f for f in funds if f["id"] == "eq-sbi-elss"), None)
    check("lock-in present where applicable (ELSS 36m)", elss is not None and elss.get("lockInMonths") == 36)

    print("\n=== STOCK UNIVERSE ===")
    stocks = load_stocks()
    cap_by_class: dict[str, int] = {}
    for s in stocks:
        cap_by_class[s["marketCap"]] = cap_by_class.get(s["marketCap"], 0) + 1
    print(f"  {len(stocks)} stocks — {', '.join(f'{k} {v}' for k, v in cap_by_class.items())}")
    check("every stock has 5yr history", all(len(s["history"]) == 5 for s in stocks))
    sectors = {s["sector"] for s in stocks}
    check("multiple sectors", len(sectors) >= 3, f"{len(sectors)} sectors")

    print("\n=== PORTFOLIO IMPORT (dummy API) ===")
    portfolios = list_portfolios()
    print(f"  {len(portfolios)} portfolios: {', '.join(p['portfolioId'] for p in portfolios)}")
    check("5 overview examples", len(portfolios) == 5)

    fund_ids = {f["id"] for f in funds}
    stock_symbols = {s["symbol"] for s in stocks}
    for p in portfolios:
        pf = import_portfolio(p["portfolioId"])
        alloc = pf["assetAllocation"]
        alloc_sum = alloc["equity"] + alloc["debt"] + alloc["gold"] + alloc["cash"]
        invested_sum = sum(h["invested"] for h in pf["holdings"])
        current_sum = sum(h["current"] for h in pf["holdings"])
        holding_types_ok = all(h.get("holdingType") in ("fund", "stock") for h in pf["holdings"])
        ids_ok = all(
            (h["fundId"] in fund_ids) if h["holdingType"] == "fund" else (h["symbol"] in stock_symbols)
            for h in pf["holdings"]
        )
        print(
            f"  {p['portfolioId']}: alloc={alloc_sum}% invested Σ={invested_sum}/{pf['investedValue']} "
            f"current Σ={current_sum}/{pf['currentValue']} xirr={pf['xirrPct']}%"
        )
        check(f"  {p['portfolioId']} allocation sums to 100", alloc_sum == 100)
        check(f"  {p['portfolioId']} holdings reconcile to invested total", invested_sum == pf["investedValue"])
        check(f"  {p['portfolioId']} holdings reconcile to current total", current_sum == pf["currentValue"])
        check(f"  {p['portfolioId']} every holding has a valid holdingType", holding_types_ok)
        check(f"  {p['portfolioId']} holding fundIds/symbols map to their universe", ids_ok)

    print(f"\n=== RESULT: {'ALL PASS' if failures == 0 else f'{failures} FAILED'} ===\n")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
