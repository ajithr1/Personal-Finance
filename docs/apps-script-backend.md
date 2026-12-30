# Private Google Sheet backend (V1.1.1)

The GitHub Pages website is **public code with no data**. Your financial data
stays in your **private Google Sheet**. This backend connects the two without
putting any sheet ID or secret in the public repo.

## How it works

```
GitHub Pages site (public code, empty)
        │  Google sign-in (ID token, memory only)
        ▼
Apps Script web app (bound to the private sheet — no sheet ID in code)
        │  verifies token + email allowlist (Ajith + Sony only)
        ▼
Private Google Sheet  PF_* tabs  ◄── Jadoo writes expense rows here
```

- The Apps Script project is created **inside** the sheet
  (Extensions → Apps Script), so `SpreadsheetApp.getActiveSpreadsheet()`
  finds it — the sheet ID never appears in code, the repo, or the website.
- Every API request must carry a Google ID token. The backend verifies it
  with Google (audience, issuer, expiry, verified email) and checks the
  email against the `ALLOWED_EMAILS` script property. Knowing the web-app
  URL alone grants nothing.
- The website stores only the backend URL + OAuth client ID (both public
  identifiers) and a remembered-login flag/email in that browser's
  localStorage. The ID token is kept in memory only.
- **Remembered login (V1.1.1):** after the first manual sign-in, opening
  the site on the same device/browser silently signs in again (Google One
  Tap auto-select) and syncs — no login prompt every time. This works only
  while that browser has a Google session and prior consent. Explicit
  **Sign out** disables auto-select on that browser; a new device/browser
  or an expired Google session asks for manual sign-in once. No token is
  stored, and the allowlist check is unchanged.

## One-time setup (Ajith, ~10 minutes)

Do **not** share passwords/OTPs with anyone during setup. Jadoo cannot do
the Google authorization steps for you.

1. Open your private Personal Finance sheet → **Extensions → Apps Script**.
2. Delete the default `Code.gs` content, paste in
   [`apps-script/Code.gs`](../apps-script/Code.gs). In Project Settings,
   enable “Show appsscript.json”, then replace it with
   [`apps-script/appsscript.json`](../apps-script/appsscript.json).
3. In the editor, run **`setup()`** once and approve the permissions
   (it creates the `PF_*` tabs in this sheet only).
4. Create the Google sign-in client:
   - [Google Cloud Console](https://console.cloud.google.com/) → APIs &
     Services → Credentials → Create credentials → OAuth client ID →
     **Web application**.
   - Authorized JavaScript origin: `https://ajithr1.github.io`
   - Copy the client ID (`…apps.googleusercontent.com`). It is a public
     identifier, not a secret.
   - If asked, configure the OAuth consent screen as External, add Ajith
     and Sony as test users (or publish it — the backend allowlist is the
     real gate either way).
5. Apps Script → Project Settings → **Script properties**, add:
   - `GOOGLE_CLIENT_ID` = the client ID from step 4
   - `ALLOWED_EMAILS` = Ajith's and Sony's Google emails, comma-separated
6. **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
     (“Anyone” only makes the URL reachable; the token + allowlist check
     protects the data. Never change the sheet's own sharing to public.)
   - Copy the web-app URL (`https://script.google.com/macros/s/…/exec`).
7. Open the website → footer **Connect private sheet** → paste the web-app
   URL and client ID → sign in with Google. Sony does the same on her phone
   with her own Google account; both see the same sheet data.

After changing `Code.gs`, redeploy: Deploy → Manage deployments → edit →
New version. The URL stays the same.

## Sheet tabs created by setup()

| Tab | Purpose |
|---|---|
| `PF_Meta` | Sync revision counter |
| `PF_StateChunks` | Canonical app state JSON, chunked under the 50k cell limit |
| `PF_Spends` | One row per spend — **Jadoo appends new expenses here** |
| `PF_Settings` | Budget settings (daily allowance, fixed reserve, openings) |
| `PF_CashFlow` | Monthly category Paid/Skip/amount rows |
| `PF_Audit` | Who changed what, when |

## Sync behaviour

- Website edits save instantly on screen, then sync in the background;
  the footer shows `Syncing… / Synced to sheet · rev N / Sync error: …`.
- If Jadoo or Sony changed the sheet meanwhile, the save is rejected as a
  conflict, the website pulls the latest, unions spends by ID (neither
  side loses a transaction), and pushes again.
- First connect: if the sheet is empty and the browser has local data, the
  local data is uploaded; otherwise the sheet wins.

## Security notes

- Never commit the sheet ID, exports, tokens, or personal data to this repo.
- Keep the sheet shared only with Ajith (+ Sony if she needs direct access;
  she does not need sheet access just to use the website).
- Revoke access anytime: remove an email from `ALLOWED_EMAILS`, or delete
  the web-app deployment.
- Text cells are formula-escaped (`=`, `+`, `-`, `@` prefixes) to prevent
  spreadsheet formula injection.
