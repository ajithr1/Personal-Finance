// Website -> Apps Script backend client.
//
// Security model:
// - The GitHub Pages site is public code with NO data, sheet ID, or secrets.
// - The user pastes their own Apps Script web-app URL + Google OAuth client
//   ID once; both are public identifiers kept only in this browser.
// - Sign-in uses Google Identity Services; the short-lived ID token is kept
//   in memory only (never localStorage) and sent to the backend, which
//   verifies it and checks the email against its private allowlist
//   (Ajith + Sony). Knowing the backend URL alone grants nothing.
// - Remember login (V1.1.1): no token is stored. On load, Google One Tap
//   auto-select silently re-issues a fresh ID token when this browser still
//   has a Google session and prior consent, so there is no login prompt on
//   the same device. Explicit sign-out disables auto-select and clears the
//   remembered flag; a new device/browser or an expired Google session
//   falls back to the manual Sign in button. Allowlist checks unchanged.

import {
  isValidBackendUrl, isValidClientId, shouldAutoSignIn,
  parseIdTokenClaims, isTokenFresh,
} from "./sync-core.js";

const CONFIG_KEY = "personal-finance-sync-config-v1";
let idToken = null;
let tokenClaims = null;

export function loadSyncConfig(storage = globalThis.localStorage) {
  try {
    const parsed = JSON.parse(storage?.getItem(CONFIG_KEY) ?? "null");
    if (parsed && isValidBackendUrl(parsed.backendUrl) && isValidClientId(parsed.clientId)) {
      return parsed;
    }
  } catch { /* fall through */ }
  return null;
}

export function saveSyncConfig(config, storage = globalThis.localStorage) {
  if (!isValidBackendUrl(config?.backendUrl)) throw new Error("Backend URL must be an Apps Script /exec URL.");
  if (!isValidClientId(config?.clientId)) throw new Error("Google client ID looks invalid.");
  const clean = {
    backendUrl: config.backendUrl.trim(),
    clientId: config.clientId.trim(),
    rememberLogin: config.rememberLogin !== false,
    rememberedEmail: typeof config.rememberedEmail === "string" ? config.rememberedEmail : null,
  };
  storage?.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function clearSyncConfig(storage = globalThis.localStorage) {
  storage?.removeItem(CONFIG_KEY);
  signOut();
}

export function isSignedIn() {
  if (idToken && !isTokenFresh(tokenClaims)) { idToken = null; tokenClaims = null; }
  return Boolean(idToken);
}
export function signedInEmail() { return isSignedIn() ? tokenClaims?.email ?? null : null; }

// Explicit sign-out: forget the token, stop Google auto-select on this
// browser, and persist rememberLogin=false so the next load does not
// silently sign back in. Manual sign-in turns remembering back on.
export function signOut(storage = globalThis.localStorage) {
  idToken = null;
  tokenClaims = null;
  try { globalThis.google?.accounts?.id?.disableAutoSelect(); } catch { /* not loaded */ }
  const config = loadSyncConfig(storage);
  if (config) saveSyncConfig({ ...config, rememberLogin: false, rememberedEmail: null }, storage);
}

function rememberLogin(email, storage = globalThis.localStorage) {
  const config = loadSyncConfig(storage);
  if (config) saveSyncConfig({ ...config, rememberLogin: true, rememberedEmail: email }, storage);
}

let gisPromise = null;
function loadGoogleIdentity() {
  if (globalThis.google?.accounts?.id) return Promise.resolve();
  gisPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load Google sign-in."));
    document.head.append(script);
  });
  return gisPromise;
}

// Manual sign-in opens the Google account chooser. With { auto: true }
// (page load / token expiry) One Tap auto-select silently returns a fresh
// token when this browser has a Google session + prior consent; if it
// cannot, it rejects with code "auto_sign_in_unavailable" and shows no
// blocking prompt, so the caller can leave the Sign in button visible.
export async function signInWithGoogle(clientId, { auto = false } = {}) {
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (message, code) => {
      if (settled) return;
      settled = true;
      const error = new Error(message);
      if (code) error.code = code;
      reject(error);
    };
    globalThis.google.accounts.id.initialize({
      client_id: clientId,
      auto_select: auto,
      cancel_on_tap_outside: !auto,
      itp_support: true,
      callback: (response) => {
        if (settled) return;
        if (!response?.credential) {
          return fail("Google sign-in was cancelled.", auto ? "auto_sign_in_unavailable" : undefined);
        }
        settled = true;
        idToken = response.credential;
        tokenClaims = parseIdTokenClaims(idToken);
        rememberLogin(tokenClaims?.email ?? null);
        resolve(tokenClaims?.email ?? null);
      },
    });
    globalThis.google.accounts.id.prompt((notification) => {
      if (settled) return;
      if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
        if (auto) fail("Auto sign-in unavailable on this device.", "auto_sign_in_unavailable");
        else fail("Google sign-in prompt was blocked. Allow pop-ups/cookies for this site and retry.");
      }
    });
  });
}

// Silent remembered-login attempt. Resolves with the email, or null when
// auto sign-in is not applicable/available (signed out, new device, Google
// session expired). Never throws for the unavailable case.
export async function tryAutoSignIn(config) {
  if (!shouldAutoSignIn(config) || isSignedIn()) return signedInEmail();
  try {
    return await signInWithGoogle(config.clientId, { auto: true });
  } catch {
    return null;
  }
}

// Simple request (text/plain) so no CORS preflight is needed; Apps Script
// cannot answer OPTIONS. The ID token travels in the JSON body, not the URL.
export async function apiCall(config, action, payload = {}, fetchImpl = globalThis.fetch) {
  if (!config) throw new Error("Sheet sync is not configured.");
  if (!isSignedIn()) throw new Error("Sign in with Google first.");
  const response = await fetchImpl(config.backendUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, idToken, ...payload }),
    redirect: "follow",
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("Backend returned an unreadable response."); }
  if (!data.ok) {
    const error = new Error(data.error || "Backend request failed.");
    error.code = data.code || "backend_error";
    error.revision = data.revision;
    throw error;
  }
  return data;
}

export const fetchServerState = (config) => apiCall(config, "getState");
export const pushServerState = (config, state, baseRevision) =>
  apiCall(config, "saveState", { state, baseRevision });
export const addSpendOnServer = (config, spend) => apiCall(config, "addSpend", { spend });
