import { test } from "node:test";
import assert from "node:assert/strict";
import {
  weeksOfMonth,
  weekContaining,
  monthAllowancePaise,
  allowanceForDays,
  safePerDayPaise,
  cashFlowForMonth,
  settleMonth,
  settleMonths,
  safeToSpendPaise,
  fixedBalancePaise,
  fixedForYear,
  findDuplicateSpend,
  categoryTotals,
  applyEmiPayment,
  netWorth,
  accountLedger,
  schemeProgress,
  formatPaise,
  rupeesToPaise,
} from "../src/finance-core.js";

test("weeks are Monday–Sunday clipped to the month", () => {
  // December 2026: 1 Dec is a Tuesday, 31 Dec is a Thursday.
  const weeks = weeksOfMonth(2026, 11);
  assert.deepEqual(
    weeks.map((w) => [w.start, w.end, w.days]),
    [
      ["2026-12-01", "2026-12-06", 6],
      ["2026-12-07", "2026-12-13", 7],
      ["2026-12-14", "2026-12-20", 7],
      ["2026-12-21", "2026-12-27", 7],
      ["2026-12-28", "2026-12-31", 4],
    ],
  );
  assert.equal(weekContaining("2026-12-29").start, "2026-12-28");
});

test("allowance: ₹680/day, full week ₹4,760, month = days × daily", () => {
  assert.equal(allowanceForDays(7, 68000), 476000);
  assert.equal(allowanceForDays(4, 68000), 272000);
  assert.equal(monthAllowancePaise(2026, 11, 68000), 31 * 68000);
  assert.equal(monthAllowancePaise(2027, 1, 68000), 28 * 68000);
});

test("safe per day shows a negative recovery rate when over", () => {
  assert.equal(safePerDayPaise(272000, 4), 68000);
  assert.equal(safePerDayPaise(-93600, 2), -46800);
});

test("cash flow: paid / pending / skipped, salary received, amount override", () => {
  const categories = [
    { id: "salary", name: "Salary", kind: "income", amountPaise: 10000000, statusByMonth: { "2026-12": { status: "paid" } } },
    { id: "rent", name: "Rent", kind: "expense", amountPaise: 2000000, statusByMonth: { "2026-12": { status: "paid" } } },
    { id: "chit", name: "Chit", kind: "expense", amountPaise: 500000, statusByMonth: { "2026-12": { status: "skipped" } } },
    { id: "milk", name: "Milk", kind: "expense", amountPaise: 300000, statusByMonth: { "2026-12": { status: "pending", amountPaise: 310000 } } },
  ];
  const result = cashFlowForMonth(categories, "2026-12");
  assert.equal(result.salaryReceivedPaise, 10000000);
  assert.equal(result.paidPaise, 2000000);
  assert.equal(result.pendingPaise, 310000);
  assert.equal(result.skippedPaise, 500000);
  // A month with no marks: everything pending.
  const jan = cashFlowForMonth(categories, "2027-01");
  assert.equal(jan.salaryPendingPaise, 10000000);
  assert.equal(jan.pendingPaise, 2800000);
});

test("settlement: surplus repays Loan first", () => {
  const settled = settleMonth({
    openingBankPaise: 0,
    openingLoanPaise: 500000,
    salaryPaise: 10000000,
    outflowPaise: 9000000,
  });
  assert.equal(settled.repaidPaise, 500000);
  assert.equal(settled.bankPaise, 500000);
  assert.equal(settled.loanPaise, 0);
});

test("settlement: expenses over salary go to Loan, Bank floors at zero", () => {
  const settled = settleMonth({
    openingBankPaise: 100000,
    openingLoanPaise: 0,
    salaryPaise: 10000000,
    outflowPaise: 10500000,
  });
  assert.equal(settled.bankPaise, 0);
  assert.equal(settled.addedToLoanPaise, 400000);
  assert.equal(settled.loanPaise, 400000);
});

test("settlement carries Bank and Loan across months", () => {
  const results = settleMonths([
    { key: "2026-12", salaryPaise: 10000000, outflowPaise: 10400000 },
    { key: "2027-01", salaryPaise: 10000000, outflowPaise: 9000000 },
  ]);
  assert.equal(results.get("2026-12").loanPaise, 400000);
  assert.equal(results.get("2027-01").openingLoanPaise, 400000);
  assert.equal(results.get("2027-01").loanPaise, 0);
  assert.equal(results.get("2027-01").bankPaise, 600000);
});

