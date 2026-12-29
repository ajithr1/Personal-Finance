# Personal Finance V1.0.0 — Professional Review

**Scope:** Week, Month, Year, Loans, Savings, Net Worth, Accounts; UI/UX,
data logic (combined Bank + Loan, daily allowance), sheet sync, performance,
accessibility, security/privacy, and maintainability.

**Privacy note:** This published review is sanitized. Personal balances,
transaction details, account identifiers, and external data-source identifiers
have been removed.

## Executive verdict

**Overall: 7/10.** A strong, genuinely useful V1 for one household, held back
by one core problem: it shows several different “left” numbers at once, so the
user cannot tell at a glance whether spending is safe.

| Area | Score |
|---|---|
| Week | 7/10 |
| Month | 6.5/10 |
| Year | 7.5/10 |
| Loans | 7/10 |
| Savings | 6.5/10 |
| Net Worth | 6/10 |
| Accounts | 7.5/10 |
| UI / design | 8/10 |
| UX clarity | 6/10 |
| Maintainability | 5.5/10 |

**Bottom line:** Keep V1.0.0 as the stable baseline. Do not add more pages.
The next release should make one number trustworthy, make history navigable,
and make net worth honest about what is missing — then add reminders and
forecasting.

## What is good — keep these

1. **Design system:** one hero pattern, one card language, compact cards,
   tabular money figures, category icons, dark mode, no mobile overflow.
2. **Instant save + background sync:** edits save on screen immediately and
   sync in the background, with pending count and sync-error surfacing.
3. **Money in paise:** avoids floating-point rounding errors in totals.
4. **Server-side role checks:** a view-only share cannot write.
5. **Month-clipped weeks:** Monday–Sunday weeks clipped to month boundaries,
   partial weeks prorated by days.
6. **Cash-flow control:** Paid / Skip / Edit amount per monthly category,
   Salary as Received, yearly Fixed items with Paid/Skip.
7. **Account detail:** tap an account or scheme to see all transactions,
   search, money-in/out filter, and running balance.
8. **Correct exclusions:** third-party accounts and schemes stay out of net
   worth; credit-card bills are not loans; closed loans are handled.
9. **Safety touches:** confirmations on destructive actions and optimistic
   updates with rollback.
10. **Accessibility basics:** aria labels/pressed states, progress bars,
    focus-visible outline, reduced-motion support.

## P0 — Fix first (trust and correctness)

### 1. Several conflicting “truths” on one card

The Week hero can show an over-allowance figure, a positive Bank figure,
a negative allowance-remaining figure, and Loan at the same time. Bank can
look safe while the allowance is deeply over.

Root cause: Bank deducts paid bills, the Fixed reserve, and counted spends,
while pending bills remain inside Bank. Labelling that figure “month-end”
makes it sound like a projection when it is not. The daily allowance is a
guide with no separate money behind it, so exceeding it has no visible cash
consequence until salary is exceeded.

**Recommendation:** One big number everywhere — **Safe to spend** — calculated
after all pending bills, the Fixed reserve, and Loan settlement. Show the
allowance as a small progress bar only. Until then, label the current figure
honestly, for example “Bank now (pending bills not deducted)”.

### 2. Safe/day hides severity

Safe/day floors at zero and progress caps at 100%, so an overage gives no
recovery path. Show a recovery figure such as a negative amount per day to
recover, or the number of zero-spend days needed.

### 3. History is unpaginated and misleading

- Week history can list well over a hundred weeks at once, with future
  commitments sorted above the current week.
- Repeated week labels without years are ambiguous.
- Historical weeks judged against today's allowance produce meaningless
  verdicts, especially where large one-off transactions were never allowance
  spending.
- Month/Year history has the same growth pattern, and one exceptional month
  can dominate yearly totals and best/worst comparisons.

**Recommendation:** Collapse history to the current month plus “show earlier”,
label years, separate future commitments, and present pre-model history
without allowance verdicts. Add an outlier/data-quality flag at import.

### 4. Net Worth is partial but presented as complete

Assets may be valued at amounts paid rather than current value, without a
valuation date or source. If real bank/cash/card balances are missing, card
dues and cash are invisible. A single manual snapshot also goes stale quickly.

**Recommendation:** Add valuation date and source per asset, real bank and
card accounts, a completeness checklist until all sources exist, and automatic
monthly snapshots.

### 5. Loan maths is approximate but shown as exact

Marking an EMI paid can subtract the full EMI from outstanding without an
interest split. Paid-so-far and EMIs-left figures derived from outstanding and
EMI are estimates when rate, due day, and end date are missing. Notes can also
go stale after model changes.

**Recommendation:** Either model amortization (rate plus principal/interest
split) or label figures “approximate — update outstanding from statement
monthly”, with a last-updated date per loan.

### 6. Double-entry risk

The same commitment can live in cash-flow Paid marks, Savings contributions,
Loan EMI marks, and Bank spends. One tap does not update the others, so missed
or duplicated updates are likely.

**Recommendation:** Link the actions. Marking a savings category Paid should
offer or perform the Savings contribution; marking an EMI Paid should record
the loan payment; warn when a same-amount spend already exists that month.

## Page-by-page findings

### Week (7/10)

Good: current week first, older weeks expandable, add-spend button only here,
compact transactions.

Issues: hero number conflict; safe/day floor; long history with future weeks
on top; permanent row actions create clutter and accidental-tap risk; notes
truncate without expansion; an over-used “Other” category weakens insight.

