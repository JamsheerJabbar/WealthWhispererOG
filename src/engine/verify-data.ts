import { importPortfolio, listPortfolios, loadFunds } from "./data/import.ts";

let failures = 0;
const check = (name: string, cond: boolean, detail = "") => {
  if (!cond) failures++;
  console.log(`  [${cond ? "PASS" : "FAIL"}] ${name}${detail ? " — " + detail : ""}`);
};

console.log("\n=== FUND UNIVERSE ===");
const funds = await loadFunds();
const byClass = { equity: 0, debt: 0, gold: 0 } as Record<string, number>;
funds.forEach((f) => (byClass[f.assetClass] += 1));
console.log(`  ${funds.length} funds — equity ${byClass.equity}, debt ${byClass.debt}, gold ${byClass.gold}`);
check("all 3 classes present", byClass.equity > 0 && byClass.debt > 0 && byClass.gold > 0);
check("every fund has 5yr history", funds.every((f) => f.history.length === 5));
check("equity funds carry a cap", funds.filter((f) => f.assetClass === "equity").every((f) => f.cap !== null));
check("debt/gold have null cap", funds.filter((f) => f.assetClass !== "equity").every((f) => f.cap === null));
check("exit load has min-exit period", funds.every((f) => f.exitLoad && typeof f.exitLoad.minExitPeriodDays === "number"));
const houses = new Set(funds.map((f) => f.fundHouse));
check("multiple fund houses", houses.size >= 3, `${houses.size} houses`);
const elss = funds.find((f) => f.id === "eq-sbi-elss");
check("lock-in present where applicable (ELSS 36m)", elss?.lockInMonths === 36);

console.log("\n=== PORTFOLIO IMPORT (dummy API) ===");
const list = await listPortfolios();
console.log(`  ${list.length} portfolios: ${list.map((p) => p.portfolioId).join(", ")}`);
check("5 overview examples", list.length === 5);

const fundIds = new Set(funds.map((f) => f.id));
for (const { portfolioId } of list) {
  const pf = await importPortfolio(portfolioId);
  const alloc = pf.assetAllocation;
  const allocSum = alloc.equity + alloc.debt + alloc.gold + alloc.cash;
  const investedSum = pf.holdings.reduce((s, h) => s + h.invested, 0);
  const currentSum = pf.holdings.reduce((s, h) => s + h.current, 0);
  const idsOk = pf.holdings.every((h) => fundIds.has(h.fundId));
  console.log(
    `  ${portfolioId}: alloc=${allocSum}% invested Σ=${investedSum}/${pf.investedValue} current Σ=${currentSum}/${pf.currentValue} xirr=${pf.xirrPct}%`,
  );
  check(`  ${portfolioId} allocation sums to 100`, allocSum === 100);
  check(`  ${portfolioId} holdings reconcile to invested total`, investedSum === pf.investedValue);
  check(`  ${portfolioId} holdings reconcile to current total`, currentSum === pf.currentValue);
  check(`  ${portfolioId} holding fundIds map to universe`, idsOk);
}

console.log(`\n=== RESULT: ${failures === 0 ? "ALL PASS" : failures + " FAILED"} ===\n`);
process.exit(failures === 0 ? 0 : 1);
