// Local-first store. State lives in the browser (localStorage) under one
// versioned key. Export/import is an explicit user action; nothing leaves
// the device. A future sync adapter can implement the same load/save shape.

import { DEFAULT_DAILY_ALLOWANCE_PAISE } from "./finance-core.js";

const STORAGE_KEY = "personal-finance-v1";

export function emptyState() {
  return {
    version: 1,
    settings: {
      dailyAllowancePaise: DEFAULT_DAILY_ALLOWANCE_PAISE,
      fixedReservePaise: 0,
      openingBankPaise: 0,
      openingLoanPaise: 0,
      startMonth: null, // "YYYY-MM" the Bank/Loan model starts from
    },
    spends: [],
    cashFlowCategories: [
      { id: "salary", name: "Salary", kind: "income", amountPaise: 0, statusByMonth: {} },
    ],
    fixedItems: [],
    loans: [],
    savings: [],
    assets: [], // manual assets counted in net worth {id,name,amountPaise,valuationDate}
    netWorthSnapshots: [],
    accounts: [], // third-party accounts, excluded from net worth
  };
}

export function loadState(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw);
    // Merge over defaults so new fields never break old saved state.
    return { ...emptyState(), ...parsed, settings: { ...emptyState().settings, ...parsed.settings } };
  } catch {
    return emptyState();
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function exportStateJSON(state) {
  return JSON.stringify(state, null, 2);
}

export function importStateJSON(text) {
  const parsed = JSON.parse(text);
  if (parsed?.version !== 1 || !Array.isArray(parsed.spends)) {
    throw new Error("Not a Personal Finance V1 export.");
  }
  return { ...emptyState(), ...parsed, settings: { ...emptyState().settings, ...parsed.settings } };
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
