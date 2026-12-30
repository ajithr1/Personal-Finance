/**
 * Personal Finance V1.1.0 — private Google Sheet backend (Apps Script).
 *
 * This script is BOUND to Ajith's private Personal Finance spreadsheet
 * (Extensions -> Apps Script inside that sheet), so no sheet ID exists in
 * code anywhere. The GitHub Pages website is public code with no data.
 *
 * Access control: every request must carry a Google ID token. The token is
 * verified with Google (audience, issuer, expiry, verified email) and the
 * email must be in the ALLOWED_EMAILS script property (Ajith + Sony).
 * Knowing the web-app URL alone grants nothing.
 *
 * Required Script Properties (Project Settings -> Script properties):
 *   GOOGLE_CLIENT_ID  OAuth web client ID (public identifier, not a secret)
 *   ALLOWED_EMAILS    comma-separated emails, e.g. "a@example.com,b@example.com"
 *
 * Run setup() once from the editor to create the PF_* tabs.
 * Deploy: Deploy -> New deployment -> Web app ->
 *   Execute as: Me | Who has access: Anyone
 * ("Anyone" only means the URL is reachable; the token + allowlist check
 * above is what protects the data. Do NOT put the sheet ID or any secret
 * in the public website code.)
 *
 * Jadoo expense flow: Jadoo writes rows directly to PF_Spends /
 * PF_Settings / PF_CashFlow in this private sheet (see
 * docs/jadoo-expense-flow.md). getState() merges those rows into the
 * canonical state, so the website picks them up on next sync.
 */

var TABS = {
  META: 'PF_Meta',
  CHUNKS: 'PF_StateChunks',
  SPENDS: 'PF_Spends',
  SETTINGS: 'PF_Settings',
  CASHFLOW: 'PF_CashFlow',
  AUDIT: 'PF_Audit'
};

var HEADERS = {
  PF_Meta: ['key', 'value'],
  PF_StateChunks: ['seq', 'chunk'],
  PF_Spends: ['id', 'date', 'title', 'category', 'subcategory', 'note',
    'amount_paise', 'counted', 'source', 'idempotency_key', 'deleted', 'updated_at'],
  PF_Settings: ['key', 'value', 'updated_at', 'source'],
  PF_CashFlow: ['month', 'category_id', 'category_name', 'kind', 'status',
    'amount_paise', 'updated_at', 'source'],
  PF_Audit: ['timestamp', 'actor', 'action', 'details']
};

var CHUNK_SIZE = 40000; // Sheets cell limit is 50,000 characters.
var MAX_BODY_CHARS = 5000000;

/* ---------------- entry points ---------------- */

function doGet() {
  return json_({ ok: true, service: 'personal-finance', version: '1.1.0',
    message: 'POST with a Google ID token. See docs/apps-script-backend.md.' });
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (JSON.stringify(body).length > MAX_BODY_CHARS) throw coded_('too_large', 'Request too large.');
    var email = verifyCaller_(body.idToken);
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      switch (body.action) {
        case 'getState': return json_(getState_(email));
        case 'saveState': return json_(saveState_(email, body.state, body.baseRevision));
        case 'addSpend': return json_(addSpend_(email, body.spend));
        default: throw coded_('bad_action', 'Unknown action.');
      }
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, code: err.code || 'error', error: String(err.message || err),
      revision: err.revision });
  }
}

/** Run once from the Apps Script editor to create tabs + headers. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(function (name) {
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]]);
      sheet.setFrozenRows(1);
    }
  });
  if (!getMeta_('revision')) setMeta_('revision', '0');
  audit_('setup', 'setup', 'PF_* tabs ready');
  return 'Personal Finance backend tabs ready. Set GOOGLE_CLIENT_ID and ALLOWED_EMAILS script properties, then deploy as a web app.';
}

/* ---------------- auth ---------------- */

