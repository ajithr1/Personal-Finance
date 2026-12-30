# Architecture

Clean-room implementation of the [V1.0.0 specification](specification.md).
This code was written from the specification; it is not an export of any
earlier hosted version.

## Shape

Zero dependencies, no build step. Plain ES modules in the browser, Node's
built-in test runner for tests. It runs from any static host (including
GitHub Pages) or locally with `npm start`.

```
index.html            entry point
src/finance-core.js   pure maths: allowance, weeks, Bank/Loan settlement,
                      cash flow, fixed reserve, loans, net worth, ledgers
src/store.js          local-first state (localStorage), export/import JSON
src/api.js            Apps Script backend client (Google sign-in, sync)
src/sync-core.js      pure sync helpers (validation, merge, idempotency)
apps-script/Code.gs   private sheet backend (bound script, allowlist auth)
src/app.js            rendering + events for the seven pages
src/styles.css        compact, numbers-first, light + dark, phone-first
server.js             tiny static server for local use
tests/                unit tests for the finance core
```

## Rules kept from the specification

- Money is integer paise everywhere; formatting happens at render time.
- One combined **Bank** account; counted spends, paid monthly categories,
  and the fixed reserve deduct from Bank. No Extra/Budget split.
- Daily allowance defaults to ₹680/day (₹4,760/week), configurable in
  Month → Show calculations. Weeks are Monday–Sunday clipped to the month.
- If a month's outflows exceed salary credited, the excess is added to the
  **Loan** (overspend) account; later surplus repays it first. This is
  distinct from the Loans page (formal borrowing; no credit-card bills).
- Monthly categories: Paid / Skip / Edit amount; Salary: Received / Skip.
- Yearly Fixed items draw from a balance accumulated by the monthly reserve.
- Third-party Accounts (with schemes) are excluded from net worth; their
  balances reconcile from transactions with running balances.
- Duplicate-spend warning on add; not-counted spends stay visible but do
  not deduct from Bank.
- The hero figure is **Safe to spend** = Bank − pending commitments, so
  pending bills are never hidden (the main V1.0.0 review finding).

## Data and privacy

- V1.1.0: state syncs to the private Google Sheet through a bound Apps
  Script backend (Google ID token + Ajith/Sony email allowlist). The
  public site contains no data, sheet ID, or secrets. See
  [apps-script-backend.md](apps-script-backend.md).
- Without a sheet connection, state stays in the browser (`localStorage`,
  key `personal-finance-v1`); export/import JSON remains available.
- Jadoo adds expenses as rows in the private sheet (`PF_Spends`); the
  backend merges them into canonical state on sync. See
  [jadoo-expense-flow.md](jadoo-expense-flow.md).
- The repository contains no personal data, credentials, or external
  data-source identifiers. `.gitignore` blocks export files.

## Verify

```bash
npm run check   # syntax check + unit tests
npm start       # http://localhost:4173
```
