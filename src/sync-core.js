// Pure helpers for the private Google Sheet sync (Apps Script backend).
// No secrets, sheet IDs, or personal data belong in this file: the backend
// URL and Google OAuth client ID are entered by the user in the browser and
// kept in localStorage; the sheet itself is bound to the Apps Script project.

export function isValidBackendUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return (
      url.protocol === "https:" &&
      url.hostname === "script.google.com" &&
      /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function isValidClientId(value) {
  return /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(
    String(value ?? "").trim(),
  );
}

export function normalizeTitle(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

// Deterministic key so Jadoo (or a retry) adding the same transaction twice
// is detected by the backend instead of double-counting.
export function idempotencyKeyForSpend(spend, sourceRef = "") {
  const parts = [
    spend?.date ?? "",
    spend?.amountPaise ?? "",
    normalizeTitle(spend?.title),
    normalizeTitle(sourceRef),
  ];
  return parts.join("|");
}

export function isDuplicateSpend(existing, candidate) {
  if (!candidate) return false;
  const key = candidate.idempotencyKey || idempotencyKeyForSpend(candidate);
  return (existing ?? []).some(
    (s) =>
      s.id !== candidate.id &&
      (s.idempotencyKey === key ||
        idempotencyKeyForSpend(s) === idempotencyKeyForSpend(candidate)),
  );
}

// Union of two spend lists by id; `local` wins for the same id. Used to
// recover from a revision conflict (e.g. Jadoo added a spend to the sheet
// while the website was open) without losing either side's new spends.
export function mergeSpends(serverSpends, localSpends) {
  const byId = new Map();
  for (const spend of serverSpends ?? []) byId.set(spend.id, spend);
  for (const spend of localSpends ?? []) byId.set(spend.id, spend);
  return [...byId.values()].sort((a, b) =>
    a.date === b.date ? String(a.id).localeCompare(String(b.id)) : a.date < b.date ? -1 : 1,
  );
}

export function isEmptyState(state) {
  if (!state) return true;
  const collections = [
    "spends", "fixedItems", "loans", "savings", "assets",
    "netWorthSnapshots", "accounts",
  ];
  const hasData = collections.some((key) => (state[key] ?? []).length > 0);
  const categories = state.cashFlowCategories ?? [];
  const hasCategories =
    categories.length > 1 ||
    categories.some((c) => c.amountPaise > 0 || Object.keys(c.statusByMonth ?? {}).length > 0);
  return !hasData && !hasCategories;
}

// Remember-login (V1.1.1): auto sign-in is attempted on load only when a
// sheet is configured and the user has not explicitly signed out on this
// browser/device. Configs saved by V1.1.0 have no flag and default to on.
export function shouldAutoSignIn(config) {
  return Boolean(
    config &&
    isValidBackendUrl(config.backendUrl) &&
    isValidClientId(config.clientId) &&
    config.rememberLogin !== false,
  );
}

// Decode (not verify) ID-token claims for display/expiry only. The backend
// still verifies signature, audience, issuer, expiry and the email
// allowlist on every request; nothing here grants access.
export function parseIdTokenClaims(token) {
  try {
    const part = String(token ?? "").split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/")
      .padEnd(Math.ceil(part.length / 4) * 4, "=");
    const payload = JSON.parse(atob(base64));
    return {
      email: typeof payload.email === "string" ? payload.email : null,
      expiresAtMs: Number.isFinite(payload.exp) ? payload.exp * 1000 : null,
    };
  } catch {
    return null;
  }
}

// Fresh = not expired, with a small skew so we re-auth before the backend
// rejects a token mid-sync. Unknown expiry is treated as not fresh.
export function isTokenFresh(claims, nowMs = Date.now(), skewMs = 60000) {
  return Boolean(claims?.expiresAtMs && claims.expiresAtMs - skewMs > nowMs);
}

// Split a long JSON string into sheet-cell-sized chunks (cell limit 50k).
export function chunkString(text, size = 40000) {
  const chunks = [];
  for (let i = 0; i < text.length; i += size) chunks.push(text.slice(i, i + size));
  return chunks.length ? chunks : [""];
}
