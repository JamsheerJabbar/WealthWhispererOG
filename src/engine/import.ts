import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

export interface ExitLoad {
  pct: number;
  minExitPeriodDays: number;
}

export interface FundRecord {
  id: string;
  name: string;
  fundHouse: string;
  assetClass: "equity" | "debt" | "gold";
  cap: "small" | "mid" | "large" | "multi" | null;
  category: string;
  riskAppetite: "conservative" | "moderate" | "aggressive";
  minHorizonYears: number;
  lockInMonths: number;
  exitLoad: ExitLoad;
  expenseRatio: number;
  history: number[]; // 5 calendar-year total returns, oldest→newest
}

export interface PortfolioHolding {
  fundId: string;
  name: string;
  assetClass: "equity" | "debt" | "gold";
  cap: "small" | "mid" | "large" | "multi" | null;
  invested: number;
  current: number;
  units: number;
}

export interface PortfolioOverview {
  portfolioId: string;
  label: string;
  investedValue: number;
  currentValue: number;
  xirrPct: number;
  assetAllocation: { equity: number; debt: number; gold: number; cash: number };
  holdings: PortfolioHolding[];
}

async function loadJson<T>(file: string): Promise<T> {
  const raw = await readFile(join(here, file), "utf8");
  return JSON.parse(raw) as T;
}

export async function loadFunds(): Promise<FundRecord[]> {
  const data = await loadJson<{ funds: FundRecord[] }>("funds.json");
  return data.funds;
}

async function loadAllPortfolios(): Promise<PortfolioOverview[]> {
  const data = await loadJson<{ portfolios: PortfolioOverview[] }>("portfolios.json");
  return data.portfolios;
}

/**
 * Dummy portfolio-import API. Simulates the consent-gated fetch:
 * async, small latency, returns a single overview by id (or the first).
 * In production this is replaced by the real broker/AMC integration
 * behind the same signature.
 */
export async function importPortfolio(portfolioId?: string): Promise<PortfolioOverview> {
  const all = await loadAllPortfolios();
  await new Promise((r) => setTimeout(r, 150)); // simulate network
  const found = portfolioId ? all.find((p) => p.portfolioId === portfolioId) : all[0];
  if (!found) throw new Error(`portfolio ${portfolioId} not found`);
  return found;
}

/** List the available mock portfolios (for the demo picker). */
export async function listPortfolios(): Promise<Pick<PortfolioOverview, "portfolioId" | "label">[]> {
  const all = await loadAllPortfolios();
  return all.map((p) => ({ portfolioId: p.portfolioId, label: p.label }));
}
