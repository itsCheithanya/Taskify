# Orbit

A standalone React Native / Expo app for **iOS and Android**, based on the supplied Orbit designs. **NestJS backend**, **one SQLite database**, TypeScript throughout. The adjacent Plane repository is not used or modified. A responsive web target makes the shared UI easy to preview.

For the implemented features, workflows, authorization and database schema, see the [application design and data model](./DESIGN.md).

## Run locally

Requires Node.js 22.18+ and npm. On macOS or Linux, `make setup` installs the locked dependencies and creates missing environment files without overwriting existing ones. Configure `apps/api/.env` and `apps/mobile/.env` before starting; in particular, demo seeding requires a `DEMO_PASSWORD` of at least 12 characters. `make help` lists the available commands.

Alternatively, from this folder in PowerShell:

```powershell
npm install
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\mobile\.env.example apps\mobile\.env
```

Create the three local test personas before starting the API:

```powershell
npm run demo:setup
```

This prints a **different randomly generated password for each persona** and persists their hashed credentials in the configured SQLite database. Save the terminal output locally. Running it again rotates those three passwords and revokes their sessions/devices, **without resetting tasks or projects**. It refuses databases with non-demo accounts or `SEED_DEMO=false`. Stop the API before rotating credentials.

`SEED_DEMO=true` creates the fictional organization **only if the database is empty**. Alternatively, without `demo:setup`, configure a `DEMO_PASSWORD` of at least 12 characters for initial seeding; those initially seeded accounts share that operator-supplied password until rotated. Never enable demo seeding for a real deployment.

Existing local environment and database files may be preserved from a previous setup. Check their configuration before starting the API; if no demo credentials are available, run `npm run demo:setup` and save its output locally. The `apps\api\test-data.json` file describes exported demo data, not login credentials.

Start the API and app in **separate terminals**, both from this folder:

```powershell
npm run dev:api
```

```powershell
npm run dev:mobile
```

Use the Expo QR code on a compatible Expo Go client, or press `a` for a configured Android emulator. For a browser preview instead:

```powershell
npm run dev:web
```

On macOS or Linux, the equivalent commands are `make api` and `make mobile` in separate terminals, or `make web` for the browser. `make demo-setup` runs the credential rotation described above; it is deliberately not part of `make setup`.

The API defaults to port **4000** and Expo to **8081**. API readiness: `http://localhost:4000/health`. The example configuration allows browser previews on localhost ports 8081, 8082 and 8083. If Expo chooses another port, add its exact origin to `WEB_ORIGINS` in the API environment and restart the API.

### Connect a phone

Set `EXPO_PUBLIC_API_URL` in `apps\mobile\.env` before starting Expo:

| Target                              | API URL                                   |
| ----------------------------------- | ----------------------------------------- |
| Web / iOS simulator on the API host | `http://localhost:4000`                   |
| Android Studio emulator             | `http://10.0.2.2:4000`                    |
| Physical phone with Expo Go         | `http://YOUR_COMPUTER_LAN_IP:4000`        |
| Distributed native build            | Your publicly reachable **HTTPS** API URL |

Phone and computer must share a network for LAN access. Allow the API port through your firewall only on a trusted network; the server binds to all interfaces for device testing. A Mac with Xcode is required for a local iOS simulator/build; Windows can use a physical iPhone or EAS cloud builds. Native distribution builds should not rely on cleartext HTTP exceptions.

### Test personas

Sign in using a username below (or its email) and the separate password printed by `npm run demo:setup`. There is no built-in public password. These legacy demo usernames are account identifiers, not roles.

| Persona     | Username      | Email             | Scenario                                                                      |
| ----------- | ------------- | ----------------- | ----------------------------------------------------------------------------- |
| Sam         | `folk.head`   | `ceo@orbit.demo`  | Root of the demo reporting tree |
| Alex        | `folk.guide`  | `alex@orbit.demo` | A demo reporting branch         |
| Leo         | `folk.member` | `leo@orbit.demo`  | A demo individual contributor   |

These names describe demo accounts. Legacy internal role values remain for compatibility and do not determine app access.

### Dummy test data

`apps\api\test-data.json` can document the demo organization for manual testing, including project ownership and task counts. It is generated from the local database, is ignored by Git because it can contain workspace data, and is not read by the app itself. Generate it only from a demo database with:

```powershell
npm run export:test-data
```

### Delegated access ("view on behalf of" / impersonation)

