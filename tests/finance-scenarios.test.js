import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_DAILY_ALLOWANCE_PAISE,
  weeksOfMonth,
  weekContaining,
  allowanceForDays,
  monthAllowancePaise,
  safePerDayPaise,
  countedSpendsInRange,
  sumPaise,
  cashFlowForMonth,
  settleMonth,
  settleMonths,
  safeToSpendPaise,
  fixedBalancePaise,
  fixedForYear,
  findDuplicateSpend,
  totalLoanOutstandingPaise,
  countedSavingsPaise,
  netWorth,
  accountLedger,
} from "../src/finance-core.js";

const R = (rupees) => rupees * 100;

// ---------- Bank + Loan: excess over salary credited ----------

test("Bank/Loan: expenses exactly equal to salary credited leave Bank and Loan at zero", () => {
  const settled = settleMonth({
    openingBankPaise: 0,
    openingLoanPaise: 0,
    salaryPaise: R(102000),
    outflowPaise: R(102000),
  });
  assert.deepEqual(settled, {
    bankPaise: 0,
    loanPaise: 0,
    repaidPaise: 0,
    addedToLoanPaise: 0,
  });
});

test("Bank/Loan: only the excess over opening Bank + salary credited is added to Loan", () => {
  // Salary credited ₹1,02,000, opening Bank ₹875.18, expenses ₹1,05,000.
  // Excess = 105000 - 102000 - 875.18 = ₹2,124.82.
  const settled = settleMonth({
    openingBankPaise: 87518,
    openingLoanPaise: 0,
    salaryPaise: R(102000),
    outflowPaise: R(105000),
  });
  assert.equal(settled.bankPaise, 0);
  assert.equal(settled.addedToLoanPaise, 212482);
  assert.equal(settled.loanPaise, 212482);
});

test("Bank/Loan: a shortfall adds to an existing Loan instead of replacing it", () => {
  const settled = settleMonth({
    openingBankPaise: 0,
    openingLoanPaise: R(4000),
    salaryPaise: R(102000),
    outflowPaise: R(103500),
  });
  assert.equal(settled.addedToLoanPaise, R(1500));
  assert.equal(settled.loanPaise, R(5500));
  assert.equal(settled.bankPaise, 0);
});

test("Bank/Loan: surplus smaller than Loan partially repays it and Bank stays zero", () => {
  const settled = settleMonth({
    openingBankPaise: 0,
    openingLoanPaise: R(5500),
    salaryPaise: R(102000),
    outflowPaise: R(100000),
  });
  assert.equal(settled.repaidPaise, R(2000));
  assert.equal(settled.loanPaise, R(3500));
  assert.equal(settled.bankPaise, 0);
});

test("Bank/Loan: Bank and Loan are never both positive and never negative across months", () => {
  const results = settleMonths([
    { key: "2026-12", salaryPaise: R(102000), outflowPaise: R(110000) },
    { key: "2027-01", salaryPaise: R(102000), outflowPaise: R(105000) },
    { key: "2027-02", salaryPaise: R(102000), outflowPaise: R(90000) },
    { key: "2027-03", salaryPaise: R(102000), outflowPaise: R(101000) },
  ]);
  assert.equal(results.get("2026-12").loanPaise, R(8000));
  assert.equal(results.get("2027-01").loanPaise, R(11000));
  assert.equal(results.get("2027-01").addedToLoanPaise, R(3000));
  // February surplus ₹12,000 clears the ₹11,000 Loan, ₹1,000 reaches Bank.
  assert.equal(results.get("2027-02").loanPaise, 0);
  assert.equal(results.get("2027-02").bankPaise, R(1000));
  assert.equal(results.get("2027-03").bankPaise, R(2000));
  for (const month of results.values()) {
    assert.ok(month.bankPaise >= 0, `${month.key} Bank negative`);
    assert.ok(month.loanPaise >= 0, `${month.key} Loan negative`);
    assert.ok(
      month.bankPaise === 0 || month.loanPaise === 0,
      `${month.key} Bank and Loan both positive`,
    );
  }
});

test("Bank/Loan: no salary credited yet means spends draw opening Bank, then Loan", () => {
  const settled = settleMonth({
    openingBankPaise: R(1000),
    openingLoanPaise: 0,
    salaryPaise: 0,
    outflowPaise: R(1406),
  });
  assert.equal(settled.bankPaise, 0);
  assert.equal(settled.loanPaise, R(406));
});

// ---------- ₹680/day allowance and clipped weeks ----------

