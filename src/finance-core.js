// Personal Finance — pure finance core.
// No DOM, no storage, no network: every function is deterministic and unit
// tested. Money is always integer paise (₹1 = 100 paise).

export const DEFAULT_DAILY_ALLOWANCE_PAISE = 68000; // ₹680/day

// ---------- dates (all local, YYYY-MM-DD strings) ----------

export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso, days) {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function daysInMonth(year, monthIndex) {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function monthKey(year, monthIndex) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
}

export function monthKeyOf(iso) {
  return iso.slice(0, 7);
}

export function addMonthsToKey(key, delta) {
  const [y, m] = key.split("-").map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  return monthKey(date.getFullYear(), date.getMonth());
}

/** Monday–Sunday weeks of a month, clipped to the month boundaries. */
export function weeksOfMonth(year, monthIndex) {
  const total = daysInMonth(year, monthIndex);
  const weeks = [];
  let startDay = 1;
  while (startDay <= total) {
    const start = new Date(year, monthIndex, startDay);
    // JS: Sunday=0 … Saturday=6. Days remaining until Sunday:
    const untilSunday = (7 - start.getDay()) % 7;
    const endDay = Math.min(total, startDay + untilSunday);
    weeks.push({
      start: toISODate(new Date(year, monthIndex, startDay)),
      end: toISODate(new Date(year, monthIndex, endDay)),
      days: endDay - startDay + 1,
    });
    startDay = endDay + 1;
  }
  return weeks;
}

export function weekContaining(iso) {
  const date = parseISODate(iso);
  const weeks = weeksOfMonth(date.getFullYear(), date.getMonth());
  return weeks.find((w) => iso >= w.start && iso <= w.end) ?? weeks[0];
}

// ---------- allowance ----------

export function allowanceForDays(days, dailyAllowancePaise) {
  return days * dailyAllowancePaise;
}

export function monthAllowancePaise(year, monthIndex, dailyAllowancePaise) {
  return allowanceForDays(daysInMonth(year, monthIndex), dailyAllowancePaise);
}

/**
 * Safe-per-day for the rest of a week. When already over, returns the
 * (negative) recovery rate instead of hiding the overage behind ₹0.
 */
export function safePerDayPaise(remainingPaise, daysLeftIncludingToday) {
  if (daysLeftIncludingToday <= 0) return remainingPaise;
  return Math.floor(remainingPaise / daysLeftIncludingToday);
}

// ---------- spends ----------

export function countedSpendsInRange(spends, startISO, endISO) {
  return spends.filter(
    (s) => s.counted !== false && s.date >= startISO && s.date <= endISO,
  );
}

export function sumPaise(items, pick = (x) => x.amountPaise) {
  return items.reduce((total, item) => total + pick(item), 0);
}

export function categoryTotals(spends) {
  const totals = new Map();
  for (const spend of spends) {
    if (spend.counted === false) continue;
    const category = spend.category || "Other";
    totals.set(category, (totals.get(category) ?? 0) + spend.amountPaise);
  }
  return [...totals.entries()]
    .map(([category, amountPaise]) => ({ category, amountPaise }))
    .sort((a, b) => b.amountPaise - a.amountPaise);
}

function normalizeTitle(title) {
  return String(title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** A likely duplicate: same date, same amount, same normalized title. */
export function findDuplicateSpend(spends, candidate) {
  return spends.find(
    (s) =>
      s.id !== candidate.id &&
      s.date === candidate.date &&
      s.amountPaise === candidate.amountPaise &&
      normalizeTitle(s.title) === normalizeTitle(candidate.title),
  );
}

// ---------- monthly cash flow ----------

/**
 * statusByMonth: { "YYYY-MM": { status: "paid"|"skipped"|"pending",
 *                               amountPaise?: number } }
 */
export function cashFlowForMonth(categories, key) {
  const rows = categories.map((category) => {
    const entry = category.statusByMonth?.[key];
    return {
      ...category,
      status: entry?.status ?? "pending",
      effectiveAmountPaise: entry?.amountPaise ?? category.amountPaise,
    };
  });
  const sum = (predicate) =>
    sumPaise(rows.filter(predicate), (r) => r.effectiveAmountPaise);
  return {
    rows,
    salaryReceivedPaise: sum((r) => r.kind === "income" && r.status === "paid"),
    salaryPendingPaise: sum((r) => r.kind === "income" && r.status === "pending"),
    paidPaise: sum((r) => r.kind === "expense" && r.status === "paid"),
    pendingPaise: sum((r) => r.kind === "expense" && r.status === "pending"),
    skippedPaise: sum((r) => r.kind === "expense" && r.status === "skipped"),
  };
}

// ---------- Bank + Loan settlement ----------

/**
 * Settle one month.
 * net = opening Bank + salary received − all outflows.
 * Surplus repays Loan first; a shortfall is added to Loan and Bank floors
 * at zero (the shortfall lives in Loan, never as a negative Bank).
 */
export function settleMonth({ openingBankPaise, openingLoanPaise, salaryPaise, outflowPaise }) {
  const net = openingBankPaise + salaryPaise - outflowPaise;
  if (net >= 0) {
    const repaid = Math.min(openingLoanPaise, net);
    return { bankPaise: net - repaid, loanPaise: openingLoanPaise - repaid, repaidPaise: repaid, addedToLoanPaise: 0 };
  }
  return { bankPaise: 0, loanPaise: openingLoanPaise - net, repaidPaise: 0, addedToLoanPaise: -net };
}

/**
 * Walk months in order, carrying Bank/Loan balances.
 * monthInputs: [{ key, salaryPaise, outflowPaise }] sorted ascending.
 * Returns a Map key -> { openingBankPaise, openingLoanPaise, bankPaise, loanPaise, ... }
 */
export function settleMonths(monthInputs, opening = { bankPaise: 0, loanPaise: 0 }) {
  const results = new Map();
  let bank = opening.bankPaise;
  let loan = opening.loanPaise;
  for (const input of monthInputs) {
    const settled = settleMonth({
      openingBankPaise: bank,
      openingLoanPaise: loan,
      salaryPaise: input.salaryPaise,
      outflowPaise: input.outflowPaise,
    });
    results.set(input.key, {
      key: input.key,
      openingBankPaise: bank,
      openingLoanPaise: loan,
      ...settled,
    });
    bank = settled.bankPaise;
    loan = settled.loanPaise;
  }
  return results;
}

/**
 * The one number that matters: what can still be spent this month after
 * every pending commitment and the fixed reserve are honoured.
 * Pending items are not yet deducted from Bank, so they come off here.
 */
export function safeToSpendPaise({ bankPaise, pendingPaise }) {
  return bankPaise - pendingPaise;
}

// ---------- yearly Fixed reserve ----------

/**
 * Fixed balance = monthly reserve × elapsed months − fixed items paid.
 * elapsedMonths is clamped to 0..12 by the caller for past/future years.
 */
export function fixedBalancePaise({ monthlyReservePaise, elapsedMonths, paidPaise }) {
  return monthlyReservePaise * elapsedMonths - paidPaise;
}

export function fixedForYear(items, year) {
  const rows = items.map((item) => {
    const entry = item.statusByYear?.[String(year)];
    return {
      ...item,
      status: entry?.status ?? "pending",
      effectiveAmountPaise: entry?.amountPaise ?? item.amountPaise,
    };
  });
  const sum = (status) =>
    sumPaise(rows.filter((r) => r.status === status), (r) => r.effectiveAmountPaise);
  return { rows, paidPaise: sum("paid"), pendingPaise: sum("pending"), skippedPaise: sum("skipped") };
}

// ---------- loans / savings / net worth ----------

export function totalLoanOutstandingPaise(loans) {
  return sumPaise(loans.filter((l) => !l.closed), (l) => l.outstandingPaise);
}

/**
 * Mark one EMI paid. Without an interest split this is approximate:
 * the full EMI reduces outstanding. Callers must label it as such.
 */
export function applyEmiPayment(loan, dateISO) {
  const outstandingPaise = Math.max(0, loan.outstandingPaise - loan.emiPaise);
  return {
    ...loan,
    outstandingPaise,
    paidSoFarPaise: (loan.paidSoFarPaise ?? 0) + loan.emiPaise,
    closed: outstandingPaise === 0 ? true : loan.closed,
    lastUpdated: dateISO,
  };
}

export function countedSavingsPaise(savings) {
  return sumPaise(savings.filter((s) => s.countInNetWorth !== false), (s) => s.savedPaise);
}

export function netWorth({ assetsPaise, liabilitiesPaise }) {
  return {
    assetsPaise,
    liabilitiesPaise,
    netWorthPaise: assetsPaise - liabilitiesPaise,
    debtToAssetRatio: assetsPaise > 0 ? liabilitiesPaise / assetsPaise : null,
  };
}

// ---------- third-party accounts ----------

/** Transactions newest-first with a running balance (oldest → newest maths). */
export function accountLedger(transactions) {
  const chronological = [...transactions].sort((a, b) =>
    a.date === b.date ? String(a.id).localeCompare(String(b.id)) : a.date < b.date ? -1 : 1,
  );
  let balance = 0;
  const withBalance = chronological.map((txn) => {
    balance += txn.amountPaise; // signed: + money in, − money out
    return { ...txn, runningBalancePaise: balance };
  });
  return { rowsNewestFirst: withBalance.reverse(), balancePaise: balance };
}

export function schemeProgress(scheme) {
  const paidPaise = sumPaise(scheme.payments ?? []);
  return {
    paymentsMade: (scheme.payments ?? []).length,
    paidPaise,
    remainingPaise: Math.max(0, (scheme.targetPaise ?? 0) - paidPaise),
    progressRatio: scheme.targetPaise > 0 ? paidPaise / scheme.targetPaise : null,
  };
}

// ---------- formatting ----------

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const inrPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPaise(paise, { showPaise = false } = {}) {
  const rupees = paise / 100;
  return (showPaise || paise % 100 !== 0 ? inrPaise : inr).format(rupees);
}

export function rupeesToPaise(rupees) {
  return Math.round(Number(rupees) * 100);
}