A person can invite any existing account to open their workspace. Under **Account > People who can view your workspace for you**, select **Add someone**, enter their exact username or email, and send the request. The recipient opens Account and accepts or declines. Until acceptance they cannot impersonate the sender. The sender can cancel pending requests or revoke accepted access; revocation immediately ends active delegated sessions. The account button shows incoming requests, and opening it refreshes the list. Requests are in-app only; no email is sent.

Alternatively, to choose whose tree you want to view, open **Account > View another user's tree**, enter that user's email or username, and select **Request access**. The requested user must accept in their Account. After approval, select **View** beside their name; Teams then shows their reporting tree. You can cancel an unanswered request, and the owner can revoke access at any time. The delegated session also permits acting on the user's behalf, not just reading the tree.

Existing grants from older database versions become pending requests on upgrade and their delegated sessions are ended, so recipients must accept before access is restored. Existing reporting relationships are not changed.

### Multiple reporting managers

Open **Account > Reports to**, enter an existing user's email and send an invitation. The invited user must accept in their Account before the reporting relationship takes effect. Invite as many managers as needed. An accepted manager can see and manage work in your reporting scope, including your current and future reporting descendants; this does not grant impersonation. Either person can remove a link, and the sender can cancel a pending invitation. Invitations are in-app only. Existing reporting links remain until explicitly removed.

Teams Graph shows each person once with all visible reporting connections; Tree may show the same person under multiple managers. Shared descendants and their tasks are counted once per scope. Cycles are rejected. Stop impersonating before managing reporting relationships.

For the demo, sign in as Sam and invite Alex by username or email, then sign in as Alex and accept in **Account**. Alex can then press **View** under "View another user's tree". A purple banner names both people and offers **Stop** to instantly return to your own account — no re-login required. While viewing on someone's behalf:

- You see and can act on exactly what that person could see; access is never broader than theirs.
- Task activity is recorded under their name with a `(via delegate ...)` note identifying who actually made the change.
- You cannot chain into a third person's workspace, and you cannot manage your own delegate list until you stop.
- Ending the session (or signing out) only revokes that one delegated session token; it never signs the real account out of its other sessions or clears its registered push devices.

### Deadline escalation

When a task's deadline passes without it being marked Done, its assignee receives a **Your overdue tasks** reminder in Inbox, including the task and due date. Every person up the assignee's reporting chain receives a separate **Deadline escalation** group naming the task and assignee. Groups are per project and day; a new overdue task reopens the group, and today's reminder or escalation disappears when no tasks remain overdue. The app refreshes the inbox while active and on return to the foreground.

The Inbox works without mobile push. A phone notification outside the app requires the native push setup below, the user's OS permission, enabled push and urgent alerts, and a running API worker. Quiet hours and project mutes apply; messages are generic and delivery is best-effort.

The seed reproduces the design's **12 projects / 128 tasks** snapshot: 78 Done, 32 In progress, 12 Not started, 6 Blocked, 9 overdue tasks across 2 projects. Orion has 40 tasks; Alex sees only Engineering's 24; Leo sees only his 3 Orion assignments. Other fictional tasks have future dates, so overdue counts naturally change as calendar time advances. Completed work is never counted as overdue.

## Implemented

