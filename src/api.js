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

import { isValidBackendUrl, isValidClientId } from "./sync-core.js";

const CONFIG_KEY = "personal-finance-sync-config-v1";
let idToken = null;
let tokenEmail = null;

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
  const clean = { backendUrl: config.backendUrl.trim(), clientId: config.clientId.trim() };
  storage?.setItem(CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function clearSyncConfig(storage = globalThis.localStorage) {
  storage?.removeItem(CONFIG_KEY);
  signOut();
}

export function isSignedIn() { return Boolean(idToken); }
export function signedInEmail() { return tokenEmail; }
export function signOut() { idToken = null; tokenEmail = null; }

function decodeEmail(jwt) {
  try {
    const payload = JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.email ?? null;
  } catch { return null; }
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

// Opens the Google account chooser; resolves with the signed-in email.
export async function signInWithGoogle(clientId) {
  await loadGoogleIdentity();
  return new Promise((resolve, reject) => {
    let settled = false;
    globalThis.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (settled) return;
        settled = true;
        if (!response?.credential) return reject(new Error("Google sign-in was cancelled."));
        idToken = response.credential;
        tokenEmail = decodeEmail(idToken);
        resolve(tokenEmail);
      },
    });
    globalThis.google.accounts.id.prompt((notification) => {
      if (!settled && (notification.isNotDisplayed() || notification.isSkippedMoment())) {
        settled = true;
        reject(new Error("Google sign-in prompt was blocked. Allow pop-ups/cookies for this site and retry."));
      }
    });
  });
}

// Simple request (text/plain) so no CORS preflight is needed; Apps Script
// cannot answer OPTIONS. The ID token travels in the JSON body, not the URL.
export async function apiCall(config, action, payload = {}, fetchImpl = globalThis.fetch) {
  if (!config) throw new Error("Sheet sync is not configured.");
  if (!idToken) throw new Error("Sign in with Google first.");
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