test("safe to spend deducts pending commitments from Bank", () => {
  assert.equal(safeToSpendPaise({ bankPaise: 409643, pendingPaise: 500000 }), -90357);
});

test("fixed reserve accumulates monthly and yearly payments draw it down", () => {
  assert.equal(
    fixedBalancePaise({ monthlyReservePaise: 800000, elapsedMonths: 12, paidPaise: 3800000 }),
    5800000,
  );
  const fixed = fixedForYear(
    [
      { id: "lic", name: "LIC", amountPaise: 1474500, statusByYear: { "2026": { status: "paid" } } },
      { id: "car", name: "Car insurance", amountPaise: 843300, statusByYear: {} },
    ],
    2026,
  );
  assert.equal(fixed.paidPaise, 1474500);
  assert.equal(fixed.pendingPaise, 843300);
});

test("duplicate detection matches date + amount + normalized title", () => {
  const spends = [{ id: "a", date: "2026-12-29", title: "Instamart", amountPaise: 24300 }];
  assert.ok(findDuplicateSpend(spends, { id: "b", date: "2026-12-29", title: "  instamart ", amountPaise: 24300 }));
  assert.equal(findDuplicateSpend(spends, { id: "b", date: "2026-12-29", title: "Instamart", amountPaise: 24400 }), undefined);
  assert.equal(findDuplicateSpend(spends, { id: "a", date: "2026-12-29", title: "Instamart", amountPaise: 24300 }), undefined);
});

test("category totals ignore not-counted spends", () => {
  const totals = categoryTotals([
    { category: "Groceries", amountPaise: 10000, counted: true },
    { category: "Groceries", amountPaise: 5000, counted: true },
    { category: "Investments", amountPaise: 99900, counted: false },
  ]);
  assert.deepEqual(totals, [{ category: "Groceries", amountPaise: 15000 }]);
});

test("EMI payment reduces outstanding and closes at zero (approximate)", () => {
  const loan = { outstandingPaise: 100000, emiPaise: 60000, paidSoFarPaise: 0, closed: false };
  const once = applyEmiPayment(loan, "2027-01-05");
  assert.equal(once.outstandingPaise, 40000);
  assert.equal(once.paidSoFarPaise, 60000);
  assert.equal(once.closed, false);
  const twice = applyEmiPayment(once, "2027-02-05");
  assert.equal(twice.outstandingPaise, 0);
  assert.equal(twice.closed, true);
});

test("net worth and debt-to-asset ratio", () => {
  const result = netWorth({ assetsPaise: 200000000, liabilitiesPaise: 50000000 });
  assert.equal(result.netWorthPaise, 150000000);
  assert.equal(result.debtToAssetRatio, 0.25);
  assert.equal(netWorth({ assetsPaise: 0, liabilitiesPaise: 1 }).debtToAssetRatio, null);
});

test("third-party ledger running balance reconciles with transactions", () => {
  const { rowsNewestFirst, balancePaise } = accountLedger([
    { id: "2", date: "2026-12-18", title: "Received", amountPaise: 2500000 },
    { id: "1", date: "2026-12-01", title: "Opening", amountPaise: 1000000 },
    { id: "3", date: "2026-12-20", title: "Scheme", amountPaise: -500000 },
  ]);
  assert.equal(balancePaise, 3000000);
  assert.equal(rowsNewestFirst[0].title, "Scheme");
  assert.equal(rowsNewestFirst[0].runningBalancePaise, 3000000);
  assert.equal(rowsNewestFirst[2].runningBalancePaise, 1000000);
});

test("scheme progress", () => {
  const progress = schemeProgress({
    targetPaise: 10000000,
    payments: [{ amountPaise: 500000 }, { amountPaise: 500000 }],
  });
  assert.equal(progress.paymentsMade, 2);
  assert.equal(progress.paidPaise, 1000000);
  assert.equal(progress.remainingPaise, 9000000);
  assert.equal(progress.progressRatio, 0.1);
});

test("money formatting uses Indian grouping, paise only when needed", () => {
  assert.equal(formatPaise(476000), "₹4,760");
  assert.equal(formatPaise(123456800), "₹12,34,568");
  assert.equal(formatPaise(87518), "₹875.18");
  assert.equal(rupeesToPaise("680.50"), 68050);
});