test("allowance default is ₹680/day and a full Mon-Sun week is ₹4,760", () => {
  assert.equal(DEFAULT_DAILY_ALLOWANCE_PAISE, R(680));
  assert.equal(allowanceForDays(7, DEFAULT_DAILY_ALLOWANCE_PAISE), R(4760));
  assert.equal(allowanceForDays(1, DEFAULT_DAILY_ALLOWANCE_PAISE), R(680));
  assert.equal(allowanceForDays(0, DEFAULT_DAILY_ALLOWANCE_PAISE), 0);
});

test("clipped weeks: partial first/last weeks get ₹680 per actual day only", () => {
  // December 2026: 1-6 Dec (6 days) and 28-31 Dec (4 days) are partial.
  const weeks = weeksOfMonth(2026, 11);
  assert.equal(allowanceForDays(weeks[0].days, R(680)), R(4080));
  assert.equal(allowanceForDays(weeks.at(-1).days, R(680)), R(2720));
  for (const week of weeks.slice(1, -1)) {
    assert.equal(allowanceForDays(week.days, R(680)), R(4760));
  }
});

test("clipped weeks always partition the month: days and allowance sum to the month", () => {
  for (const [year, monthIndex] of [
    [2026, 11], // Dec, 31 days, starts Tuesday
    [2027, 0], // Jan, 31 days, starts Friday
    [2027, 1], // Feb, 28 days, starts Monday
    [2028, 1], // Feb leap year, 29 days
    [2027, 7], // Aug, 31 days, starts Sunday
  ]) {
    const weeks = weeksOfMonth(year, monthIndex);
    const totalDays = weeks.reduce((sum, w) => sum + w.days, 0);
    const totalAllowance = weeks.reduce(
      (sum, w) => sum + allowanceForDays(w.days, R(680)),
      0,
    );
    assert.equal(totalAllowance, monthAllowancePaise(year, monthIndex, R(680)));
    assert.equal(totalAllowance, totalDays * R(680));
    // Weeks are contiguous and stay inside the month.
    for (let i = 1; i < weeks.length; i += 1) {
      assert.ok(weeks[i].start > weeks[i - 1].end);
    }
    assert.equal(weeks[0].start.slice(8), "01");
  }
  assert.equal(monthAllowancePaise(2026, 11, R(680)), R(21080)); // 31 x 680
  assert.equal(monthAllowancePaise(2027, 1, R(680)), R(19040)); // 28 x 680
  assert.equal(monthAllowancePaise(2028, 1, R(680)), R(19720)); // 29 x 680
});

test("weekContaining picks the clipped week at month boundaries", () => {
  assert.deepEqual(weekContaining("2026-12-01"), {
    start: "2026-12-01",
    end: "2026-12-06",
    days: 6,
  });
  assert.deepEqual(weekContaining("2026-12-31"), {
    start: "2026-12-28",
    end: "2026-12-31",
    days: 4,
  });
  assert.equal(weekContaining("2027-01-01").start, "2027-01-01");
});

test("safe per day: remaining allowance spread over days left, overage stays visible", () => {
  // Week allowance ₹2,720 (4 days), spent ₹3,656: over by ₹936.
  const remaining = R(2720) - R(3656);
  assert.equal(remaining, -R(936));
  assert.equal(safePerDayPaise(remaining, 2), -R(468));
  assert.equal(safePerDayPaise(R(4760), 7), R(680));
  assert.equal(safePerDayPaise(R(100), 0), R(100));
});

test("counted spends in a clipped week include both boundary dates, exclude not-counted", () => {
  const spends = [
    { id: "1", date: "2026-12-27", amountPaise: R(497), counted: true },
    { id: "2", date: "2026-12-28", amountPaise: R(90), counted: true },
    { id: "3", date: "2026-12-31", amountPaise: R(200), counted: true },
    { id: "4", date: "2027-01-01", amountPaise: R(300), counted: true },
    { id: "5", date: "2026-12-29", amountPaise: R(14875), counted: false },
  ];
  const week = countedSpendsInRange(spends, "2026-12-28", "2026-12-31");
  assert.deepEqual(week.map((s) => s.id), ["2", "3"]);
  assert.equal(sumPaise(week), R(290));
});

// ---------- Paid / Skip / Edit amount, Salary Received / Skip ----------

function monthlyCategories() {
  return [
    { id: "salary", name: "Salary", kind: "income", amountPaise: R(102000), statusByMonth: {} },
    { id: "rent", name: "Rent", kind: "expense", amountPaise: R(20222), statusByMonth: {} },
    { id: "milk", name: "Milk", kind: "expense", amountPaise: R(3000), statusByMonth: {} },
    { id: "donation", name: "Donation", kind: "expense", amountPaise: R(515), statusByMonth: {} },
    { id: "chit", name: "ChitOne", kind: "expense", amountPaise: R(5000), statusByMonth: {} },
  ];
}