- Password authentication with scrypt hashes, hashed bearer sessions, expiry, logout and login throttling.
- Shared navigation for every account: Overview, My work, Projects, Teams and Inbox. Overview and Teams show the signed-in person's reporting tree, regardless of legacy role.
- Scoped project portfolio, searchable tasks/people, saved filters and interactive summary counts.
- **Color-coded Kanban** in My work, project Board and task drill-downs: neutral Not started, purple In progress, amber Blocked and green Done. Rounded cards show real task IDs, titles, owners, project and due/overdue state. No fabricated attachment/priority data.
- Accessible **Move** buttons save phase changes with optimistic concurrency; this is not desktop-only drag-and-drop. Phones have horizontal columns and explicit phase-jump chips; wide screens show four columns together. Project column Add actions preselect the new task's phase, including required Blocked reasons.
- **Teams > Reporting hierarchy > Graph / Tree**. Graph is the default, using [D3](https://d3js.org/) `d3-hierarchy` for tidy-tree layout and `d3-shape` for curved links, rendered with `react-native-svg` on iOS, Android and web. There are no browser DOM dependencies. Zoom/reset, project/search filters with connecting ancestors, branch completion bars and person-to-Kanban drill-down are included.
- Reporting Tree retains one expanded path, bounded indentation, breadcrumbs and branch focus. Graph lines represent **reporting relationships, not task dependencies**. Both views use the same authorized people and task totals.
- Project progress, Board, people and recent task changes. Project owners can set project status independently of task phases; other views derive status only from their visible tasks.
- Task details and editing: change title, project, assignee, due date, description, phase and blocker; comments and activity; completion actor/time and optimistic concurrency.
- Project creation and task assignment for every account with authorized owner selection; native date picker on iOS/Android.
- Grouped, dated daily briefs; deduplicated deadline/blocker groups; unread/read state and live-vs-snapshot labels.
- Persisted notification preferences, quiet hours and project mutes.
- **Deadline escalation**: overdue, not-Done work is automatically surfaced to every ancestor in the owner's reporting chain, not only their direct manager.
- **Delegated "view on behalf of" access**: invite any account by username or email; the recipient must accept before viewing the sender's workspace with identical, never-broader permissions.
- Explicit loading, empty, retry, unavailable-item and stale/offline states. In-memory authorized content is retained during connection failure; writes are disabled after disconnection is detected. No offline write queue or disk content cache.
- SecureStore for native tokens; browser sessionStorage for preview tokens. Sign-out clears local content.
- Native safe areas, Android back handling, keyboard avoidance, system text scaling, labelled controls and status text/icons. `orbit://task/OR-024` opens a task with a fresh server access check (scheme links require a native build).

### Access policy

Every API read and write recomputes the signed-in person's reporting subtree, regardless of legacy role. A person sees themselves and their reporting descendants, never siblings or their reporting parent's own tasks. Projects shared by different reporting branches do **not** broaden task access.

All project status/progress, search, assignee choices and notification counts derive from authorized tasks. Restricted views do not receive hidden-work counts. Owner names and a task owner's reporting-manager name provide only necessary project context. Unavailable links return a neutral 404. Scope changes invalidate old notification snapshots; reassignment removes stale task-owner snapshots. Successful updates retain an activity record.

This is a **single-organization MVP**. People may have multiple reporting parents; projects have one owning branch and all assignments must belong to it. Tasks can be moved to another visible project when their assignee belongs to its branch. Delegated "view on behalf of" access covers an entire workspace (not partial/per-project permissions); delegation requests use an existing account's exact email or username. There is no attachment storage, unrestricted cross-branch reassignment, SSO or export system.

### Create non-demo accounts

For an empty real workspace set `SEED_DEMO=false`. Every signup starts as an independent account without a reporting parent or privileged role. Existing reporting relationships are preserved; upgrading does not automatically remove relationships established by older versions. The legacy `SIGNUP_MANAGER_EMAIL` setting is ignored. The administrative `user:create` command can explicitly assign an existing account as a reporting parent.

**Signup is open:** anyone who can reach the API can create an independent account. Restrict network access before exposing the API. There is no email verification or password recovery. Use HTTPS outside trusted local development.

Alternatively, provision accounts using the server-side CLI. This is operator-only and does not require signup to be enabled.

From `apps\api`, set `ORBIT_NEW_USER_PASSWORD` to the new user's password in your local process environment, then:

```powershell
npm run user:create -- --name "Alex Example" --email "alex@example.com" --title "Engineer" --team "Engineering"
npm run user:create -- --name "Sam Example" --email "sam@example.com" --title "Designer" --team "Design" --manager "alex@example.com"
Remove-Item Env:\ORBIT_NEW_USER_PASSWORD
```

Use a different password for each real account. Provisioning is operator-only. Reporting-tree editing, password recovery, account deactivation and task reassignment UIs are not included. Do not edit the database while the server is accepting requests.

## Native builds and push

### Local Android development build

Install a JDK compatible with Expo SDK 54 / React Native 0.81 (JDK 17 is recommended), Android Studio, the Android SDK and an Android emulator or connect a device with USB debugging enabled. Configure `ANDROID_HOME` and add the SDK's `platform-tools` and `emulator` directories to `PATH`; accept the Android SDK licenses through Android Studio or `sdkmanager --licenses`. Create and boot an Android Virtual Device in Android Studio before running the emulator.

Start the API in a separate terminal with `make api`, then run `make android` to build, install and launch the development app. It defaults to `http://10.0.2.2:4000`, the Android emulator's address for the host API. For a physical device, use `make android ANDROID_API_URL=http://YOUR_COMPUTER_LAN_IP:4000` instead. The Expo server must remain running.

To build an installable **development** APK without an emulator, run `make android-apk`. The APK is written to `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk` and is debug-signed, not suitable for production distribution. It does not contain a standalone JavaScript bundle: start `make mobile` on the computer, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to the phone's reachable API address before starting Expo, and connect the installed app to that development server. The phone and computer need network access to both Expo and the API. HTTP LAN access is only for trusted local development.

### EAS builds

EAS profiles are included. From `apps\mobile`, use an EAS CLI installation/account:

```powershell
eas init
eas build --profile development --platform android
eas build --profile development --platform ios
# Signed store binaries:
eas build --profile production --platform all
```

Set an HTTPS `EXPO_PUBLIC_API_URL` in the EAS build environment. EAS initialization sets your own project ID; configure APNs/FCM credentials and platform signing under your accounts. Bundle/package IDs in `app.json` are placeholders to replace before distribution. The development client package is included.

**Push delivery is off by default.** Enable `PUSH_ENABLED=true` only after configuring a native EAS project and credentials. Enabling push in Preferences requests OS permission, registers an Expo token and saves consent. The minute-based API worker sends **generic** messages via Expo Push, respects quiet hours/mutes, and logs rejected tickets. It sends only today's unsent groups; old inbox history is never pushed on opt-in. The app always opens authenticated content and fetches current access. Remote push does not work in the browser or Android Expo Go. Inbox works without any push permission.

Delivery is best-effort: this MVP checks Expo ticket acceptance, not downstream APNs/FCM delivery receipts. Keep one API process running for scheduled briefs; no cron, Redis or second database is required. With push disabled the app does not contact the Expo Push service.

## Validation

From this folder:

```powershell
npm run typecheck
npm test
npm run build:api
npm run build:web
# Native JavaScript/Hermes bundle verification (not signed binaries):
npm exec --workspace=@orbit/mobile -- expo export --platform ios --platform android --output-dir dist-native
```

Integration tests use a separate temporary SQLite file, removed after testing. They cover exact design totals, persona username login/scopes, CEO/manager/employee boundaries, unauthorized deep links/writes, initial Kanban phases/blockers, deadline escalation to reporting ancestors (never the assignee), delegated "view on behalf of" access and its restrictions (no chaining, no self-management while impersonating, real-account sessions/devices untouched on stop), input validation, concurrent updates, completion/activity, persistence across connections, reporting/reassignment invalidation, alert deduplication, preferences and session revocation. Mobile model tests cover Kanban filtering/grouping and D3 graph scope, ancestor retention and non-overlapping layout.

The backend uses Nest modules, controllers, an injectable workspace service, a session guard, an exception filter preserving the `{error}` API contract, and a lifecycle-managed notification worker. `npm run dev:api` uses Nest watch mode; `npm run build:api` compiles the API. Existing SQLite databases are migrated in place (including optional unique usernames); no database replacement is required.

The UI has also been browser-tested at phone size. Signed native builds, APNs/FCM delivery and physical-device VoiceOver/TalkBack still require your platform accounts and devices; bundle generation is not a substitute for those checks. If Expo's dependency endpoint is unreachable, use `$env:EXPO_OFFLINE='1'` for local checks/exports with installed dependencies.

## Deployment

Run `npm run start --workspace=@orbit/api` with a persistent writable `DATABASE_PATH`, `SEED_DEMO=false`, exact trusted `WEB_ORIGINS`, `ORG_TIMEZONE` and an HTTPS reverse proxy. Back up the SQLite database using SQLite's backup facilities, including correct handling of WAL; do not copy only a live database file. Keep a single API worker and local persistent storage (not ephemeral serverless storage). Node 22's built-in SQLite currently prints an experimental warning.

This is a working MVP, not a fully operated production service. Before real rollout add a reviewed provisioning/recovery process, TLS hosting, operational backups/monitoring, data-retention policy and platform-specific accessibility/device testing. No user passwords, signing credentials or environment files belong in source control.

### PostgreSQL migration staging

The API **still uses SQLite**; PostgreSQL is not yet a supported runtime backend. For migration testing only, `npm run migrate:postgres --workspace=@orbit/api` copies a consistent snapshot of a version-6 SQLite database into an empty PostgreSQL schema. Stop the API and back up the SQLite database before running it. Set `DATABASE_PATH` to the existing SQLite file and `POSTGRES_MIGRATION_URL` to a dedicated empty PostgreSQL database using your shell or a local, untracked environment file. Do not put database credentials in source control.

The importer refuses nonempty target schemas and SQLite foreign-key violations, copies all eleven tables in a transaction, and verifies row counts. It does not update the API configuration or synchronize later writes; do not switch production traffic to the copied data until a PostgreSQL-backed API and full migration verification are implemented.

To run the importer integration test, set `POSTGRES_TEST_URL` to a disposable PostgreSQL database whose user can create and drop schemas, then run `npm run test:migrate:postgres --workspace=@orbit/api`. The test creates temporary schemas and removes them afterward.