function verifyCaller_(idToken) {
  if (!idToken) throw coded_('unauthorized', 'Missing Google ID token.');
  var props = PropertiesService.getScriptProperties();
  var clientId = props.getProperty('GOOGLE_CLIENT_ID');
  var allowed = (props.getProperty('ALLOWED_EMAILS') || '')
    .split(',').map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean);
  if (!clientId || !allowed.length) {
    throw coded_('not_configured', 'Backend not configured: set GOOGLE_CLIENT_ID and ALLOWED_EMAILS script properties.');
  }
  var response = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true });
  if (response.getResponseCode() !== 200) throw coded_('unauthorized', 'Invalid Google ID token.');
  var info = JSON.parse(response.getContentText());
  var nowSec = Math.floor(Date.now() / 1000);
  var email = String(info.email || '').toLowerCase();
  if (info.aud !== clientId) throw coded_('unauthorized', 'Token audience mismatch.');
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') {
    throw coded_('unauthorized', 'Token issuer mismatch.');
  }
  if (!info.exp || Number(info.exp) < nowSec) throw coded_('unauthorized', 'Token expired; sign in again.');
  if (String(info.email_verified) !== 'true') throw coded_('unauthorized', 'Email not verified.');
  if (allowed.indexOf(email) === -1) throw coded_('forbidden', 'This Google account is not allowed.');
  return email;
}

/* ---------------- state ---------------- */

function emptyState_() {
  return { version: 1,
    settings: { dailyAllowancePaise: 68000, fixedReservePaise: 0,
      openingBankPaise: 0, openingLoanPaise: 0, startMonth: null },
    spends: [],
    cashFlowCategories: [{ id: 'salary', name: 'Salary', kind: 'income', amountPaise: 0, statusByMonth: {} }],
    fixedItems: [], loans: [], savings: [], assets: [],
    netWorthSnapshots: [], accounts: [] };
}

function loadCanonical_() {
  var sheet = sheet_(TABS.CHUNKS);
  var rows = sheet.getLastRow() > 1
    ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues() : [];
  rows.sort(function (a, b) { return Number(a[0]) - Number(b[0]); });
  var text = rows.map(function (r) { return String(r[1] || ''); }).join('');
  if (!text) return emptyState_();
  var parsed = JSON.parse(text);
  var base = emptyState_();
  Object.keys(parsed).forEach(function (k) { base[k] = parsed[k]; });
  base.settings = Object.assign(emptyState_().settings, parsed.settings || {});
  return base;
}

function storeCanonical_(state) {
  var text = JSON.stringify(state);
  var chunks = [];
  for (var i = 0; i < text.length; i += CHUNK_SIZE) chunks.push(text.slice(i, i + CHUNK_SIZE));
  if (!chunks.length) chunks = [''];
  var sheet = sheet_(TABS.CHUNKS);
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).clearContent();
  sheet.getRange(2, 1, chunks.length, 2)
    .setValues(chunks.map(function (c, i) { return [i, c]; }));
}

/**
 * Merge row-level tabs (where Jadoo writes) into canonical state.
 * Returns true when anything changed.
 */