test("Paid/Skip/Edit: salary Received, edited paid amount, skipped excluded from pending", () => {
  const categories = monthlyCategories();
  categories[0].statusByMonth["2026-12"] = { status: "paid" }; // Received
  categories[1].statusByMonth["2026-12"] = { status: "paid", amountPaise: R(20000) }; // edited
  categories[2].statusByMonth["2026-12"] = { status: "paid" };
  categories[3].statusByMonth["2026-12"] = { status: "pending", amountPaise: R(600) }; // edited
  categories[4].statusByMonth["2026-12"] = { status: "skipped" };

  const dec = cashFlowForMonth(categories, "2026-12");
  assert.equal(dec.salaryReceivedPaise, R(102000));
  assert.equal(dec.salaryPendingPaise, 0);
  assert.equal(dec.paidPaise, R(23000));
  assert.equal(dec.pendingPaise, R(600));
  assert.equal(dec.skippedPaise, R(5000));
  const rent = dec.rows.find((r) => r.id === "rent");
  assert.equal(rent.effectiveAmountPaise, R(20000));
});

test("Paid/Skip/Edit: marks are per month, next month starts pending again", () => {
  const categories = monthlyCategories();
  categories[0].statusByMonth["2026-12"] = { status: "paid" };
  categories[4].statusByMonth["2026-12"] = { status: "skipped" };

  const jan = cashFlowForMonth(categories, "2027-01");
  assert.equal(jan.salaryReceivedPaise, 0);
  assert.equal(jan.salaryPendingPaise, R(102000));
  assert.equal(jan.skippedPaise, 0);
  assert.equal(jan.pendingPaise, R(20222 + 3000 + 515 + 5000));
});

test("Salary Skip: skipped salary is neither received nor pending", () => {
  const categories = monthlyCategories();
  categories[0].statusByMonth["2026-12"] = { status: "skipped" };
  const dec = cashFlowForMonth(categories, "2026-12");
  assert.equal(dec.salaryReceivedPaise, 0);
  assert.equal(dec.salaryPendingPaise, 0);
});

test("Edit amount on a skipped category changes the skipped total, not pending", () => {
  const categories = monthlyCategories();
  categories[4].statusByMonth["2026-12"] = { status: "skipped", amountPaise: R(4500) };
  const dec = cashFlowForMonth(categories, "2026-12");
  assert.equal(dec.skippedPaise, R(4500));
  assert.equal(dec.pendingPaise, R(20222 + 3000 + 515));
});

// ---------- Safe to spend ----------

test("safe to spend: Bank minus pending, skipped bills do not reduce it", () => {
  const categories = monthlyCategories();
  categories[0].statusByMonth["2026-12"] = { status: "paid" };
  categories[1].statusByMonth["2026-12"] = { status: "paid" };
  categories[2].statusByMonth["2026-12"] = { status: "paid" };
  categories[3].statusByMonth["2026-12"] = { status: "paid" };
  categories[4].statusByMonth["2026-12"] = { status: "skipped" };
  const dec = cashFlowForMonth(categories, "2026-12");
  assert.equal(dec.pendingPaise, 0);
  assert.equal(safeToSpendPaise({ bankPaise: R(4096) + 43, pendingPaise: dec.pendingPaise }), R(4096) + 43);

  // Same Bank with ChitOne still pending: safe to spend goes negative,
  // which is exactly the warning the hero number must show.
  categories[4].statusByMonth["2026-12"] = { status: "pending" };
  const pending = cashFlowForMonth(categories, "2026-12").pendingPaise;
  assert.equal(safeToSpendPaise({ bankPaise: R(4096) + 43, pendingPaise: pending }), -R(903) - 57);
});

test("safe to spend: zero and negative Bank cases", () => {
  assert.equal(safeToSpendPaise({ bankPaise: R(500), pendingPaise: R(500) }), 0);
  assert.equal(safeToSpendPaise({ bankPaise: 0, pendingPaise: R(515) }), -R(515));
});

// ---------- Yearly Fixed reserve ----------

test("Fixed reserve: ₹8,000/month accumulates, yearly payments draw it down", () => {
  assert.equal(fixedBalancePaise({ monthlyReservePaise: R(8000), elapsedMonths: 0, paidPaise: 0 }), 0);
  assert.equal(fixedBalancePaise({ monthlyReservePaise: R(8000), elapsedMonths: 1, paidPaise: 0 }), R(8000));
  assert.equal(fixedBalancePaise({ monthlyReservePaise: R(8000), elapsedMonths: 12, paidPaise: 0 }), R(96000));
  assert.equal(
    fixedBalancePaise({ monthlyReservePaise: R(8000), elapsedMonths: 12, paidPaise: R(38000) }),
    R(58000),
  );
});

