# Jadoo expense update flow (V1.1.0)

How Jadoo adds expenses and updates the budget for the GitHub Pages
Personal Finance website, with all data staying in Ajith's private sheet.

## Principle

- **Jadoo writes to the private sheet, never to the public website/repo.**
- The website reads the sheet through the Apps Script backend after Google
  sign-in (Ajith/Sony allowlist). See
  [apps-script-backend.md](apps-script-backend.md).
- No sheet ID, token, or personal amount is ever committed to GitHub or
  pasted into public code. Jadoo reaches the sheet through the already
  connected Google Sheets account.

## When Ajith reports / Jadoo sees a transaction

Standing rule (auto-add): any transaction seen in email, a screenshot, or
Ajith's message is added automatically, duplicate-checked, and confirmed
back with the amount. Ambiguous allocation → ask with one button.

1. **Extract**: date (Asia/Kolkata), title/merchant, amount, category +
   subcategory, note (payment method), counted vs not-counted
   (investments, IPO blocks, card-bill payments = not counted).
2. **Duplicate check**: read `PF_Spends` in the private sheet; a spend is a
   duplicate when date + amount + normalized title match, or the
   `idempotency_key` matches. Merchant email + bank/card alert for the same
   payment = one spend.
3. **Append one row to `PF_Spends`**:
   - `id`: new UUID
   - `date`: `YYYY-MM-DD`
   - `title`, `category`, `subcategory`, `note`: plain text
   - `amount_paise`: integer paise (₹220 → `22000`)
   - `counted`: `TRUE` (deduct from Bank) or `FALSE`
   - `source`: `jadoo`
   - `idempotency_key`: `date|amount_paise|normalized title|source ref`
     (source ref = email/message identifier when available, so retries and
     duplicate alerts collapse to one row)
   - `deleted`: `FALSE`
   - `updated_at`: current IST timestamp
4. **Confirm to Ajith**: amount, date, category, and the budget impact —
   this week's spent vs ₹680/day allowance, safe-per-day left, and Bank /
   Loan position when it changes. One number, not a range.
5. The website merges `PF_Spends` rows on next sync (sign-in, Sync now, or
   any edit). No website deploy is needed for a new expense.

## Budget / category updates by Jadoo

- **Daily allowance / fixed reserve / opening balances**: update the
  matching `PF_Settings` row (`dailyAllowancePaise`,
  `fixedReservePaise`, `openingBankPaise`, `openingLoanPaise`,
  `startMonth`), set `source=jadoo`, refresh `updated_at`.
- **Monthly Paid / Skip / amount** (rent, milk, donation, ChitOne, salary
  Received, …): upsert a `PF_CashFlow` row —
  `month` (`YYYY-MM`), `category_id`, `category_name`, `kind`
  (`income` for Salary, else `expense`), `status`
  (`paid`/`skipped`/`pending`), `amount_paise`, `updated_at`,
  `source=jadoo`.
- **Correcting a spend**: edit its `PF_Spends` row in place (same `id`).
  **Deleting**: set `deleted=TRUE` (tombstone) — never delete the row, so
  sync cannot resurrect it.
- Loans, savings, net worth, and third-party accounts are edited in the
  website (or by Jadoo via a full-state save through the backend API with
  an allowlisted token); they mirror back into the sheet state on sync.

## Guardrails

- Amounts are integer paise everywhere; never guess an amount — if the
  source is ambiguous, ask Ajith with one button.
- Third-party money (Athamma/Nanna/Exchange) never goes into `PF_Spends`
  as household spending; it belongs in Accounts.
- Credit-card bills are not loans; EMI spends count from Bank on due date.
- If the sheet/backend is unreachable, tell Ajith plainly, keep the spend
  queued in the brief/bookkeeping, and add it when access returns — never
  claim “added” before the row is verified in `PF_Spends`.
- After adding, verify by reading the row back before confirming.
