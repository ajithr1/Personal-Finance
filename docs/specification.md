# Personal Finance V1.0.0 — Specification

## 1. Purpose

Provide one private, household-level view of spending and longer-term finances
that answers, with minimal confusion:

1. How much can be spent safely now?
2. What bills and commitments are still pending?
3. How are loans, savings, and net worth changing over time?
4. What money is being held or tracked for other people, separately from the
   household's own net worth?

## 2. Core accounts and rules

### Bank

- Salary received is credited to Bank.
- Paid monthly cash-flow categories deduct from Bank.
- A monthly fixed-payments reserve deducts from Bank and accumulates in a
  yearly Fixed balance; yearly fixed payments draw from that balance.
- Every counted spend deducts from Bank. A spend may instead be marked
  **Not counted** for items that must not affect the allowance/Bank model,
  such as investments or transfers handled elsewhere.
- There is no Extra account and no Budget/Bank split.

### Daily allowance

- Default allowance: ₹680/day.
- Full week: ₹4,760.
- Month allowance: `days in month × daily allowance`.
- Weeks are Monday–Sunday, clipped to the month. A partial week allowance is
  `days in the clipped week × daily allowance`.
- The allowance is a spending guide. V1.1 should give it a clear relationship
  to the single Safe-to-spend figure rather than presenting it as a separate
  pool of money.

### Loan (overspend account)

- If total expenses for a month exceed salary credited, the excess is added
  to Loan at month end.
- A later month's surplus repays Loan before building a positive balance.
- This Loan account is distinct from the Loans page, which tracks formal
  borrowing such as vehicle and EMI loans. Naming should keep that distinction
  clear in the UI.

### Rollover rules

- Bank and Loan balances carry from month to month because they are account
  balances.
- Allowance over/under-spend, unpaid monthly categories, and the yearly Fixed
  reserve follow explicit period rules and must not silently roll into a new
  year. Any reset must be labelled in the UI.

## 3. Pages and behaviour

### Week

- Show the current week first with spent amount, allowance, remaining/over
  amount, safe-per-day figure, Bank, and Loan.
- Show only the current week's transactions by default.
- Older weeks are collapsed; tapping a week expands its transactions inline.
- Provide a small **+ Add spend** button on Week only. Do not show a large
  add-spend section on other pages.
- Each transaction can be edited, deleted, or marked Not counted / counted.
- Cards are compact, numbers-first, with no descriptive paragraphs. Detail is
  available on tap/expand.

### Month

- Show monthly cash flow without a full transaction list.
- Every expense category has **Paid / Skip / Edit amount**.
- Salary has **Received / Skip / Edit amount**.
- Skipped categories are excluded from pending totals and planned outflow;
  tapping the skipped state undoes it.
- Household spending is calculated from actual counted spends.
- Fixed yearly items are not monthly rows; the monthly reserve is deducted and
  the detail lives in Year.
- Show day-by-day and week-in-month summaries and category totals.

### Year

- Show month bars/totals for the selected year; tapping a month opens Month.
- Show category breakdown and yearly totals.
- Show the Fixed yearly card: each fixed item has Paid / Skip / Edit amount,
  with a separate Fixed balance accumulated from monthly reserves.
- Historical years must be labelled clearly and must not be judged against a
  later allowance rule without explanation.

### Loans

- Track formal loans with outstanding amount, EMI, due information, paid-so-far,
  and closed status.
- Do not include credit-card bills as loans.
- A closed loan remains visible as closed with zero outstanding, or is clearly
  separated from active loans.
- Marking an EMI paid must update outstanding consistently; if interest split
  is not modelled, label the maths approximate and show a last-updated date.

### Savings

- Track savings goals/items with saved amount, target, monthly amount, and
  next due date where applicable.
- Support add/edit/delete and monthly contribution actions.
- Items counted in net worth must be explicit and consistent with their notes
  and settings.

### Net Worth

- Net worth = counted assets − counted liabilities.
- Show assets, liabilities, debt-to-asset ratio, and snapshots over time.
- Third-party accounts and schemes are excluded.
- If real bank/cash/card balances or current asset valuations are missing,
  label net worth as partial and show what is missing.

### Accounts

- Track third-party accounts separately from household money.
- Opening an account shows all its transactions, newest first, with date,
  title, category/note, signed amount, running balance, search, and
  money-in/money-out filtering.
- Savings schemes maintained for a third party show monthly amount, payments
  made, total paid, target/progress, period, next due month, and full payment
  history.
- Account balances must reconcile with their transactions; direct balance
  edits should create an adjustment entry rather than silently diverging.

## 4. Data and sync

- Money is stored in paise (integer minor units).
- Add/edit/delete and Paid/Skip changes save immediately in the UI.
- Changes sync to the external sheet-backed store in the background through a
  persistent queue, with pending count, last-synced state, and visible errors.
- Queued local changes are pushed before pulling remote changes so a refresh
  cannot overwrite an unsynced edit.
- Duplicate detection is required when importing or auto-adding transactions.
- A public/share copy that cannot sync back must never be presented as the
  live tracker.

## 5. UI principles

- Compact cards, one main number per card, tabular money figures.
- No description text on cards; definitions belong behind a small help tap.
- Calculations are collapsed by default and shown only on expand.
- Phone-first layout with no horizontal overflow; light and dark themes.
- Touch targets and labels must meet accessibility guidance; over/under state
  must not rely on colour alone.
- Each number should appear once per page, with one consistent name.

## 6. Security and privacy

- Private access only for real data.
- Server-side role checks for every write.
- No credentials, tokens, full card/account numbers, or external data-source
  identifiers in source control.
- Card references, if shown at all, are limited to last digits in notes.
- Export/backup must be an explicit user action.

## 7. Known V1.0.0 limitations

See the [V1.0.0 review](review-v1.0.0.md). The main limitations are multiple
competing “left” figures, unpaginated history, partial net worth presented
without a completeness label, approximate loan maths shown as exact, and
double-entry risk between cash-flow Paid marks and Savings/Loans updates.