function mergeRowTabs_(state) {
  var changed = false;

  // PF_Spends: upsert by id, honour tombstones.
  var spendRows = readRows_(TABS.SPENDS);
  var byId = {};
  state.spends.forEach(function (s) { byId[s.id] = s; });
  spendRows.forEach(function (r) {
    if (!r.id) return;
    if (String(r.deleted).toLowerCase() === 'true' || r.deleted === true) {
      if (byId[r.id]) { delete byId[r.id]; changed = true; }
      return;
    }
    var spend = {
      id: String(r.id), date: dateString_(r.date), title: String(r.title || ''),
      category: String(r.category || 'Other'),
      subcategory: String(r.subcategory || ''), note: String(r.note || ''),
      amountPaise: Math.round(Number(r.amount_paise) || 0),
      counted: !(String(r.counted).toLowerCase() === 'false' || r.counted === false),
      source: String(r.source || ''), idempotencyKey: String(r.idempotency_key || '')
    };
    if (JSON.stringify(byId[spend.id]) !== JSON.stringify(spend)) {
      byId[spend.id] = spend; changed = true;
    }
  });
  state.spends = Object.keys(byId).map(function (id) { return byId[id]; })
    .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

  // PF_Settings: key/value overlays (dailyAllowancePaise, fixedReservePaise,
  // openingBankPaise, openingLoanPaise, startMonth).
  readRows_(TABS.SETTINGS).forEach(function (r) {
    if (!r.key) return;
    var value = r.key === 'startMonth' ? String(r.value || '') || null
      : Math.round(Number(r.value) || 0);
    if (state.settings[r.key] !== value) { state.settings[r.key] = value; changed = true; }
  });

  // PF_CashFlow: per-month category status/amount overlays.
  readRows_(TABS.CASHFLOW).forEach(function (r) {
    if (!r.month || !r.category_id) return;
    var category = state.cashFlowCategories.filter(function (c) {
      return c.id === String(r.category_id);
    })[0];
    if (!category) {
      category = { id: String(r.category_id), name: String(r.category_name || r.category_id),
        kind: r.kind === 'income' ? 'income' : 'expense',
        amountPaise: Math.round(Number(r.amount_paise) || 0), statusByMonth: {} };
      state.cashFlowCategories.push(category); changed = true;
    }
    category.statusByMonth = category.statusByMonth || {};
    var entry = { status: ['paid', 'skipped'].indexOf(r.status) >= 0 ? r.status : 'pending',
      amountPaise: Math.round(Number(r.amount_paise) || 0) };
    if (JSON.stringify(category.statusByMonth[r.month]) !== JSON.stringify(entry)) {
      category.statusByMonth[r.month] = entry; changed = true;
    }
  });

  return changed;
}

/** Mirror canonical state back to the row tabs Jadoo reads/writes. */
function mirrorRowTabs_(state, source) {
  var now = new Date().toISOString();
  writeRows_(TABS.SPENDS, state.spends.map(function (s) {
    return [s.id, s.date, safeCell_(s.title), safeCell_(s.category),
      safeCell_(s.subcategory || ''), safeCell_(s.note || ''), s.amountPaise,
      s.counted !== false, safeCell_(s.source || source),
      safeCell_(s.idempotencyKey || ''), false, now];
  }));
  writeRows_(TABS.SETTINGS, Object.keys(state.settings).map(function (key) {
    return [key, state.settings[key] === null ? '' : state.settings[key], now, source];
  }));
  var cashRows = [];
  state.cashFlowCategories.forEach(function (c) {
    Object.keys(c.statusByMonth || {}).forEach(function (month) {
      var entry = c.statusByMonth[month] || {};
      cashRows.push([month, c.id, safeCell_(c.name), c.kind,
        entry.status || 'pending',
        entry.amountPaise != null ? entry.amountPaise : c.amountPaise, now, source]);
    });
  });
  writeRows_(TABS.CASHFLOW, cashRows);
}

function getState_(email) {
  var state = loadCanonical_();
  var revision = Number(getMeta_('revision') || 0);
  if (mergeRowTabs_(state)) {
    revision += 1;
    storeCanonical_(state);
    setMeta_('revision', String(revision));
    audit_(email, 'merge-row-tabs', 'revision ' + revision);
  }
  return { ok: true, revision: revision, state: state };
}

function saveState_(email, incoming, baseRevision) {
  if (!incoming || incoming.version !== 1 || !Array.isArray(incoming.spends)) {
    throw coded_('bad_state', 'State payload is invalid.');
  }
  // Fold in any Jadoo rows first so a stale website cannot erase them.
  var current = loadCanonical_();
  var revision = Number(getMeta_('revision') || 0);
  if (mergeRowTabs_(current)) {
    revision += 1;
    storeCanonical_(current);
    setMeta_('revision', String(revision));
  }
  if (Number(baseRevision) !== revision) {
    var err = coded_('conflict', 'Sheet changed since last sync. Reloading latest.');
    err.revision = revision;
    throw err;
  }
  storeCanonical_(incoming);
  mirrorRowTabs_(incoming, 'website');
  revision += 1;
  setMeta_('revision', String(revision));
  audit_(email, 'saveState', 'revision ' + revision + ', spends ' + incoming.spends.length);
  return { ok: true, revision: revision };
}

