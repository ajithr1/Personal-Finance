// Personal Finance V1.1.1 — private sheet sync, Jadoo flow, remembered login.
// Pages: Week, Month, Year, Loans, Savings, Net Worth, Accounts.
// All maths lives in finance-core.js; this file is rendering + events only.

import {
  toISODate, parseISODate, addDays, daysInMonth, monthKey, monthKeyOf,
  addMonthsToKey, weeksOfMonth, weekContaining, allowanceForDays,
  monthAllowancePaise, safePerDayPaise, countedSpendsInRange, sumPaise,
  categoryTotals, findDuplicateSpend, cashFlowForMonth, settleMonths,
  safeToSpendPaise, fixedBalancePaise, fixedForYear, totalLoanOutstandingPaise,
  applyEmiPayment, countedSavingsPaise, netWorth, accountLedger,
  schemeProgress, formatPaise, rupeesToPaise,
} from "./finance-core.js";
import { loadState, saveState, exportStateJSON, importStateJSON, newId } from "./store.js";
import {
  loadSyncConfig, saveSyncConfig, clearSyncConfig, signInWithGoogle,
  tryAutoSignIn, isSignedIn, signedInEmail, signOut,
  fetchServerState, pushServerState,
} from "./api.js";
import { isEmptyState, mergeSpends } from "./sync-core.js";

const CATEGORIES = [
  "Groceries", "Outside Food", "Shopping", "Travel", "Bills & Fees",
  "Health", "Subscriptions", "Entertainment", "Investments", "Other",
];
const PAGES = ["Week", "Month", "Year", "Loans", "Savings", "Net Worth", "Accounts"];

let state = loadState();
let syncConfig = loadSyncConfig();
let serverRevision = null;
let syncStatus = syncConfig ? "Signing in…" : "Local only";
let syncTimer = null;
let applyingServerState = false;
const todayISO = toISODate(new Date());
const ui = {
  page: "Week",
  month: monthKeyOf(todayISO),
  year: new Date().getFullYear(),
  expandedWeeks: new Set(),
  weeksShown: 6,
  addSpendOpen: false,
  editingSpendId: null,
  openAccountId: null,
  accountSearch: "",
  accountFilter: "all",
};

const app = document.querySelector("#app");
const fmt = (paise) => formatPaise(paise);
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

function persist() {
  saveState(state);
  render();
  queueSync();
}

// Background sync to the private sheet. Local save is instant; the sheet
// write is debounced and its status stays visible in the footer.
function queueSync() {
  if (!syncConfig || !isSignedIn() || applyingServerState) return;
  syncStatus = "Syncing…";
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 600);
}

async function syncNow() {
  if (!syncConfig) return;
  // Token expired while the page stayed open: silently re-auth first.
  if (!isSignedIn() && !(await tryAutoSignIn(syncConfig))) return;
  try {
    const result = await pushServerState(syncConfig, state, serverRevision ?? 0);
    serverRevision = result.revision;
    syncStatus = `Synced to sheet · rev ${serverRevision}`;
  } catch (error) {
    if (error.code === "conflict") {
      // Jadoo (or Sony) changed the sheet meanwhile: pull latest, union
      // spends so neither side loses a transaction, then push again.
      try {
        const latest = await fetchServerState(syncConfig);
        const localSpends = state.spends;
        applyingServerState = true;
        state = { ...latest.state, spends: mergeSpends(latest.state.spends, localSpends) };
        serverRevision = latest.revision;
        saveState(state);
        applyingServerState = false;
        const retry = await pushServerState(syncConfig, state, serverRevision);
        serverRevision = retry.revision;
        syncStatus = `Synced after merge · rev ${serverRevision}`;
      } catch (retryError) {
        syncStatus = `Sync error: ${retryError.message}`;
      }
    } else {
      syncStatus = `Sync error: ${error.message}`;
    }
  }
  render();
}

async function pullServerState() {
  const server = await fetchServerState(syncConfig);
  serverRevision = server.revision;
  if (isEmptyState(server.state) && !isEmptyState(state)) {
    await pushServerState(syncConfig, state, serverRevision)
      .then((r) => { serverRevision = r.revision; });
    syncStatus = `Uploaded local data to sheet · rev ${serverRevision}`;
  } else {
    applyingServerState = true;
    state = server.state;
    saveState(state);
    applyingServerState = false;
    syncStatus = `Synced from sheet · rev ${serverRevision}`;
  }
}

// Remembered login: on load, silently sign in on this device/browser and
// sync. If unavailable (signed out, new device, Google session expired),
// stay local and leave the Sign in button visible — no prompt loop.
async function autoConnect() {
  if (!syncConfig) return;
  if (await tryAutoSignIn(syncConfig)) {
    try { await pullServerState(); }
    catch (error) { syncStatus = `Sync error: ${error.message}`; }
  } else {
    syncStatus = "Sheet configured — sign in to sync";
  }
  render();
}

async function connectSheet() {
  if (!syncConfig) {
    const backendUrl = prompt("Apps Script web-app URL (…/exec)");
    if (!backendUrl) return;
    const clientId = prompt("Google OAuth client ID (…apps.googleusercontent.com)");
    if (!clientId) return;
    try {
      syncConfig = saveSyncConfig({ backendUrl, clientId });
    } catch (error) { alert(error.message); return; }
  }
  try {
    syncStatus = "Signing in…"; render();
    await signInWithGoogle(syncConfig.clientId);
    await pullServerState();
  } catch (error) {
    syncStatus = `Sync error: ${error.message}`;
  }
  render();
}

// ---------- derived month model ----------

