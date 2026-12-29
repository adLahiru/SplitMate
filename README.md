# SplitMate

Mobile-first LKR expense sharing for small trips. Every verified Google account can create a private trip. Invites grant access to one trip. Guest claims require an owner-issued link bound to a specific Google email.

## Install on a phone

[Open SplitMate](https://splitra-nine.vercel.app) on your phone while connected to the internet. SplitMate is a web app. You can install it from your browser without an app store or developer account.

### iPhone (iOS) · Safari

1. Open [splitra-nine.vercel.app](https://splitra-nine.vercel.app) in **Safari**.
2. Tap **Share** (the square with an upward arrow). In the compact layout, tap **More (…)** first.
3. Scroll down and tap **Add to Home Screen**. If it is missing, scroll to **Edit Actions** and add it.
4. Keep the name **SplitMate**, turn on **Open as Web App** if shown, then tap **Add**.
5. Return to the Home Screen and tap **SplitMate**.

See [Apple’s Safari instructions](https://support.apple.com/guide/iphone/iphea86e5236/ios).

### Android · Chrome

1. Open [splitra-nine.vercel.app](https://splitra-nine.vercel.app) in **Chrome**.
2. Tap **More (⋮)** next to the address bar.
3. Choose **Install and create shortcut → Install**. Depending on your Chrome version, you may see **Add to Home screen → Install** or **Install app**.
4. Confirm the installation and open **SplitMate** from your Home screen or app drawer.

If you opened a link inside a messaging app, open it in Chrome first. You can also use SplitMate directly in Chrome. See [Google’s Android instructions](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=en).

### Set up your first trip

- **Create a shared trip.** Sign in with Google in the installed app. Tap **New trip**, enter a name and travel date, then tap **Create trip**. Open **People** to invite friends or add guests.
- **Join a friend’s trip.** Open the invitation link while online, sign in with Google and tap **Accept invitation**. If the link opened in a browser, open the installed app, sign in with the same account and tap **Sync** (the circular arrows).
- **Move older device-only trips.** Sign in with Google on the same device and in the same app or browser that holds the trips. Choose **Import my trips** only if they belong to you. Confirm the account before uploading.

### Before going offline

The first Google sign-in downloads all trips you can access. Once signed in, SplitMate opens the saved copy and checks the server in the background. Changes are saved on this device first. A pending edit still needs to reach the server before other members can see it.

Tap **Sync** on the trips screen and check **Last sync** before leaving coverage. Try reopening the app in airplane mode before you travel. When you reconnect or return to the app, SplitMate retries pending changes and checks for updates. If sync pauses, tap **Retry sync** or sign in again if prompted. If edits are still pending, open **Review pending edits**.

**Keep your data safe.** Clearing site data can erase device-only trips and unsynced changes. Use **Export JSON** to save a private copy before clearing storage. SplitMate cannot import that file yet.

### Getting updates

Launch SplitMate online. It checks for updates on launch, when you return to it, when connectivity resumes and every 15 minutes while visible. When a complete new version is cached, the app reloads automatically on screens without input fields. If a form is open, save it before tapping **Update now**. If you installed an older release, close every SplitMate window and reopen it online to pick up this updater. Keep site storage intact.

## Run locally

Use Node 22, npm and Chrome. Install dependencies with `npm ci`. Set these values in the ignored `.env` for shared trips.

| Key                | Used for                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`     | Server-only PostgreSQL 15+ connection URL with TLS                                                                             |
| `GOOGLE_CLIENT_ID` | Google web application client ID. Register `http://localhost:5173` and the production origin as authorized JavaScript origins. |

Run `npm run migrate` once per database, then `npm run dev`. Open [SplitMate locally](http://localhost:5173). The Google button requests an ID token. The server verifies its audience, signature and verified email. The app does not read `GOOGLE_CLIENT_SECRET`. Keep deployment tokens in GitHub Actions secrets only. Google sign-in starts a 30-day session. The server stores a digest and checks the HTTP-only session cookie together with a browser-specific key. Sign in again when the session expires.

The first sign-in needs a connection. Trips and pending edits are saved by Google account in IndexedDB. Sign out on shared devices. Offline sign-out removes the local key immediately. Cached data stays on disk for the next sign-in to that account.

## Database

Apply immutable SQL files in [migrations](migrations) in filename order with `npm run migrate`. A transaction-scoped advisory lock serializes runs. The runner checks recorded checksums before applying new files. Back up before upgrading a populated project. Use a new forward migration to correct an applied migration.

The event log is authoritative. The API serializes writes per trip and updates relational tables in the same transaction. The server derives the member from the verified subject. Never give browsers database credentials. See [implementation decisions](SplitMate-Plan.md#11-implementation-decisions-supersede-earlier-proposals).

## Checks and deployment

Run `npm run check` for formatting, Biome, strict TypeScript, calculation and embedded PostgreSQL tests, production build and the Chrome offline test. CI verifies commits in each push and pull request, audits runtime dependencies and uploads the built client. The server API also needs deployment.

For production, use a Vercel project with the Vite preset, `npm run build` and output directory `dist`. Set `DATABASE_URL` and `GOOGLE_CLIENT_ID` in Vercel production. Configure GitHub Actions secrets `DATABASE_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`. Enable the repository variable `DEPLOY_ENABLED=true` after confirming free hosting eligibility. Use the workflow as the sole production deployment path. It applies migrations and deploys after successful checks on main.

## Pilot checklist

Test Google login and the installed PWA on the group’s actual iPhones. Load the app online before testing a cold launch offline. Sync two phones, try a conflicting edit and review pending changes. Verify physical cash before keeper handover. The first version replays whole trips and uses trip-level conflict checks. Pending edits require explicit review when another phone updates the trip. JSON restore, automatic background retries while closed and incremental history downloads remain future work.
