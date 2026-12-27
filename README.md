# Splitra

Mobile-first LKR expense sharing for small trips. Every verified Google account can create a private trip. Invites grant access to one trip. Guest claims require an owner-issued link bound to a specific Google email.

## Install on a phone

Open [Splitra](https://splitra-nine.vercel.app) online. The web deployment serves both platforms. No app store account is needed.

- On iPhone, open Safari, choose Share, then Add to Home Screen. Turn on Open as Web App if shown and tap Add.
- On Android, open Chrome, choose the menu, then Add to Home screen and Install. Some versions show Install app directly.

Open the installed app online first and sign in there before taking it offline. Device-only trips are tied to the browser storage where you created them.

## Run locally

Use Node 22, npm and Chrome. Install dependencies with `npm ci`. Set these values in the ignored `.env` for shared trips.

| Key                | Used for                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`     | Server-only PostgreSQL 15+ connection URL with TLS                                                                             |
| `GOOGLE_CLIENT_ID` | Google web application client ID. Register `http://localhost:5173` and the production origin as authorized JavaScript origins. |

Run `npm run migrate` once per database, then `npm run dev`. Open [Splitra locally](http://localhost:5173). The Google button requests an ID token. The server verifies its audience, signature and verified email. The app does not read `GOOGLE_CLIENT_SECRET`. Keep deployment tokens in GitHub Actions secrets only. Sign in again after reload or token expiration to sync.

Device-only mode works without credentials. Its trips stay separate from shared trips. Clearing browser storage removes local trips and unsynced edits. Export JSON before clearing storage. Treat exports as private.

## Database

Apply immutable SQL files in [migrations](migrations) in filename order with `npm run migrate`. A transaction-scoped advisory lock serializes runs. The runner checks recorded checksums before applying new files. Back up before upgrading a populated project. Use a new forward migration to correct an applied migration.

The event log is authoritative. The API serializes writes per trip and updates relational tables in the same transaction. The server derives the member from the verified subject. Never give browsers database credentials. See [implementation decisions](Splitra-Plan.md#11-implementation-decisions-supersede-earlier-proposals).

## Checks and deployment

Run `npm run check` for formatting, Biome, strict TypeScript, calculation and embedded PostgreSQL tests, production build and the Chrome offline test. CI verifies commits in each push and pull request, audits runtime dependencies and uploads the built client. The server API also needs deployment.

For production, use a Vercel project with the Vite preset, `npm run build` and output directory `dist`. Set `DATABASE_URL` and `GOOGLE_CLIENT_ID` in Vercel production. Configure GitHub Actions secrets `DATABASE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Enable the repository variable `DEPLOY_ENABLED=true` after confirming free hosting eligibility. Use the workflow as the sole production deployment path. It applies migrations and deploys after successful checks on main.

## Pilot checklist

Test Google login and the installed PWA on the group’s actual iPhones. Load the app online before testing a cold launch offline. Sync two phones, try a conflicting edit and review pending changes. Verify physical cash before keeper handover. The first version replays whole trips and uses trip-level conflict checks. Pending edits require explicit review when another phone updates the trip. JSON restore, automatic background retries while closed and incremental history downloads remain future work.
