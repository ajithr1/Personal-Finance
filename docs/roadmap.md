# Personal Finance — Roadmap

V1.0.0 is the stable baseline. Releases are ordered so trust in the numbers
comes before new controls, and controls come before insight features.

## V1.1 — Trust

Goal: one number the user can rely on, and no misleading history or totals.

1. Single **Safe to spend** number including pending bills, Fixed reserve,
   and Loan settlement; allowance shown as a progress bar.
2. Recovery-aware safe/day: amount over, negative recovery rate, or days
   needed to recover.
3. History pagination, year labels, future commitments separated, and
   pre-model history shown without allowance verdicts.
4. One-line term definitions behind help taps; each number shown once per page
   with one consistent name.
5. Undo toast and duplicate-spend warning.
6. Net-worth completeness label, valuation dates/sources, and consistent
   count-in-net-worth settings.
7. Loan figures labelled approximate where amortization is not modelled, with
   last-updated dates; stale notes cleaned after model changes.
8. Account balance reconciliation against transactions, with adjustment
   entries instead of silent direct edits.

Exit criteria: Week, Month, and Year agree on Safe to spend; pending bills are
never hidden inside a “month-end” figure; history opens at the current period;
net worth states whether it is partial.

## V1.2 — Control

Goal: plan and act without hunting through pages.

1. Home/Today dashboard: safe-to-spend, next bills due, loan/savings snapshot.
2. Global transaction search.
3. Settings page: daily allowance, cash-flow plan, sync status, export,
   privacy mode, version/changelog.
4. Bill due calendar and reminders for rent, EMIs, premiums, insurance, and
   card dues.
5. Real bank/card accounts with opening balances and due dates.
6. Recurring transactions and linked Paid ↔ Savings/EMI updates to remove
   double-entry risk.
7. Monthly close checklist: salary received, bills Paid/Skipped, snapshot
   saved, sync clear.

Exit criteria: a monthly close can be completed from one checklist; marking a
commitment paid updates every affected section once; due dates are visible
before they are urgent.

## V2 — Insight

Goal: forward-looking decisions, not only records.

1. Cash-flow forecast to month end and next salary.
2. Category and merchant trends, month comparison, anomaly flags.
3. Savings goal feasibility: required monthly amount and projected completion.
4. Loan amortization and prepayment simulator.
5. Automatic monthly net-worth snapshots with valuation dates.
6. Export/backup and a data-quality report covering uncategorised spends,
   outliers, stale balances, and missing valuations.

Exit criteria: forecasts explain their assumptions; every insight can be
traced to transactions; exports restore the same totals.

## Maintainability (parallel, every release)

- Extract a shared, tested finance core for ledger and allowance maths.
- Split large components by page; remove duplicated helpers.
- Derive allowance and period labels from settings, not hard-coded text.
- Retire legacy fields and one-time migration actions after use.
- Remove unused dependencies; self-host fonts.
- Add unit tests for allowance clipping, Bank/Loan settlement, Paid/Skip,
  duplicate detection, and the sync queue; add lint.
- Maintain this changelog and show the version in the product.

## Non-goals until the trust work is done

- More top-level pages.
- Public sharing of real financial data.
- A second independently writing copy against the same data store.
- Presenting recreated code as the exact V1.0.0 source when only documentation
  has been published.