function addSpend_(email, spend) {
  validateSpend_(spend);
  var state = loadCanonical_();
  mergeRowTabs_(state);
  var key = spend.idempotencyKey || idempotencyKey_(spend);
  var duplicate = state.spends.filter(function (s) {
    return s.id === spend.id || (key && s.idempotencyKey === key) ||
      idempotencyKey_(s) === idempotencyKey_(spend);
  })[0];
  if (duplicate) {
    return { ok: true, duplicate: true, spend: duplicate,
      revision: Number(getMeta_('revision') || 0), state: state };
  }
  spend.idempotencyKey = key;
  spend.source = spend.source || 'website';
  state.spends.push(spend);
  if (!state.settings.startMonth) state.settings.startMonth = spend.date.slice(0, 7);
  storeCanonical_(state);
  mirrorRowTabs_(state, spend.source);
  var revision = Number(getMeta_('revision') || 0) + 1;
  setMeta_('revision', String(revision));
  audit_(email, 'addSpend', spend.date + ' ' + spend.title + ' ' + spend.amountPaise);
  return { ok: true, duplicate: false, spend: spend, revision: revision, state: state };
}

/* ---------------- helpers ---------------- */

function validateSpend_(spend) {
  if (!spend || !spend.id || !/^\d{4}-\d{2}-\d{2}$/.test(spend.date || '') ||
      !String(spend.title || '').trim() ||
      !isFinite(Number(spend.amountPaise)) || Number(spend.amountPaise) < 0) {
    throw coded_('bad_spend', 'Spend needs id, YYYY-MM-DD date, title, and amountPaise >= 0.');
  }
  spend.amountPaise = Math.round(Number(spend.amountPaise));
  spend.counted = spend.counted !== false;
}

function idempotencyKey_(spend) {
  return [spend.date, spend.amountPaise,
    String(spend.title || '').trim().toLowerCase().replace(/\s+/g, ' ')].join('|');
}

function sheet_(name) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sheet) throw coded_('not_setup', 'Run setup() once in the Apps Script editor.');
  return sheet;
}

function readRows_(name) {
  var sheet = sheet_(name);
  if (sheet.getLastRow() < 2) return [];
  var headers = HEADERS[name];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues()
    .map(function (row) {
      var obj = {};
      headers.forEach(function (h, i) { obj[h] = row[i]; });
      return obj;
    });
}

function writeRows_(name, rows) {
  var sheet = sheet_(name);
  var width = HEADERS[name].length;
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, width).clearContent();
  }
  if (rows.length) sheet.getRange(2, 1, rows.length, width).setValues(rows);
}

function getMeta_(key) {
  var rows = readRows_(TABS.META);
  for (var i = 0; i < rows.length; i++) if (rows[i].key === key) return rows[i].value;
  return null;
}

function setMeta_(key, value) {
  var sheet = sheet_(TABS.META);
  var rows = readRows_(TABS.META);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].key === key) { sheet.getRange(i + 2, 2).setValue(value); return; }
  }
  sheet.appendRow([key, value]);
}

function audit_(actor, action, details) {
  try {
    sheet_(TABS.AUDIT).appendRow([new Date().toISOString(), actor, action, safeCell_(details)]);
  } catch (e) { /* audit must never break a write */ }
}

// Prevent spreadsheet formula injection from user/Jadoo-entered text.
function safeCell_(value) {
  var text = String(value == null ? '' : value);
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

function dateString_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(value || '').slice(0, 10);
}

function coded_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
