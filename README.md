# Personal Finance

Personal Finance is a private household finance tracker, currently at **V1.1.1**.
It brings weekly spending, monthly cash flow, yearly fixed payments, loans,
savings, net worth, and third-party accounts into one place.

> Clean-room codebase built from the V1.0.0 specification, plus the
> specification, professional review, and roadmap. It contains no personal
> financial data, credentials, or external data-source identifiers.

## Run it

Zero dependencies, no build step:

```bash
npm start        # http://localhost:4173
npm run check    # syntax check + unit tests
```

Or open `index.html` from any static host (the public GitHub Pages site is
empty code only). Connect your private Google Sheet from the footer —
**Connect private sheet** — to sync real data; see
[docs/apps-script-backend.md](docs/apps-script-backend.md). Without a sheet
connection, data stays in your browser (localStorage) with JSON
export/import. Jadoo adds expenses directly to the private sheet; see
[docs/jadoo-expense-flow.md](docs/jadoo-expense-flow.md).

## Product model

- One combined **Bank** account for counted spending; there is no separate
  Budget/Extra account split.
- A configurable daily allowance guides spending. The default is
  ₹680/day, equivalent to ₹4,760 for a full seven-day week.
- Salary is credited to Bank. Paid monthly categories, the fixed-payments
  reserve, and counted spends deduct from Bank.
- If expenses exceed salary credited for the month, the excess is added to a
  **Loan** account at month end. Later surplus repays that Loan balance first.
- Weeks run Monday–Sunday and are clipped to month boundaries; partial weeks
  use `days × daily allowance`.
- Monthly categories support **Paid / Skip / Edit amount**. Salary uses
  **Received / Skip / Edit amount**.
- Third-party accounts and their schemes are tracked separately and excluded
  from household net worth.
- Credit-card bills are not listed as loans.

## Pages

| Page | Purpose |
|---|---|
| Week | Current-week spending, allowance, transactions, add-spend entry |
| Month | Monthly cash flow, paid/skipped categories, calendar and week summaries |
| Year | Month-by-month totals, category breakdown, yearly fixed payments |
| Loans | Outstanding loans, EMI details, closed-loan handling |
| Savings | Savings goals and recurring contributions |
| Net Worth | Assets, liabilities, debt ratio, and snapshots |
| Accounts | Third-party accounts, schemes, transaction history, running balances |

## Documentation

- [Architecture](docs/architecture.md)
- [Private sheet backend (Apps Script)](docs/apps-script-backend.md)
- [Jadoo expense update flow](docs/jadoo-expense-flow.md)
- [V1.0.0 specification](docs/specification.md)
- [V1.0.0 professional review](docs/review-v1.0.0.md)
- [Roadmap](docs/roadmap.md)
- [Changelog](CHANGELOG.md)

## Privacy and data rules

- Keep the tracker private; do not publish a public link containing real data.
- Never commit credentials, tokens, account/card numbers, external sheet or
  document identifiers, exports, or personal transaction data.
- Store money in minor units (paise) to avoid floating-point rounding errors.
- Edits should save immediately in the UI and sync in the background, with
  pending-sync count and errors visible to the user.
- Server-side authorization must enforce read/write roles; a view-only user
  must not be able to write.

## Status

**V1.1.1** adds remembered login (silent Google auto sign-in on the same
device/browser) on top of V1.1.0's private Google Sheet backend (Apps
Script, Google sign-in + Ajith/Sony allowlist) and Jadoo expense flow. Next planned: V1.2 — Control. See the roadmap.
