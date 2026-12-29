# Personal Finance

Personal Finance is a private household finance tracker, currently at **V1.0.0**.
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

Or open `index.html` from any static host. Data stays in your browser
(localStorage); export/import JSON from the footer. See
[docs/architecture.md](docs/architecture.md).

## Product model

- One combined **Bank** account for counted spending; there is no separate
  Budget/Extra account split.
- A configurable daily allowance guides spending. The V1.0.0 default is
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

V1.0.0 is the stable baseline. The next planned release is **V1.1 — Trust**,
focused on one trustworthy “Safe to spend” number, clearer history, honest
net-worth completeness, and undo/duplicate safeguards. See the roadmap.
