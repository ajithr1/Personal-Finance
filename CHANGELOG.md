# Changelog

## V1.1.0

Private Google Sheet backend + Jadoo expense update flow. The public
GitHub Pages site stays empty code; real data lives only in the private
sheet, visible to Ajith and Sony after Google sign-in.

### Added

- Apps Script backend (`apps-script/Code.gs`) bound to the private sheet —
  no sheet ID in code — with `PF_*` tabs for spends, settings, monthly
  cash flow, canonical state, and an audit log.
- Website sheet sync: Connect private sheet, Google sign-in, background
  sync with visible status/revision, Sync now, sign out, forget sheet.
- Jadoo expense flow (`docs/jadoo-expense-flow.md`): duplicate-checked
  expense rows appended to `PF_Spends`, budget/category updates via
  `PF_Settings` / `PF_CashFlow`, tombstone deletes, confirm-back rule.
- Setup guide (`docs/apps-script-backend.md`) with the one-time Google
  authorization steps only Ajith can do.
- Sync unit tests (config validation, idempotency, duplicate detection,
  conflict merge, state chunking).

### Changed

- Version is V1.1.0 everywhere: `package.json`, website header/footer,
  README, and this changelog.
- Local-only storage is now the fallback; a connected sheet is the shared
  source of truth for Ajith and Sony.
- Revision conflicts (Jadoo/Sony changed the sheet meanwhile) merge spends
  by ID instead of overwriting.

### Security

- Every backend request requires a Google ID token verified server-side
  (audience, issuer, expiry, verified email) plus an email allowlist in
  Script Properties. The backend URL alone grants nothing.
- No sheet ID, secret, token, or personal data in the public repo/website;
  backend URL + OAuth client ID are public identifiers kept in the
  browser, ID token in memory only.
- Spreadsheet formula-injection escaping for text cells; audit log of
  writes; least-privilege Apps Script scopes (current spreadsheet only).

## V1.0.0

Stable baseline of the Personal Finance tracker.

### Included

- Week, Month, and Year spending views with Monday–Sunday weeks clipped to
  month boundaries.
- Combined Bank account with a configurable daily allowance and a Loan
  account for month-end excess over salary credited.
- Monthly cash flow with Paid / Skip / Edit amount per category and
  Received / Skip / Edit amount for Salary.
- Yearly Fixed payments with a monthly reserve and separate Fixed balance.
- Loans, Savings, Net Worth, and third-party Accounts sections.
- Third-party account transaction history with search, money-in/out filters,
  running balances, and savings-scheme payment history.
- Compact, numbers-first cards with calculations collapsed by default.
- Add-spend entry from a small button on Week only; Month has no transaction
  list; older weeks expand on tap.
- Instant UI saves with background sheet sync, pending count, and visible
  sync errors.

### Documentation in this repository

- Product specification for V1.0.0.
- Sanitized professional review of V1.0.0.
- Roadmap: V1.1 Trust, V1.2 Control, V2 Insight.

### Codebase

- Clean-room implementation from the specification: zero-dependency web
  app (Week, Month, Year, Loans, Savings, Net Worth, Accounts), pure
  tested finance core, local-first storage with JSON export/import.
- Hero figure is Safe to spend (Bank − pending), addressing the main
  review finding.

### Known limitations

- Several “left” figures can appear at once; V1.1 introduces one Safe-to-spend
  number.
- History needs pagination, year labels, and separation of future
  commitments.
- Net worth may be partial until real balances and current valuations exist.
- Some loan figures are approximate until amortization is modelled.