test("Fixed reserve: paying early can take the balance negative, never hidden", () => {
  assert.equal(
    fixedBalancePaise({ monthlyReservePaise: R(8000), elapsedMonths: 2, paidPaise: R(22565) }),
    -R(6565),
  );
});

test("Fixed Paid/Skip/Edit are per year and skipped items stay out of pending", () => {
  const items = [
    { id: "lic", name: "LIC", amountPaise: R(14745), statusByYear: { "2026": { status: "paid" } } },
    { id: "car", name: "Car insurance", amountPaise: R(8433), statusByYear: { "2026": { status: "skipped" } } },
    { id: "bike", name: "Bike service", amountPaise: R(3000), statusByYear: { "2026": { status: "pending", amountPaise: R(3500) } } },
  ];
  const y2026 = fixedForYear(items, 2026);
  assert.equal(y2026.paidPaise, R(14745));
  assert.equal(y2026.skippedPaise, R(8433));
  assert.equal(y2026.pendingPaise, R(3500));

  const y2027 = fixedForYear(items, 2027);
  assert.equal(y2027.paidPaise, 0);
  assert.equal(y2027.skippedPaise, 0);
  assert.equal(y2027.pendingPaise, R(14745 + 8433 + 3000));
});

// ---------- Duplicate detection ----------

test("duplicate: same date, amount and title ignoring case and extra spaces", () => {
  const spends = [
    { id: "a", date: "2026-12-29", title: "Swiggy Instamart", amountPaise: R(243) },
    { id: "b", date: "2026-12-25", title: "Reliance BP", amountPaise: 300125 },
  ];
  assert.equal(
    findDuplicateSpend(spends, { id: "new", date: "2026-12-29", title: "  swiggy   instamart ", amountPaise: R(243) })?.id,
    "a",
  );
  // Different date, amount or title is not a duplicate.
  assert.equal(findDuplicateSpend(spends, { id: "new", date: "2026-12-30", title: "Swiggy Instamart", amountPaise: R(243) }), undefined);
  assert.equal(findDuplicateSpend(spends, { id: "new", date: "2026-12-29", title: "Swiggy Instamart", amountPaise: R(244) }), undefined);
  assert.equal(findDuplicateSpend(spends, { id: "new", date: "2026-12-29", title: "Zomato", amountPaise: R(243) }), undefined);
  // Editing a spend must not flag itself.
  assert.equal(findDuplicateSpend(spends, { id: "a", date: "2026-12-29", title: "Swiggy Instamart", amountPaise: R(243) }), undefined);
  assert.equal(findDuplicateSpend([], { id: "new", date: "2026-12-29", title: "X", amountPaise: 1 }), undefined);
});

// ---------- Net worth exclusions ----------

test("net worth: savings flagged out and closed loans are excluded", () => {
  const savings = [
    { name: "Land", savedPaise: R(1610000), countInNetWorth: true },
    { name: "Mutual Funds", savedPaise: R(200000) }, // default: counted
    { name: "ChitOne", savedPaise: R(50000), countInNetWorth: false },
  ];
  const loans = [
    { name: "Car loan", outstandingPaise: R(1180803), closed: false },
    { name: "HDFC credit loan", outstandingPaise: 0, closed: true },
    { name: "Old loan", outstandingPaise: R(13800), closed: true },
  ];
  assert.equal(countedSavingsPaise(savings), R(1810000));
  assert.equal(totalLoanOutstandingPaise(loans), R(1180803));

  const result = netWorth({
    assetsPaise: countedSavingsPaise(savings),
    liabilitiesPaise: totalLoanOutstandingPaise(loans),
  });
  assert.equal(result.netWorthPaise, R(1810000 - 1180803));
});

test("net worth: third-party account balances never enter assets or liabilities", () => {
  const thirdParty = accountLedger([
    { id: "1", date: "2026-12-01", title: "Received", amountPaise: R(134800) },
    { id: "2", date: "2026-12-18", title: "Scheme payment", amountPaise: -R(5000) },
  ]);
  assert.equal(thirdParty.balancePaise, R(129800));

  // Net worth is built only from counted savings and open loans; the
  // third-party balance above is tracked separately and changes nothing.
  const assets = countedSavingsPaise([{ name: "PPF", savedPaise: R(100000) }]);
  const liabilities = totalLoanOutstandingPaise([
    { name: "Car loan", outstandingPaise: R(40000), closed: false },
  ]);
  assert.equal(netWorth({ assetsPaise: assets, liabilitiesPaise: liabilities }).netWorthPaise, R(60000));
});

test("net worth: liabilities above assets give a negative net worth and ratio above 1", () => {
  const result = netWorth({ assetsPaise: R(50000), liabilitiesPaise: R(80000) });
  assert.equal(result.netWorthPaise, -R(30000));
  assert.equal(result.debtToAssetRatio, 1.6);
});