function monthInputsThrough(endKey) {
  const startKey = state.settings.startMonth ?? endKey;
  const keys = [];
  let key = startKey <= endKey ? startKey : endKey;
  while (key <= endKey) {
    keys.push(key);
    key = addMonthsToKey(key, 1);
  }
  return keys.map((k) => {
    const [y, m] = k.split("-").map(Number);
    const cash = cashFlowForMonth(state.cashFlowCategories, k);
    const spends = countedSpendsInRange(
      state.spends,
      `${k}-01`,
      toISODate(new Date(y, m - 1, daysInMonth(y, m - 1))),
    );
    return {
      key: k,
      cash,
      householdPaise: sumPaise(spends),
      salaryPaise: cash.salaryReceivedPaise,
      outflowPaise: cash.paidPaise + state.settings.fixedReservePaise + sumPaise(spends),
    };
  });
}

function monthModel(key) {
  const inputs = monthInputsThrough(key);
  const settled = settleMonths(inputs, {
    bankPaise: state.settings.openingBankPaise,
    loanPaise: state.settings.openingLoanPaise,
  });
  const input = inputs.find((i) => i.key === key) ?? inputs.at(-1);
  const result = settled.get(key);
  return {
    ...input,
    ...result,
    safeToSpendPaise: safeToSpendPaise({
      bankPaise: result.bankPaise,
      pendingPaise: input.cash.pendingPaise,
    }),
  };
}

// ---------- shared fragments ----------

function hero(label, valuePaise, sub = "") {
  return `<section class="hero"><p class="hero-label">${esc(label)}</p>
    <p class="hero-value ${valuePaise < 0 ? "negative" : ""}">${fmt(valuePaise)}</p>
    ${sub ? `<p class="hero-sub">${esc(sub)}</p>` : ""}</section>`;
}