### Month (6.5/10)

Good: no transaction list, cash-flow Paid/Skip/Edit, Salary Received,
household spending from actuals, Fixed detail moved to Year.

Issues: Bank/Loan/allowance/left figures repeat across hero, calculations, and
cash-flow card with no definitions; calendar cells are not tappable; opening a
week can bury its expansion below history rows. Show each number once, define
each term in one line, and open day/week transactions in place.

### Year (7.5/10)

Good: month bars, Fixed yearly card with Paid/Skip/Edit, category breakdown.

Issues: the hero can headline a current-month figure rather than the year;
yearly remaining is buried; a Fixed reserve reset at year change needs an
explicit label; best/worst month by raw spend misleads with partial months and
one-offs.

### Loans (7/10)

Good: no card bills, closed-loan handling, EMI due dates, mark-EMI flow.

Issues: approximate maths; no next-EMI countdown or EMI burden as a share of
salary; no prepayment view; the overspend Loan account and Loans page naming
can be confused.

### Savings (6.5/10)

Good: detailed recurring-item information, targets, and monthly amounts.

Issues: one-tap monthly contribution without history or undo; no target-date
feasibility calculation; some items lack target or valuation date; paused or
completed handling in totals is unclear.

### Net Worth (6/10)

Good: assets/liabilities/debt ratio, snapshot saving, excluded accounts shown
separately.

Issues: partial data presented as complete; manual snapshots only; chart
scaling must not make a negative item look positive; no trend until enough
snapshots exist.

### Accounts (7.5/10)

Good: third-party account detail with search and running balance; scheme
tracking with payment history.

Issues: direct balance edits can break agreement with transactions — add
reconciliation and adjustment entries. Third-party schemes deserve a clearly
labelled section. Destructive account/scheme deletion needs export or undo.

## UI/UX improvements (P1)

1. **Navigation:** Add a Today/Home view (safe-to-spend, next bills, loan and
   savings snapshot), global search, Settings, and a visible version label.
   The allowance editor should not be hidden inside calculations.
2. **Definitions:** One-line explanations for Bank, Allowance, Left, Loan,
   Fixed reserve, and Safe/day, behind a small help tap.
3. **Add-spend friction:** Add payment-method field, duplicate warning,
   quick-add presets, and support for recurring/split/income/refund entries.
   Avoid pre-selecting a category that biases entry.
4. **Row actions:** Use swipe or an overflow menu instead of permanent
   actions; expandable notes; undo toast.
5. **Categories:** Structured subcategories, category management, drill-down,
   month comparison, top merchants, and anomaly flags so “Other” does not
   dominate.
6. **Due-date intelligence:** Next EMI/bill countdowns, reminders, and a
   monthly close checklist.
7. **Accessibility/polish:** Larger touch targets and labels, colour paired
   with icon/text, text alternatives for bars, zoom allowed, self-hosted font,
   and offline support where feasible.

## Data-logic findings

- The combined Bank + Loan model is simpler and better than an Extra/Budget/
  Bank split.
- Pending bills excluded from Bank remain the main clarity risk.
- Future-dated commitments can create projected Loan balances before future
  salary is received; projections must be labelled or hidden until the period
  starts.
- A model Bank balance is not a real bank balance until an opening balance is
  entered; label it accordingly.
- The distinction between balances that carry forward and period allowances or
  reserves that reset needs one clear line in the UI.
- Settings drift is a real risk: small differences between remembered and
  stored category amounts change the usable amount. A Settings page with
  last-confirmed dates would prevent silent drift.

## Sync, performance, security, and privacy

- Two-way sheet sync with a persistent queue is the right shape: queued local
  changes push before remote pull, and pending/error state is visible.
- Risks: the sheet is a second source of truth, so manual edits can conflict;
  there is no conflict-resolution UI beyond last-write; there is no in-app
  export/backup; a non-syncing share copy must not be mistaken for live data;
  a second website writing to the same store creates double-write risk.
- Performance will degrade if all week/month summaries render at once as
  transactions grow. Paginate history, lazy-load finance sections, and remove
  unused dependencies.
- Keep real data private, enforce server-side roles, and avoid storing full
  card/account numbers. Consider a privacy mode that hides amounts.

## Maintainability (5.5/10)

The product works, but feature-by-feature growth has raised change cost.

- Large monolithic client and server files.
- Ledger/allowance maths duplicated between client and server; money/date
  helpers duplicated across files.
- Allowance, model start period, categories, and cash-flow rows hard-coded in
  places despite editable settings, so labels can go stale.
- Legacy allocation values and one-time fix-up actions remain after migrations.
- An apparently unused chart dependency adds bundle weight.
- Type checking exists, but a finance ledger also needs unit tests and lint.
- Internal documentation can drift from current rules; there is no changelog
  or in-product version display yet.

**Recommendations:** Extract a shared, tested finance core used by client and
server; split components by page; derive labels from settings; retire legacy
fields and one-time actions after migration; remove unused dependencies;
self-host fonts; add ledger/sync tests, lint, changelog, and version display.

## Review limitations

- Not every page and tap flow was verified on a physical device.
- Login-route, offline, and shared-access behaviour need device testing.
- External sheet contents were assessed through sync status rather than a full
  cell-by-cell audit.
- Asset valuations and real bank/card balances were not available, so net
  worth accuracy cannot be confirmed.

*No changes were made to the website during this review.*
