# Changelog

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