function stat(label, value) {
  return `<div class="stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
}

function spendRow(spend) {
  return `<li class="row">
    <div class="row-main"><strong>${esc(spend.title)}</strong>
      <span class="muted">${esc(spend.date)} · ${esc(spend.category)}${spend.counted === false ? " · Not counted" : ""}${spend.note ? ` · ${esc(spend.note)}` : ""}</span></div>
    <strong class="amount">${fmt(spend.amountPaise)}</strong>
    <div class="row-actions">
      <button data-action="toggle-counted" data-id="${spend.id}">${spend.counted === false ? "Count" : "Not counted"}</button>
      <button data-action="edit-spend" data-id="${spend.id}">Edit</button>
      <button data-action="delete-spend" data-id="${spend.id}">Delete</button>
    </div></li>`;
}

function spendList(spends) {
  if (!spends.length) return `<p class="muted empty">No transactions.</p>`;
  return `<ul class="rows">${[...spends]
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .map(spendRow)
    .join("")}</ul>`;
}

function spendForm(spend = null) {
  const editing = Boolean(spend);
  return `<form id="spend-form" class="card form" data-id="${spend?.id ?? ""}">
    <h3>${editing ? "Edit spend" : "Add spend"}</h3>
    <label>Amount (₹)<input name="amount" type="number" step="0.01" min="0" required
      value="${spend ? spend.amountPaise / 100 : ""}"></label>
    <label>Date<input name="date" type="date" required value="${spend?.date ?? todayISO}"></label>
    <label>Title<input name="title" required value="${esc(spend?.title ?? "")}"></label>
    <label>Category<select name="category">${CATEGORIES.map(
      (c) => `<option ${spend?.category === c ? "selected" : ""}>${c}</option>`,
    ).join("")}</select></label>
    <label>Note<input name="note" value="${esc(spend?.note ?? "")}"></label>
    <label class="check"><input name="counted" type="checkbox" ${spend?.counted === false ? "" : "checked"}>
      Counted (deduct from Bank)</label>
    <div class="form-actions">
      <button type="submit" class="primary">${editing ? "Save changes" : "Add spend"}</button>
      <button type="button" data-action="close-spend-form">Close</button>
    </div></form>`;
}

// ---------- Week ----------

function renderWeek() {
  const week = weekContaining(todayISO);
  const daily = state.settings.dailyAllowancePaise;
  const allowance = allowanceForDays(week.days, daily);
  const spends = state.spends.filter((s) => s.date >= week.start && s.date <= week.end);
  const spent = sumPaise(spends.filter((s) => s.counted !== false));
  const remaining = allowance - spent;
  const daysLeft = Math.max(
    1,
    Math.round((parseISODate(week.end) - parseISODate(todayISO)) / 86400000) + 1,
  );
  const model = monthModel(monthKeyOf(todayISO));

  // Older weeks: previous months' clipped weeks, newest first, paginated.
  const older = [];
  let cursor = monthKeyOf(todayISO);
  for (let i = 0; i < 24 && older.length < ui.weeksShown + 8; i++) {
    const [y, m] = cursor.split("-").map(Number);
    for (const w of [...weeksOfMonth(y, m - 1)].reverse()) {
      if (w.end < week.start) older.push(w);
    }
    cursor = addMonthsToKey(cursor, -1);
  }
  const shownOlder = older.slice(0, ui.weeksShown);

  return `
    ${hero("Safe to spend", model.safeToSpendPaise,
      `Bank ${fmt(model.bankPaise)} · Pending ${fmt(model.cash.pendingPaise)} · Loan ${fmt(model.loanPaise)}`)}
    <section class="card">
      <h2>This week · ${week.start} – ${week.end}</h2>
      <div class="stats">
        ${stat("Allowance", fmt(allowance))}
        ${stat("Spent", fmt(spent))}
        ${stat(remaining >= 0 ? "Remaining" : "Over", fmt(Math.abs(remaining)))}
        ${stat("Safe / day", fmt(safePerDayPaise(remaining, daysLeft)))}
      </div>
      <div class="bar" role="img" aria-label="Allowance used">
        <div style="width:${allowance ? Math.min(100, (spent / allowance) * 100) : 0}%"></div>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Transactions</h2>
        <button class="primary" data-action="open-add-spend">+ Add spend</button></div>
      ${ui.addSpendOpen ? spendForm(state.spends.find((s) => s.id === ui.editingSpendId)) : ""}
      ${spendList(spends)}
    </section>
    <section class="card"><h2>Older weeks</h2>
      ${shownOlder.map((w) => {
        const wSpends = state.spends.filter((s) => s.date >= w.start && s.date <= w.end);
        const wSpent = sumPaise(wSpends.filter((s) => s.counted !== false));
        const wAllowance = allowanceForDays(w.days, daily);
        const open = ui.expandedWeeks.has(w.start);
        return `<div class="week-block">
          <button class="week-toggle" data-action="toggle-week" data-id="${w.start}"
            aria-expanded="${open}">
            <span>${w.start} – ${w.end}</span>
            <strong>${fmt(wSpent)} / ${fmt(wAllowance)}</strong>
            <span class="muted">${open ? "Hide" : "Show transactions"}</span>
          </button>
          ${open ? spendList(wSpends) : ""}
        </div>`;
      }).join("") || `<p class="muted empty">No older weeks.</p>`}
      ${older.length > ui.weeksShown
        ? `<button data-action="more-weeks">Show more weeks</button>` : ""}
    </section>`;
}

// ---------- Month ----------

function cashFlowRow(row, key) {
  const isSalary = row.kind === "income";
  const paidLabel = isSalary ? "Received" : "Paid";
  return `<li class="row"><div class="row-main"><strong>${esc(row.name)}</strong>
      <span class="muted">${row.status === "paid" ? `✓ ${paidLabel}` : row.status === "skipped" ? "✓ Skipped" : "Pending"}</span></div>
    <strong class="amount">${fmt(row.effectiveAmountPaise)}</strong>
    <div class="row-actions">
      ${row.status === "pending" ? `
        <button data-action="cash-status" data-id="${row.id}" data-status="paid">${paidLabel}</button>
        <button data-action="cash-status" data-id="${row.id}" data-status="skipped">Skip</button>` : `
        <button data-action="cash-status" data-id="${row.id}" data-status="pending">Undo</button>`}
      <button data-action="cash-edit" data-id="${row.id}">Edit amount</button>
      <button data-action="cash-delete" data-id="${row.id}">Delete</button>
    </div></li>`;
}

function renderMonth() {
  const key = ui.month;
  const [y, m] = key.split("-").map(Number);
  const model = monthModel(key);
  const daily = state.settings.dailyAllowancePaise;
  const allowance = monthAllowancePaise(y, m - 1, daily);
  const monthSpends = state.spends.filter((s) => monthKeyOf(s.date) === key);
  const weeks = weeksOfMonth(y, m - 1);
  const byDay = new Map();
  for (const s of monthSpends) {
    if (s.counted !== false) byDay.set(s.date, (byDay.get(s.date) ?? 0) + s.amountPaise);
  }
  const maxDay = Math.max(1, ...byDay.values());

  return `
    ${hero("Safe to spend", model.safeToSpendPaise,
      `Bank ${fmt(model.bankPaise)} · Loan ${fmt(model.loanPaise)}`)}
    <section class="card">
      <div class="card-head">
        <button data-action="month-prev" aria-label="Previous month">‹</button>
        <h2>${key}</h2>
        <button data-action="month-next" aria-label="Next month">›</button>
      </div>
      <div class="stats">
        ${stat("Salary received", fmt(model.cash.salaryReceivedPaise))}
        ${stat("Paid", fmt(model.cash.paidPaise))}
        ${stat("Pending", fmt(model.cash.pendingPaise))}
        ${stat("Skipped", fmt(model.cash.skippedPaise))}
        ${stat("Household actual", fmt(model.householdPaise))}
        ${stat("Allowance", fmt(allowance))}
      </div>
      <details><summary>Show calculations</summary>
        <p class="muted">Opening Bank ${fmt(model.openingBankPaise)} + Salary ${fmt(model.salaryPaise)}
        − Paid ${fmt(model.cash.paidPaise)} − Fixed reserve ${fmt(state.settings.fixedReservePaise)}
        − Household ${fmt(model.householdPaise)} → Bank ${fmt(model.bankPaise)}, Loan ${fmt(model.loanPaise)}.
        Safe to spend = Bank − Pending ${fmt(model.cash.pendingPaise)}.</p>
        <form id="settings-form" class="form inline">
          <label>Daily allowance (₹)<input name="daily" type="number" step="1" min="0"
            value="${daily / 100}"></label>
          <label>Fixed reserve / month (₹)<input name="reserve" type="number" step="1" min="0"
            value="${state.settings.fixedReservePaise / 100}"></label>
          <button class="primary" type="submit">Save settings</button>
        </form>
      </details>
    </section>
    <section class="card">
      <div class="card-head"><h2>Monthly cash flow</h2>
        <button data-action="cash-add">+ Category</button></div>
      <ul class="rows">${model.cash.rows.map((r) => cashFlowRow(r, key)).join("")}</ul>
    </section>
    <section class="card"><h2>Weeks in month</h2>
      ${weeks.map((w) => {
        const spent = sumPaise(countedSpendsInRange(state.spends, w.start, w.end));
        return `<div class="row"><span>${w.start} – ${w.end}</span>
          <strong>${fmt(spent)} / ${fmt(allowanceForDays(w.days, daily))}</strong></div>`;
      }).join("")}
    </section>
    <section class="card"><h2>Day by day</h2>
      <div class="day-bars">${[...byDay.entries()].sort().map(([date, amount]) => `
        <div class="day-bar" title="${date}: ${fmt(amount)}">
          <div style="height:${Math.max(4, (amount / maxDay) * 100)}%"></div>
          <span>${date.slice(8)}</span></div>`).join("") || `<p class="muted empty">No spends.</p>`}
      </div>
    </section>
    <section class="card"><h2>Categories</h2>
      ${categoryTotals(monthSpends).map((c) =>
        `<div class="row"><span>${esc(c.category)}</span><strong>${fmt(c.amountPaise)}</strong></div>`,
      ).join("") || `<p class="muted empty">No spends.</p>`}
    </section>`;
}

// ---------- Year ----------

function renderYear() {
  const year = ui.year;
  const daily = state.settings.dailyAllowancePaise;
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = monthKey(year, i);
    const spends = state.spends.filter((s) => monthKeyOf(s.date) === key && s.counted !== false);
    return { key, spent: sumPaise(spends), allowance: monthAllowancePaise(year, i, daily) };
  });
  const yearSpends = state.spends.filter((s) => s.date.startsWith(`${year}-`));
  const fixed = fixedForYear(state.fixedItems, year);
  const now = new Date();
  const elapsed = year < now.getFullYear() ? 12 : year > now.getFullYear() ? 0 : now.getMonth() + 1;
  const fixedBalance = fixedBalancePaise({
    monthlyReservePaise: state.settings.fixedReservePaise,
    elapsedMonths: elapsed,
    paidPaise: fixed.paidPaise,
  });
  const maxSpent = Math.max(1, ...months.map((m) => m.spent));

  return `
    ${hero(`${year} spent`, sumPaise(yearSpends.filter((s) => s.counted !== false)),
      `Allowance ${fmt(months.reduce((t, m) => t + m.allowance, 0))}`)}
    <section class="card">
      <div class="card-head">
        <button data-action="year-prev" aria-label="Previous year">‹</button>
        <h2>${year}</h2>
        <button data-action="year-next" aria-label="Next year">›</button>
      </div>
      ${months.map((m) => `
        <button class="month-bar" data-action="open-month" data-id="${m.key}">
          <span>${m.key}</span>
          <span class="bar grow"><span style="width:${(m.spent / maxSpent) * 100}%"></span></span>
          <strong>${fmt(m.spent)}</strong>
        </button>`).join("")}
    </section>
    <section class="card">
      <div class="card-head"><h2>Fixed — yearly</h2>
        <button data-action="fixed-add">+ Item</button></div>
      <div class="stats">
        ${stat("Fixed balance", fmt(fixedBalance))}
        ${stat("Paid", fmt(fixed.paidPaise))}
        ${stat("Pending", fmt(fixed.pendingPaise))}
        ${stat("Reserve / month", fmt(state.settings.fixedReservePaise))}
      </div>
      <ul class="rows">${fixed.rows.map((row) => `
        <li class="row"><div class="row-main"><strong>${esc(row.name)}</strong>
          <span class="muted">${row.status === "paid" ? "✓ Paid" : row.status === "skipped" ? "✓ Skipped" : "Pending"}</span></div>
          <strong class="amount">${fmt(row.effectiveAmountPaise)}</strong>
          <div class="row-actions">
            ${row.status === "pending" ? `
              <button data-action="fixed-status" data-id="${row.id}" data-status="paid">Paid</button>
              <button data-action="fixed-status" data-id="${row.id}" data-status="skipped">Skip</button>` : `
              <button data-action="fixed-status" data-id="${row.id}" data-status="pending">Undo</button>`}
            <button data-action="fixed-edit" data-id="${row.id}">Edit amount</button>
            <button data-action="fixed-delete" data-id="${row.id}">Delete</button>
          </div></li>`).join("") || `<p class="muted empty">No fixed items.</p>`}
      </ul>
    </section>
    <section class="card"><h2>Categories</h2>
      ${categoryTotals(yearSpends).map((c) =>
        `<div class="row"><span>${esc(c.category)}</span><strong>${fmt(c.amountPaise)}</strong></div>`,
      ).join("") || `<p class="muted empty">No spends.</p>`}
    </section>`;
}

// ---------- Loans ----------

function renderLoans() {
  const active = state.loans.filter((l) => !l.closed);
  const closed = state.loans.filter((l) => l.closed);
  const row = (loan) => `<li class="row"><div class="row-main">
      <strong>${esc(loan.name)}${loan.closed ? " · Closed" : ""}</strong>
      <span class="muted">EMI ${fmt(loan.emiPaise)}${loan.dueDay ? ` · due ${loan.dueDay}` : ""}
      · Paid so far ${fmt(loan.paidSoFarPaise ?? 0)}
      ${loan.lastUpdated ? ` · Updated ${loan.lastUpdated}` : ""}</span></div>
    <strong class="amount">${fmt(loan.outstandingPaise)}</strong>
    <div class="row-actions">
      ${loan.closed ? "" : `<button data-action="loan-emi" data-id="${loan.id}">Mark EMI paid</button>`}
      <button data-action="loan-edit" data-id="${loan.id}">Edit</button>
      <button data-action="loan-delete" data-id="${loan.id}">Delete</button>
    </div></li>`;
  return `
    ${hero("Loans outstanding", totalLoanOutstandingPaise(state.loans),
      `${active.length} active · EMI total ${fmt(sumPaise(active, (l) => l.emiPaise))}/month`)}
    <section class="card">
      <div class="card-head"><h2>Loans</h2><button data-action="loan-add">+ Loan</button></div>
      <p class="muted">Credit-card bills are not loans. EMI maths is approximate
        (full EMI reduces outstanding; no interest split).</p>
      <ul class="rows">${active.map(row).join("") || `<p class="muted empty">No active loans.</p>`}</ul>
      ${closed.length ? `<h3>Closed</h3><ul class="rows">${closed.map(row).join("")}</ul>` : ""}
    </section>`;
}

// ---------- Savings ----------

function renderSavings() {
  const total = sumPaise(state.savings, (s) => s.savedPaise);
  return `
    ${hero("Savings", total, `Counted in net worth ${fmt(countedSavingsPaise(state.savings))}`)}
    <section class="card">
      <div class="card-head"><h2>Savings</h2><button data-action="savings-add">+ Goal</button></div>
      <ul class="rows">${state.savings.map((s) => {
        const ratio = s.targetPaise > 0 ? Math.min(100, (s.savedPaise / s.targetPaise) * 100) : 0;
        return `<li class="row"><div class="row-main"><strong>${esc(s.name)}</strong>
          <span class="muted">${s.monthlyPaise ? `${fmt(s.monthlyPaise)}/month · ` : ""}
          ${s.nextDue ? `Next ${s.nextDue} · ` : ""}${s.countInNetWorth === false ? "Not in net worth" : "In net worth"}</span>
          <span class="bar"><span style="width:${ratio}%"></span></span></div>
          <strong class="amount">${fmt(s.savedPaise)}${s.targetPaise ? ` / ${fmt(s.targetPaise)}` : ""}</strong>
          <div class="row-actions">
            <button data-action="savings-contribute" data-id="${s.id}">Add contribution</button>
            <button data-action="savings-edit" data-id="${s.id}">Edit</button>
            <button data-action="savings-delete" data-id="${s.id}">Delete</button>
          </div></li>`;
      }).join("") || `<p class="muted empty">No savings goals.</p>`}</ul>
    </section>`;
}

// ---------- Net Worth ----------

function renderNetWorth() {
  const model = monthModel(monthKeyOf(todayISO));
  const assets = countedSavingsPaise(state.savings) + sumPaise(state.assets, (a) => a.amountPaise);
  const liabilities = totalLoanOutstandingPaise(state.loans) + model.loanPaise;
  const result = netWorth({ assetsPaise: assets, liabilitiesPaise: liabilities });
  return `
    ${hero("Net worth (partial)", result.netWorthPaise,
      "Partial: real bank/cash/card balances are not tracked here yet")}
    <section class="card"><h2>Net worth</h2>
      <div class="stats">
        ${stat("Assets", fmt(result.assetsPaise))}
        ${stat("Liabilities", fmt(result.liabilitiesPaise))}
        ${stat("Debt / assets", result.debtToAssetRatio === null ? "—" : `${(result.debtToAssetRatio * 100).toFixed(1)}%`)}
        ${stat("Overspend Loan", fmt(model.loanPaise))}
      </div>
      <p class="muted">Third-party accounts are excluded.</p>
      <div class="card-head"><h3>Other assets</h3><button data-action="asset-add">+ Asset</button></div>
      <ul class="rows">${state.assets.map((a) => `<li class="row">
        <div class="row-main"><strong>${esc(a.name)}</strong>
        <span class="muted">${a.valuationDate ? `Valued ${a.valuationDate}` : "No valuation date"}</span></div>
        <strong class="amount">${fmt(a.amountPaise)}</strong>
        <div class="row-actions">
          <button data-action="asset-edit" data-id="${a.id}">Edit</button>
          <button data-action="asset-delete" data-id="${a.id}">Delete</button>
        </div></li>`).join("") || `<p class="muted empty">No other assets.</p>`}</ul>
      <div class="card-head"><h3>Snapshots</h3>
        <button data-action="snapshot-add">Save snapshot</button></div>
      <ul class="rows">${[...state.netWorthSnapshots].reverse().map((s) => `
        <li class="row"><span>${esc(s.date)}</span><strong>${fmt(s.netWorthPaise)}</strong></li>`,
      ).join("") || `<p class="muted empty">No snapshots.</p>`}</ul>
    </section>`;
}

// ---------- Accounts (third-party) ----------

function renderAccounts() {
  const open = state.accounts.find((a) => a.id === ui.openAccountId);
  if (open) return renderAccountDetail(open);
  const total = state.accounts.reduce(
    (t, a) => t + accountLedger(a.transactions ?? []).balancePaise, 0,
  );
  return `
    ${hero("Third-party accounts", total, "Excluded from net worth")}
    <section class="card">
      <div class="card-head"><h2>Accounts</h2><button data-action="account-add">+ Account</button></div>
      <ul class="rows">${state.accounts.map((a) => {
        const { balancePaise } = accountLedger(a.transactions ?? []);
        return `<li class="row"><button class="row-open" data-action="account-open" data-id="${a.id}">
          <strong>${esc(a.name)}</strong>
          <span class="muted">${(a.transactions ?? []).length} transactions · ${(a.schemes ?? []).length} schemes</span>
          </button><strong class="amount">${fmt(balancePaise)}</strong></li>`;
      }).join("") || `<p class="muted empty">No accounts.</p>`}</ul>
    </section>`;
}

function renderAccountDetail(account) {
  const { rowsNewestFirst, balancePaise } = accountLedger(account.transactions ?? []);
  const query = ui.accountSearch.trim().toLowerCase();
  const rows = rowsNewestFirst.filter((r) =>
    (ui.accountFilter === "all" ||
      (ui.accountFilter === "in" ? r.amountPaise > 0 : r.amountPaise < 0)) &&
    (!query || `${r.title} ${r.category ?? ""} ${r.note ?? ""}`.toLowerCase().includes(query)),
  );
  return `
    ${hero(account.name, balancePaise, "Excluded from net worth")}
    <section class="card">
      <div class="card-head"><button data-action="account-back">‹ Accounts</button>
        <button data-action="account-txn-add" data-id="${account.id}">+ Transaction</button></div>
      <div class="filters">
        <input id="account-search" type="search" placeholder="Search transactions"
          value="${esc(ui.accountSearch)}" aria-label="Search transactions">
        <select id="account-filter" aria-label="Money in or out">
          <option value="all" ${ui.accountFilter === "all" ? "selected" : ""}>All</option>
          <option value="in" ${ui.accountFilter === "in" ? "selected" : ""}>Money in</option>
          <option value="out" ${ui.accountFilter === "out" ? "selected" : ""}>Money out</option>
        </select>
      </div>
      <ul class="rows">${rows.map((r) => `<li class="row">
        <div class="row-main"><strong>${esc(r.title)}</strong>
          <span class="muted">${r.date}${r.category ? ` · ${esc(r.category)}` : ""}${r.note ? ` · ${esc(r.note)}` : ""}
          · Balance ${fmt(r.runningBalancePaise)}</span></div>
        <strong class="amount ${r.amountPaise < 0 ? "negative" : ""}">${r.amountPaise < 0 ? "−" : "+"}${fmt(Math.abs(r.amountPaise))}</strong>
        <div class="row-actions">
          <button data-action="account-txn-delete" data-id="${account.id}" data-txn="${r.id}">Delete</button>
        </div></li>`).join("") || `<p class="muted empty">No transactions match.</p>`}</ul>
    </section>
    <section class="card">
      <div class="card-head"><h2>Schemes</h2>
        <button data-action="scheme-add" data-id="${account.id}">+ Scheme</button></div>
      ${(account.schemes ?? []).map((scheme) => {
        const progress = schemeProgress(scheme);
        return `<div class="scheme"><div class="row">
          <div class="row-main"><strong>${esc(scheme.name)}</strong>
            <span class="muted">${fmt(scheme.monthlyPaise)}/month · ${progress.paymentsMade} payments
            ${scheme.period ? ` · ${esc(scheme.period)}` : ""}</span></div>
          <strong class="amount">${fmt(progress.paidPaise)}${scheme.targetPaise ? ` / ${fmt(scheme.targetPaise)}` : ""}</strong>
          </div>
          ${progress.progressRatio !== null
            ? `<div class="bar"><div style="width:${Math.min(100, progress.progressRatio * 100)}%"></div></div>` : ""}
          <div class="row-actions">
            <button data-action="scheme-pay" data-id="${account.id}" data-scheme="${scheme.id}">Add payment</button>
            <button data-action="scheme-delete" data-id="${account.id}" data-scheme="${scheme.id}">Delete scheme</button>
          </div>
          <ul class="rows compact">${[...(scheme.payments ?? [])].reverse().map((p) => `
            <li class="row"><span>${p.date}</span><strong>${fmt(p.amountPaise)}</strong></li>`).join("")}
          </ul></div>`;
      }).join("") || `<p class="muted empty">No schemes.</p>`}
    </section>`;
}

// ---------- shell ----------

const RENDERERS = {
  Week: renderWeek, Month: renderMonth, Year: renderYear, Loans: renderLoans,
  Savings: renderSavings, "Net Worth": renderNetWorth, Accounts: renderAccounts,
};

function render() {
  app.innerHTML = `
    <header><h1>Personal Finance</h1><span class="muted">V1.1.1</span></header>
    <nav aria-label="Pages">${PAGES.map((page) => `
      <button data-action="page" data-id="${page}" class="${ui.page === page ? "active" : ""}"
        aria-current="${ui.page === page ? "page" : "false"}">${page}</button>`).join("")}
    </nav>
    <main>${RENDERERS[ui.page]()}</main>
    <footer>
      <button data-action="export">Export JSON</button>
      <label class="import-label">Import JSON<input id="import-file" type="file" accept="application/json" hidden></label>
      ${isSignedIn()
        ? `<button data-action="sync-now">Sync now</button>
           <button data-action="sync-signout">Sign out (${esc(signedInEmail() ?? "")})</button>`
        : `<button data-action="sync-connect">${syncConfig ? "Sign in & sync sheet" : "Connect private sheet"}</button>`}
      ${syncConfig ? `<button data-action="sync-forget">Forget sheet</button>` : ""}
      <span class="muted">${esc(syncStatus)} · V1.1.1</span>
    </footer>`;
  const search = document.querySelector("#account-search");
  search?.addEventListener("input", (event) => {
    ui.accountSearch = event.target.value;
    const pos = event.target.selectionStart;
    render();
    const again = document.querySelector("#account-search");
    again?.focus();
    again?.setSelectionRange(pos, pos);
  });
  document.querySelector("#account-filter")?.addEventListener("change", (event) => {
    ui.accountFilter = event.target.value;
    render();
  });
  document.querySelector("#import-file")?.addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      state = importStateJSON(await file.text());
      persist();
    } catch (error) {
      alert(error.message);
    }
  });
}

// ---------- prompts (small, explicit edits) ----------

function askText(label, current = "") {
  const value = prompt(label, current);
  return value === null || value.trim() === "" ? null : value.trim();
}
function askRupees(label, currentPaise = 0) {
  const value = prompt(label, currentPaise ? String(currentPaise / 100) : "");
  if (value === null || value.trim() === "") return null;
  const paise = rupeesToPaise(value);
  return Number.isFinite(paise) ? paise : null;
}
function confirmDelete(name) {
  return confirm(`Delete ${name}?`);
}

// ---------- actions ----------

const actions = {
  page: (id) => { ui.page = id; render(); },
  "open-add-spend": () => { ui.addSpendOpen = true; ui.editingSpendId = null; render(); },
  "close-spend-form": () => { ui.addSpendOpen = false; ui.editingSpendId = null; render(); },
  "edit-spend": (id) => { ui.addSpendOpen = true; ui.editingSpendId = id; render(); },
  "delete-spend": (id) => {
    const spend = state.spends.find((s) => s.id === id);
    if (spend && confirmDelete(spend.title)) {
      state.spends = state.spends.filter((s) => s.id !== id);
      persist();
    }
  },
  "toggle-counted": (id) => {
    const spend = state.spends.find((s) => s.id === id);
    if (spend) { spend.counted = spend.counted === false; persist(); }
  },
  "toggle-week": (id) => {
    ui.expandedWeeks.has(id) ? ui.expandedWeeks.delete(id) : ui.expandedWeeks.add(id);
    render();
  },
  "more-weeks": () => { ui.weeksShown += 8; render(); },
  "month-prev": () => { ui.month = addMonthsToKey(ui.month, -1); render(); },
  "month-next": () => { ui.month = addMonthsToKey(ui.month, 1); render(); },
  "year-prev": () => { ui.year -= 1; render(); },
  "year-next": () => { ui.year += 1; render(); },
  "open-month": (id) => { ui.month = id; ui.page = "Month"; render(); },

  "cash-status": (id, el) => {
    const category = state.cashFlowCategories.find((c) => c.id === id);
    category.statusByMonth ??= {};
    const previous = category.statusByMonth[ui.month] ?? {};
    category.statusByMonth[ui.month] = { ...previous, status: el.dataset.status };
    state.settings.startMonth ??= ui.month;
    persist();
  },
  "cash-edit": (id) => {
    const category = state.cashFlowCategories.find((c) => c.id === id);
    const amount = askRupees(`Amount for ${category.name} in ${ui.month} (₹)`,
      category.statusByMonth?.[ui.month]?.amountPaise ?? category.amountPaise);
    if (amount === null) return;
    category.statusByMonth ??= {};
    category.statusByMonth[ui.month] = { ...(category.statusByMonth[ui.month] ?? { status: "pending" }), amountPaise: amount };
    persist();
  },
  "cash-add": () => {
    const name = askText("Category name");
    if (!name) return;
    const amount = askRupees(`Monthly amount for ${name} (₹)`);
    if (amount === null) return;
    state.cashFlowCategories.push({
      id: newId(), name, kind: "expense", amountPaise: amount, statusByMonth: {},
    });
    persist();
  },
  "cash-delete": (id) => {
    const category = state.cashFlowCategories.find((c) => c.id === id);
    if (category && confirmDelete(category.name)) {
      state.cashFlowCategories = state.cashFlowCategories.filter((c) => c.id !== id);
      persist();
    }
  },

  "fixed-status": (id, el) => {
    const item = state.fixedItems.find((i) => i.id === id);
    item.statusByYear ??= {};
    item.statusByYear[String(ui.year)] = {
      ...(item.statusByYear[String(ui.year)] ?? {}), status: el.dataset.status,
    };
    persist();
  },
  "fixed-edit": (id) => {
    const item = state.fixedItems.find((i) => i.id === id);
    const amount = askRupees(`Amount for ${item.name} in ${ui.year} (₹)`, item.amountPaise);
    if (amount === null) return;
    item.statusByYear ??= {};
    item.statusByYear[String(ui.year)] = {
      ...(item.statusByYear[String(ui.year)] ?? { status: "pending" }), amountPaise: amount,
    };
    persist();
  },
  "fixed-add": () => {
    const name = askText("Fixed item name (e.g. Car insurance)");
    if (!name) return;
    const amount = askRupees(`Yearly amount for ${name} (₹)`);
    if (amount === null) return;
    state.fixedItems.push({ id: newId(), name, amountPaise: amount, statusByYear: {} });
    persist();
  },
  "fixed-delete": (id) => {
    const item = state.fixedItems.find((i) => i.id === id);
    if (item && confirmDelete(item.name)) {
      state.fixedItems = state.fixedItems.filter((i) => i.id !== id);
      persist();
    }
  },

  "loan-add": () => {
    const name = askText("Loan name");
    if (!name) return;
    const outstanding = askRupees("Outstanding (₹)");
    const emi = askRupees("EMI (₹)");
    if (outstanding === null || emi === null) return;
    state.loans.push({
      id: newId(), name, outstandingPaise: outstanding, emiPaise: emi,
      paidSoFarPaise: 0, dueDay: null, closed: false, lastUpdated: todayISO,
    });
    persist();
  },
  "loan-edit": (id) => {
    const loan = state.loans.find((l) => l.id === id);
    const outstanding = askRupees(`Outstanding for ${loan.name} (₹)`, loan.outstandingPaise);
    if (outstanding === null) return;
    loan.outstandingPaise = outstanding;
    loan.closed = outstanding === 0;
    loan.lastUpdated = todayISO;
    persist();
  },
  "loan-emi": (id) => {
    const index = state.loans.findIndex((l) => l.id === id);
    state.loans[index] = applyEmiPayment(state.loans[index], todayISO);
    persist();
  },
  "loan-delete": (id) => {
    const loan = state.loans.find((l) => l.id === id);
    if (loan && confirmDelete(loan.name)) {
      state.loans = state.loans.filter((l) => l.id !== id);
      persist();
    }
  },

  "savings-add": () => {
    const name = askText("Savings goal name");
    if (!name) return;
    const saved = askRupees("Saved so far (₹)") ?? 0;
    const target = askRupees("Target (₹, blank for none)") ?? 0;
    const monthly = askRupees("Monthly amount (₹, blank for none)") ?? 0;
    state.savings.push({
      id: newId(), name, savedPaise: saved, targetPaise: target,
      monthlyPaise: monthly, nextDue: null, countInNetWorth: true,
    });
    persist();
  },
  "savings-contribute": (id) => {
    const goal = state.savings.find((s) => s.id === id);
    const amount = askRupees(`Contribution to ${goal.name} (₹)`, goal.monthlyPaise);
    if (amount === null) return;
    goal.savedPaise += amount;
    persist();
  },
  "savings-edit": (id) => {
    const goal = state.savings.find((s) => s.id === id);
    const saved = askRupees(`Saved in ${goal.name} (₹)`, goal.savedPaise);
    if (saved === null) return;
    goal.savedPaise = saved;
    persist();
  },
  "savings-delete": (id) => {
    const goal = state.savings.find((s) => s.id === id);
    if (goal && confirmDelete(goal.name)) {
      state.savings = state.savings.filter((s) => s.id !== id);
      persist();
    }
  },

  "asset-add": () => {
    const name = askText("Asset name");
    if (!name) return;
    const amount = askRupees(`Value of ${name} (₹)`);
    if (amount === null) return;
    state.assets.push({ id: newId(), name, amountPaise: amount, valuationDate: todayISO });
    persist();
  },
  "asset-edit": (id) => {
    const asset = state.assets.find((a) => a.id === id);
    const amount = askRupees(`Value of ${asset.name} (₹)`, asset.amountPaise);
    if (amount === null) return;
    asset.amountPaise = amount;
    asset.valuationDate = todayISO;
    persist();
  },
  "asset-delete": (id) => {
    const asset = state.assets.find((a) => a.id === id);
    if (asset && confirmDelete(asset.name)) {
      state.assets = state.assets.filter((a) => a.id !== id);
      persist();
    }
  },
  "snapshot-add": () => {
    const model = monthModel(monthKeyOf(todayISO));
    const assets = countedSavingsPaise(state.savings) + sumPaise(state.assets, (a) => a.amountPaise);
    const liabilities = totalLoanOutstandingPaise(state.loans) + model.loanPaise;
    state.netWorthSnapshots.push({
      id: newId(), date: todayISO,
      netWorthPaise: netWorth({ assetsPaise: assets, liabilitiesPaise: liabilities }).netWorthPaise,
    });
    persist();
  },

  "account-add": () => {
    const name = askText("Account name (money tracked for someone else)");
    if (!name) return;
    state.accounts.push({ id: newId(), name, transactions: [], schemes: [] });
    persist();
  },
  "account-open": (id) => { ui.openAccountId = id; ui.accountSearch = ""; ui.accountFilter = "all"; render(); },
  "account-back": () => { ui.openAccountId = null; render(); },
  "account-txn-add": (id) => {
    const account = state.accounts.find((a) => a.id === id);
    const title = askText("Transaction title");
    if (!title) return;
    const amount = askRupees("Amount (₹) — positive = money in, negative = money out");
    if (amount === null) return;
    account.transactions ??= [];
    account.transactions.push({
      id: newId(), date: todayISO, title, category: "", note: "", amountPaise: amount,
    });
    persist();
  },
  "account-txn-delete": (id, el) => {
    const account = state.accounts.find((a) => a.id === id);
    if (!confirmDelete("this transaction")) return;
    account.transactions = account.transactions.filter((t) => t.id !== el.dataset.txn);
    persist();
  },
  "scheme-add": (id) => {
    const account = state.accounts.find((a) => a.id === id);
    const name = askText("Scheme name");
    if (!name) return;
    const monthly = askRupees("Monthly amount (₹)") ?? 0;
    const target = askRupees("Target (₹, blank for none)") ?? 0;
    account.schemes ??= [];
    account.schemes.push({
      id: newId(), name, monthlyPaise: monthly, targetPaise: target, period: "", payments: [],
    });
    persist();
  },
  "scheme-pay": (id, el) => {
    const account = state.accounts.find((a) => a.id === id);
    const scheme = account.schemes.find((s) => s.id === el.dataset.scheme);
    const amount = askRupees(`Payment for ${scheme.name} (₹)`, scheme.monthlyPaise);
    if (amount === null) return;
    scheme.payments ??= [];
    scheme.payments.push({ id: newId(), date: todayISO, amountPaise: amount });
    persist();
  },
  "scheme-delete": (id, el) => {
    const account = state.accounts.find((a) => a.id === id);
    const scheme = account.schemes.find((s) => s.id === el.dataset.scheme);
    if (scheme && confirmDelete(scheme.name)) {
      account.schemes = account.schemes.filter((s) => s.id !== scheme.id);
      persist();
    }
  },

  "sync-connect": () => connectSheet(),
  "sync-now": async () => {
    try {
      const server = await fetchServerState(syncConfig);
      applyingServerState = true;
      state = { ...server.state, spends: mergeSpends(server.state.spends, state.spends) };
      serverRevision = server.revision;
      saveState(state);
      applyingServerState = false;
      syncStatus = `Synced from sheet · rev ${serverRevision}`;
      render();
      queueSync();
    } catch (error) { syncStatus = `Sync error: ${error.message}`; render(); }
  },
  "sync-signout": () => { signOut(); syncStatus = "Signed out — local only"; render(); },
  "sync-forget": () => {
    if (confirm("Forget sheet connection on this browser? Sheet data is not deleted.")) {
      clearSyncConfig(); syncConfig = null; serverRevision = null;
      syncStatus = "Local only"; render();
    }
  },
  export: () => {
    const blob = new Blob([exportStateJSON(state)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `personal-finance-export-${todayISO}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  },
};

app.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  actions[button.dataset.action]?.(button.dataset.id, button);
});

app.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === "spend-form") {
    const spend = {
      id: form.dataset.id || newId(),
      date: data.get("date"),
      title: String(data.get("title")).trim(),
      category: data.get("category"),
      note: String(data.get("note") ?? "").trim(),
      amountPaise: rupeesToPaise(data.get("amount")),
      counted: data.get("counted") === "on",
    };
    const duplicate = findDuplicateSpend(state.spends, spend);
    if (duplicate && !confirm(`Possible duplicate of "${duplicate.title}" on ${duplicate.date}. Save anyway?`)) {
      return;
    }
    const index = state.spends.findIndex((s) => s.id === spend.id);
    if (index >= 0) state.spends[index] = spend;
    else state.spends.push(spend);
    state.settings.startMonth ??= monthKeyOf(spend.date);
    ui.addSpendOpen = false;
    ui.editingSpendId = null;
    persist();
  }
  if (form.id === "settings-form") {
    state.settings.dailyAllowancePaise = rupeesToPaise(data.get("daily"));
    state.settings.fixedReservePaise = rupeesToPaise(data.get("reserve"));
    state.settings.startMonth ??= ui.month;
    persist();
  }
});

render();
autoConnect();
