import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isValidBackendUrl, isValidClientId, idempotencyKeyForSpend,
  isDuplicateSpend, mergeSpends, isEmptyState, chunkString,
  shouldAutoSignIn, parseIdTokenClaims, isTokenFresh,
} from "../src/sync-core.js";
import {
  loadSyncConfig, saveSyncConfig, signOut, tryAutoSignIn, isSignedIn,
} from "../src/api.js";

const memoryStorage = () => {
  const store = new Map();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
};
const validConfig = {
  backendUrl: "https://script.google.com/macros/s/DEPLOYMENT_ID/exec",
  clientId: "123-abc.apps.googleusercontent.com",
};

test("backend URL must be an Apps Script /exec URL", () => {
  assert.equal(isValidBackendUrl("https://script.google.com/macros/s/DEPLOYMENT_ID/exec"), true);
  assert.equal(isValidBackendUrl("https://script.google.com/macros/s/DEPLOYMENT_ID/dev"), false);
  assert.equal(isValidBackendUrl("http://script.google.com/macros/s/DEPLOYMENT_ID/exec"), false);
  assert.equal(isValidBackendUrl("https://example.com/macros/s/DEPLOYMENT_ID/exec"), false);
  assert.equal(isValidBackendUrl(""), false);
});

test("client ID validation", () => {
  assert.equal(isValidClientId("123456789-abc123.apps.googleusercontent.com"), true);
  assert.equal(isValidClientId("not-a-client-id"), false);
});

test("sync config round-trips through storage, rejects bad values", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  const config = saveSyncConfig({
    backendUrl: "https://script.google.com/macros/s/DEPLOYMENT_ID/exec",
    clientId: "123-abc.apps.googleusercontent.com",
  }, storage);
  assert.deepEqual(loadSyncConfig(storage), config);
  assert.throws(() => saveSyncConfig({ backendUrl: "https://evil.example/x", clientId: config.clientId }, storage));
});

test("idempotency key is stable across title casing/spacing", () => {
  const a = { date: "2026-12-30", amountPaise: 22000, title: "AbhiBus  Ticket" };
  const b = { date: "2026-12-30", amountPaise: 22000, title: "abhibus ticket" };
  assert.equal(idempotencyKeyForSpend(a), idempotencyKeyForSpend(b));
  assert.notEqual(idempotencyKeyForSpend(a, "email-1"), idempotencyKeyForSpend(a, "email-2"));
});

test("duplicate detection ignores self, catches same date+amount+title", () => {
  const existing = [{ id: "1", date: "2026-12-30", amountPaise: 5000, title: "Tea" }];
  assert.equal(isDuplicateSpend(existing, { id: "2", date: "2026-12-30", amountPaise: 5000, title: "tea" }), true);
  assert.equal(isDuplicateSpend(existing, { id: "1", date: "2026-12-30", amountPaise: 5000, title: "Tea" }), false);
  assert.equal(isDuplicateSpend(existing, { id: "3", date: "2026-12-30", amountPaise: 6000, title: "Tea" }), false);
});

test("mergeSpends unions by id, local wins, sorted by date", () => {
  const server = [
    { id: "a", date: "2026-12-29", amountPaise: 100, title: "Server" },
    { id: "b", date: "2026-12-30", amountPaise: 200, title: "Jadoo added" },
  ];
  const local = [
    { id: "a", date: "2026-12-29", amountPaise: 150, title: "Edited locally" },
    { id: "c", date: "2026-12-30", amountPaise: 300, title: "Local new" },
  ];
  const merged = mergeSpends(server, local);
  assert.deepEqual(merged.map((s) => s.id), ["a", "b", "c"]);
  assert.equal(merged[0].amountPaise, 150);
});

test("isEmptyState distinguishes fresh vs seeded state", () => {
  assert.equal(isEmptyState(null), true);
  assert.equal(isEmptyState({ spends: [], cashFlowCategories: [{ id: "salary", amountPaise: 0, statusByMonth: {} }] }), true);
  assert.equal(isEmptyState({ spends: [{ id: "x" }], cashFlowCategories: [] }), false);
  assert.equal(isEmptyState({ spends: [], cashFlowCategories: [{ id: "salary", amountPaise: 10200000, statusByMonth: {} }] }), false);
});

test("chunkString splits and rejoins losslessly", () => {
  const text = "x".repeat(95000);
  const chunks = chunkString(text);
  assert.equal(chunks.length, 3);
  assert.equal(chunks.join(""), text);
  assert.deepEqual(chunkString(""), [""]);
});

test("remembered login defaults on, explicit sign-out turns it off", () => {
  const storage = memoryStorage();
  // V1.1.0 configs have no flag: auto sign-in still applies.
  assert.equal(shouldAutoSignIn(validConfig), true);
  const saved = saveSyncConfig(validConfig, storage);
  assert.equal(saved.rememberLogin, true);
  assert.equal(shouldAutoSignIn(loadSyncConfig(storage)), true);
  signOut(storage);
  const after = loadSyncConfig(storage);
  assert.equal(after.rememberLogin, false);
  assert.equal(after.rememberedEmail, null);
  assert.equal(shouldAutoSignIn(after), false);
  assert.equal(isSignedIn(), false);
});

test("shouldAutoSignIn rejects missing/invalid config", () => {
  assert.equal(shouldAutoSignIn(null), false);
  assert.equal(shouldAutoSignIn({ backendUrl: "https://evil.example/x", clientId: validConfig.clientId }), false);
  assert.equal(shouldAutoSignIn({ ...validConfig, rememberLogin: false }), false);
});

test("tryAutoSignIn is a no-op when signed out / not configured", async () => {
  assert.equal(await tryAutoSignIn(null), null);
  assert.equal(await tryAutoSignIn({ ...validConfig, rememberLogin: false }), null);
});

test("ID token claims parse email/expiry; freshness respects skew", () => {
  const payload = Buffer.from(JSON.stringify({ email: "a@example.com", exp: 2000000000 }))
    .toString("base64url");
  const claims = parseIdTokenClaims(`header.${payload}.signature`);
  assert.equal(claims.email, "a@example.com");
  assert.equal(claims.expiresAtMs, 2000000000000);
  assert.equal(isTokenFresh(claims, 2000000000000 - 120000), true);
  assert.equal(isTokenFresh(claims, 2000000000000 - 30000), false);
  assert.equal(isTokenFresh(claims, 2000000000000 + 1), false);
  assert.equal(parseIdTokenClaims("not-a-jwt"), null);
  assert.equal(isTokenFresh(null), false);
});
