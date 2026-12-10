# Orbit application design and data model

This document describes the **current implementation**, not a proposed production architecture. For setup commands and environment configuration, see [README.md](./README.md). Code references are relative to the project root.

## 1. Purpose and scope

Orbit is a project and task management app with a reporting-tree view. People can manage work within their authorized reporting subtree and, with consent, temporarily work from another person's perspective. The same application supports web, Android and iOS through a shared React Native / Expo client.

The backend is a NestJS API backed exclusively by **PostgreSQL**, for both local development and Vercel serverless hosting. This is an MVP rather than a complete multi-tenant production system.

## 2. System architecture

```mermaid
flowchart LR
    U[User] --> C[Expo client: web, Android, iOS]
    C -->|HTTPS or local development HTTP / JSON| A[NestJS API]
    A --> S[Async runtime store]
    S --> P[(Persistent PostgreSQL: local Podman or managed Neon)]
    A --> W[Local worker or protected scheduled job]
    G[Optional external scheduler] -->|Authenticated production request| A
    W --> S
    W -. optional push .-> E[Expo Push Service]
```

| Component | Responsibility | Main implementation |
|---|---|---|
| Client views | Screen and sheet rendering, reusable controls and boards | [pages/](./apps/mobile/src/pages), [components/](./apps/mobile/src/components) |
| Client controllers | Hooks coordinate user events, loading and error states, navigation and requests | [hooks/](./apps/mobile/src/hooks) |
| Client models and data access | Domain types and view calculations, shared HTTP client and session storage | [models/](./apps/mobile/src/models), [api/](./apps/mobile/src/api) |
| API routing and controllers | NestJS route decorators map HTTP methods to thin controllers; route composition registers controllers and providers | [controllers/](./apps/api/src/controllers), [routes/app.ts](./apps/api/src/routes/app.ts) |
| API middleware | Session and identity guards run before body validation; a global filter formats errors | [middlewares/](./apps/api/src/middlewares), [request-schemas.ts](./apps/api/src/models/request-schemas.ts) |
| API business rules | Services by feature enforce permissions, coordinate transactions and produce JSON results | [services/](./apps/api/src/services) |
| Models and persistence | Domain entities, scoped queries, PostgreSQL schema and connection-scoped transactions | [models/](./apps/api/src/models) |
| Serverless hosting | Cached API initialization, production-only authenticated notification jobs, no interval worker | [vercel.ts](./apps/api/src/vercel.ts), [vercel-handler.ts](./apps/api/src/routes/vercel-handler.ts), [vercel.json](./vercel.json) |

API request flow: route → guards → body validation → controller → service → PostgreSQL. Successful routes keep their existing JSON shapes; errors use the shared `{ "error": "…" }` envelope. The client follows the reverse boundary: views call hook actions, and hooks use the shared API client. The Expo and NestJS entry points and local startup commands are unchanged.

## 3. Accounts, identity and access

- Signup requires name, valid email, password (12–256 characters), title and team. Email is normalized to lowercase. There is no registration code, email verification or password recovery. A newly signed-up account has no reporting parent and does not become an administrator based on signup order.
- Login accepts email or an existing username and password. Signup does not currently collect a username. Passwords are stored as salted scrypt hashes. Login creates a seven-day bearer session; the database stores its SHA-256 token hash, not the bearer token.
- The legacy `users.role` values remain in the database for compatibility; they do not choose navigation or determine whether a user can create work. `title` and `team` are profile text, not authorization roles.
- On the web the client stores tokens in `sessionStorage`; native clients use Expo SecureStore. Requests are authenticated on the API. Signup is open to anyone who can reach the API, so restrict network access appropriately.
- Reporting relationships combine the legacy `users.parent_id` and accepted `reporting_links`, not signup order or a role. A person may report to multiple managers. A person sees themselves and their descendants, not unrelated people or their managers' own tasks. Each request recomputes scope; sharing a project does not expand task visibility. Existing relationships are preserved when upgrading.
- The operator-only `user:create` CLI can specify an existing parent when creating a user; its `--manager` option names the relationship and is not a role requirement.

### Visibility rules

| Item | How the API determines access |
|---|---|
| People and tasks | The effective user's recursive subtree; tasks must belong to someone in that subtree. |
| Projects | A project is visible if its owner is in scope or it contains at least one scoped task. Its displayed totals use only scoped tasks. |
| Project phase | The project owner sees and can update the stored project phase. Other viewers see a phase derived from their visible project tasks. |
| Creating projects | Any signed-in user may choose an owner in their visible subtree. The new project's `branch_id` is set to that owner. |
| Creating tasks | The project must be visible, and the task owner must be both in the caller's subtree and in the project's owning branch. |
| Task details and updates | The task must be in the effective user's current scope; otherwise the API returns a neutral unavailable response. |

These are **subtree permissions**, not unrestricted visibility to every user in the database. A new independent account normally sees only itself until a reporting relationship is established or it views another account with delegated permission.

## 4. User-facing features and workflows

### Authentication and account

1. Create an account and then sign in using email and password. Existing provisioned/demo usernames also work at sign-in.
2. The Account panel shows profile information (including an editable phone number), whether deadline reminders are allowed on the device, notification preferences, delegation requests and granted access. Sign-up accepts an optional phone number.
3. Signing out removes the current session and that account's registered devices; an impersonation stop is different and only ends the delegated session.

### Navigation and dashboard

All accounts have **Overview**, **My work**, **Projects**, **Teams** and **Inbox**. Overview summarizes visible projects and tasks and provides shortcuts into filtered views and teams. Data is scoped to the effective user. My work shows tasks assigned to that user, with phase/overdue filtering, search and a Kanban board. Task snapshots and project metrics are derived from currently visible data.

### Projects and tasks

1. Select **Create work** or the add action in Projects/My work. Choose **Project** first if there is no visible project.
2. Enter a project name, an authorized owner and a valid due date. A new project begins in `Not started`.
3. Choose **Task**, select the project and an authorized owner, and enter a title, due date and phase. A blocked task requires a reason of at least three characters. Optional description is available.
4. Open a task and choose **Edit task** to change its title, project, assignee, due date, description, phase or blocker. The destination project must be visible and the assignee must be both in the viewer's scope and in that project's reporting branch. Open a project to see its Board, People and Activity views; the explicit move controls also change phase.
5. Open a project and choose the edit button to rename it, change its due date or delete it. Anyone whose scope includes the project owner can edit and delete it; deleting requires every task in the project to be in the caller's scope and removes its tasks, their activity and the project's notifications. Changing project status remains owner-only.
6. Open a task and choose **Delete task** to remove it and its activity. Deletes use an inline two-step confirmation.
7. Descriptions (up to 5000 characters) may contain `https://`, `http://` or `www.` links; they render as tappable links in task details, comments and blockers. **Add a link** validates a URL and appends it.
8. Project, team and snapshot boards have a people filter: an avatar row toggles assignees and **People** opens a searchable checklist (with whole-team selection).
9. Task updates supply the current `version`. The API returns a conflict if it is stale; close and reopen the task before retrying. Completion records time and effective actor, and moving away from Done clears completion fields. Task creation, edits and comments are recorded in activity.

Phases are `Not started`, `In progress`, `Blocked`, and `Done`. Stored project phases exclude `Blocked`. A task is overdue when its due date is before the current date in `ORG_TIMEZONE` and it is not Done.

### Teams and reporting hierarchy

Teams displays the effective user's subtree as **Graph** or **Tree**. The D3 graph uses SVG, supports zoom/reset and scrolling; graph and tree support search/project filters and opening a person's scoped task board. The tree supports expansion and branch focus. Edges mean *reports to*, not task dependencies.

To report to someone, open Account → **Reports to**, enter an existing account's email and invite them. The recipient accepts or declines in Account. Multiple invitations can be pending or accepted. Only acceptance adds a link; it gives the manager access to the person's reporting scope, including current and future descendants and their scoped work. This does not grant impersonation. Either party may remove an accepted link; the sender can cancel a pending invitation. Requests are in-app only. Management is disabled during impersonation. Cycles are rejected on acceptance, including cycles formed by invitations that were pending concurrently. Existing legacy links remain until explicitly removed.

The third mode, **Teams**, manages named groups of people. A team is visible to its members and to anyone whose scope includes its creator; it is editable by the latter. Members can be anyone in the editor's scope; members outside the editor's scope are kept when the team is saved and are hidden from viewers who cannot see them. Opening a team shows a combined board of members' visible tasks with the people filter. Teams never grant access: they only group people who are already visible.

Reporting is a directed acyclic graph. The graph displays each person once and all visible reporting links. The tree can show a person under multiple managers; totals deduplicate shared descendants and tasks. A focused branch shows only people reachable from that focus.

### Impersonation / viewing another person's workspace

The system has two consent-based directions; neither creates a reporting relationship.

**Viewer requests access**

1. Viewer opens Account → **View another user's tree**, enters the owner's exact email or username, and requests access.
2. Owner sees the incoming request in Account and accepts or declines. The viewer can cancel while pending.
3. On acceptance a `delegates` grant is created. Viewer chooses **View** beside the owner. Teams and other workspace data are now computed from the owner's tree.

**Owner invites a delegate**

1. Owner chooses Account → **People who can view your workspace for you** → **Add someone** and enters an email or username.
2. The invited person accepts or declines in Account; the owner may cancel a pending invitation.
3. Once accepted, the invited person can choose **View** as above.

The account button indicates pending incoming requests; opening the panel refreshes data. These are in-app requests, not email notifications. Decline/cancel deletes the pending row; there is no persistent request history. Existing permissions can be revoked by the owner, immediately invalidating delegated sessions.

An impersonation session lasts up to four hours, keeps both effective user and actual user, and cannot be chained. A banner offers **Stop**, restoring the original session. **This is not read-only**: a delegate can perform permitted actions as the effective user, including task/project changes and preferences. Task activity notes the actual delegate; not every operation has a separate audit record. Managing delegation is blocked during impersonation. Owner and delegate identities do not change, and the delegate does not become a reporting descendant.

### Inbox and notification preferences

- Inbox groups visible project updates as daily `brief`, urgent `attention` for blocked/overdue tasks, `reminder` for the user's own incomplete overdue tasks, `due_soon` for the user's own open tasks due today or tomorrow, and `escalation` for overdue tasks owned by reporting descendants. Reminder and escalation entries identify the task and due date. A person's own tasks are not escalated to themselves.
- Groups are per user, project, day and type. New overdue tasks reopen reminder or escalation groups; today's group is removed when no corresponding overdue tasks remain. Read/unread state belongs to the recipient. Scope or task-owner changes remove stale snapshots; API responses compare saved and current summaries.
- Preferences include daily brief time, push/urgent toggles, quiet hours, muted projects and saved task/project filters. Dates/times use `ORG_TIMEZONE` (default `Asia/Kolkata`).
- On first launch the native app asks for notification permission (Android 13+ `POST_NOTIFICATIONS`) and creates a high-importance "Task deadlines" channel. It then schedules **on-device** reminders for the signed-in user's open tasks — the day before, on the due day and the day after the deadline — at the user's daily brief time, plus one daily summary for tasks already overdue. They are rescheduled whenever the workspace refreshes, cleared on sign-out or while viewing on behalf of someone else, capped at 60, and open the task when tapped. They need no server push. The planner lives in [reminders.ts](./apps/mobile/src/models/reminders.ts), the native adapter in [deviceNotifications.ts](./apps/mobile/src/api/deviceNotifications.ts) and the controller in [useTaskReminders.ts](./apps/mobile/src/hooks/useTaskReminders.ts). When the server has push enabled and the build has an EAS project, the device's Expo token is also registered automatically.
- The local worker runs on API startup and every minute. Vercel exposes a production-only, bearer-authenticated scheduled endpoint; no cloud scheduler is configured by default. The requested GitHub notification workflow has been removed. Push is off unless `PUSH_ENABLED=true`, the user enables it and a device is registered. Reminders and escalations require urgent alerts enabled for push. Push uses Expo with generic notification content, respects quiet hours/mutes and checks Expo ticket acceptance, not downstream delivery receipts. Inbox works without push; the client refreshes while active and on foreground.

### Offline, accessibility and platform behavior

The client has loading, empty, retry and stale/offline states; it may retain already-loaded data in memory on connection failure. Writes are disabled once offline is detected; there is no offline write queue or durable content cache. API requests have a 15-second timeout.

The UI includes labelled controls, safe areas, system text scaling, Android back handling and keyboard avoidance. Kanban has explicit move controls and horizontal layouts on narrow screens. Deep links to tasks require a fresh authorization check. Native notification delivery, platform accessibility and device behavior need real-device testing.

## 5. Data model

The PostgreSQL application schema is version **9**: version 8 added `teams` and `team_members` to version 7, and version 9 adds the optional `users.phone` column. Existing version 7 and 8 databases are upgraded automatically on startup. Foreign keys enforce relationships; IDs, dates and timestamps are stored as text unless noted. PK = primary key; FK = foreign key; nullable columns are identified below. The diagram shows relationships; the tables following it are authoritative for columns.

```mermaid
erDiagram
    USERS ||--o{ USERS : reports_to
    USERS ||--o{ PROJECTS : owns
    USERS ||--o{ PROJECTS : branch_root
    USERS ||--o{ TASKS : owns
    PROJECTS ||--o{ TASKS : contains
    TASKS ||--o{ ACTIVITY : has
    USERS ||--o{ ACTIVITY : acts
    USERS ||--o| PREFERENCES : has
    USERS ||--o{ SESSIONS : effective_user
    USERS o|--o{ SESSIONS : impersonator
    USERS ||--o{ DELEGATES : grants
    USERS ||--o{ DELEGATES : receives
    USERS ||--o{ DELEGATE_REQUESTS : offers
    USERS ||--o{ DELEGATE_REQUESTS : invited
    USERS ||--o{ IMPERSONATION_REQUESTS : requested_owner
    USERS ||--o{ IMPERSONATION_REQUESTS : requester
    USERS ||--o{ REPORTING_LINKS : report
    USERS ||--o{ REPORTING_LINKS : manager
    USERS ||--o{ REPORTING_REQUESTS : requester
    USERS ||--o{ REPORTING_REQUESTS : invited_manager
    USERS ||--o{ NOTIFICATIONS : receives
    PROJECTS ||--o{ NOTIFICATIONS : concerns
    USERS ||--o{ DEVICES : registers
    USERS ||--o{ TEAMS : creates
    TEAMS ||--o{ TEAM_MEMBERS : has
    USERS ||--o{ TEAM_MEMBERS : belongs
```

| Table | Columns and constraints | Purpose |
|---|---|---|
| `users` | `id` PK; unique `email`; `name`, `password_hash`, `role`, `title`, `team`; nullable `parent_id` FK → users; nullable unique `username`; nullable `phone` (schema v9) | Account, profile and legacy reporting parent. `role` is a legacy compatibility field with `ceo`, `manager`, `employee` values. |
| `projects` | `id` PK; `name`; `owner_id`, `branch_id` FKs → users; `due_date`; `phase` (`Not started`, `In progress`, `Done`) | Project ownership and the root of its assignable branch. |
| `tasks` | `id` PK; `title`; `project_id` FK → projects; `owner_id` FK → users; `phase`, `due_date`, `description`, `blocker`, `updated_at`; nullable `completed_at`, `completed_by` FK → users; integer `version` | Assigned work, completion and optimistic concurrency. |
| `activity` | `id` PK; `task_id` FK → tasks; `actor_id` FK → users; `message`, `created_at` | Task creation/status/comment history; delegated task activity includes a textual delegate note. |
| `sessions` | `token_hash` PK; `user_id` FK → users; `expires_at`; nullable `impersonator_id` FK → users | Hashed login or delegated session. `user_id` is the effective user; `impersonator_id` is the real user during delegation. |
| `delegates` | Composite PK (`owner_id`, `delegate_id`), both FKs → users; `created_at` | Accepted permission for delegate to act from the owner's perspective. |
| `delegate_requests` | Composite PK (`owner_id`, `delegate_id`), both FKs → users; `created_at`; IDs must differ | Pending invitation initiated by the workspace owner. |
| `impersonation_requests` | Composite PK (`owner_id`, `delegate_id`), both FKs → users; `created_at`; IDs must differ | Pending request initiated by the prospective delegate. |
| `reporting_links` | Composite PK (`user_id`, `manager_id`), both FKs → users; `created_at`; IDs must differ | Accepted additional reporting relationship. Combined with legacy `users.parent_id` for scope. |
| `reporting_requests` | Composite PK (`user_id`, `manager_id`), both FKs → users; `created_at`; IDs must differ | Pending invitation by the prospective report, awaiting manager acceptance. |
| `preferences` | `user_id` PK/FK → users; `daily_time`, `push`, `urgent`, `quiet_start`, `quiet_end`, `muted_projects`, `project_filter`, `task_filter` | Per-user inbox/push settings; boolean flags are integers and `muted_projects` is JSON text. |
| `notifications` | `id` PK; `user_id` FK → users; `project_id` FK → projects; `kind`, `snapshot`, `scope_key`, `created_at`, nullable `read_at`, integer `push_sent`; unique (`user_id`, `project_id`, `kind`, `created_at`) | Per-recipient grouped inbox snapshots; `snapshot` contains JSON summary, task ownership, risks, reminders and escalation information. |
| `devices` | `token` PK; `user_id` FK → users | Expo push tokens registered to an account. |
| `teams` | `id` PK; `name`; `created_by` FK → users; `created_at` | Named group of people; manageable by anyone whose scope includes the creator. |
| `team_members` | Composite PK (`team_id`, `user_id`); `team_id` FK → teams (cascade delete); `user_id` FK → users | Team membership. |

Indexes cover task owner, task project, user parent, reporting manager, team member and username. PostgreSQL schema initialization is coordinated between instances; application transactions use dedicated connections. Accepted legacy parent links are represented in `users.parent_id` and remain distinct from additional consent-based reporting links.

## 6. API overview

All paths below are relative to the API host. Except health, signup and login, routes require `Authorization: Bearer <token>`. Errors use `{ \"error\": \"...\" }`; validation errors generally return 400, unauthenticated requests 401, forbidden delegation 403, unavailable scoped items 404 and conflicts 409. API request bodies are limited to 32 KB.

| Method and path | Behavior |
|---|---|
| `GET /health` | Health check. |
| `POST /api/signup` | Create independent account using `name`, `email`, `password`, `title`, `team`. |
| `POST /api/login` / `POST /api/logout` | Create a session using `email` (email or username) and `password`; end current session. |
| `GET /api/workspace` | Effective user, scoped people/tasks/projects, summaries, preferences, reporting and delegation lists. |
| `POST /api/projects` / `PATCH /api/projects/:id` | Create with `name`, `owner_id`, `due_date`; update `name` and/or `due_date`, and (owner only) `phase`. |
| `DELETE /api/projects/:id` / `DELETE /api/tasks/:id` | Delete a project with its tasks and activity / delete a task and its activity. |
| `POST /api/teams` / `PATCH /api/teams/:id` / `DELETE /api/teams/:id` | Create with `name` and `member_ids`; rename or replace visible members; delete. Teams are returned in `GET /api/workspace` as `teams`. |
| `POST /api/tasks` / `GET /api/tasks/:id` | Create task with `title`, `project_id`, `owner_id`, `due_date` and optional phase/description/blocker; fetch details/activity. |
| `PATCH /api/tasks/:id` / `POST /api/tasks/:id/comments` | Update any of `title`, `project_id`, `owner_id`, `due_date`, `description`, `phase` and `blocker` with required `version`; append a `message`. Project/assignee changes require a visible project and an authorized assignee within its branch. |
| `GET /api/inbox` / `PATCH /api/inbox/:id` | Get visible notification groups / mark one read. |
| `PUT /api/preferences` / `POST /api/devices` | Replace preference fields / register an Expo push token. |
| `PUT /api/profile` | Set or clear the caller's own phone number (`{ phone }`, 7–15 digits with optional `+`; separators are stripped). Rejected while viewing on behalf of someone else. |
| `POST /api/reporting/requests` | Invite a prospective manager with `{ "email": "existing-account-email" }`. |
| `POST /api/reporting/requests/:userId` / `DELETE /api/reporting/requests/:managerId` | Invited manager accepts/declines with `{ "accept": true/false }` / sender cancels. |
| `DELETE /api/reporting/links/:otherUserId` | Either party removes an accepted reporting relationship, including a legacy link. |
| `POST /api/delegates` | Owner invites a delegate with `{ \"identity\": \"email-or-username\" }`. |
| `POST /api/delegates/requests/:ownerId` / `DELETE /api/delegates/requests/:delegateId` | Recipient accepts/declines with `{ \"accept\": true/false }` / owner cancels invitation. |
| `POST /api/delegates/access-requests` | Viewer requests access with `{ \"identity\": \"email-or-username\" }`. |
| `POST /api/delegates/access-requests/:delegateId` / `DELETE /api/delegates/access-requests/:ownerId` | Owner accepts/declines / viewer cancels their pending request. |
| `DELETE /api/delegates/:delegateId` | Owner revokes an accepted grant. |
| `POST /api/impersonate` | Start an accepted delegated session with `{ \"personId\": \"owner-id\" }`. |

Server middleware uses Helmet, configured CORS origins, a 300-requests/minute API rate limit and separate login/signup limits of 25 requests per 15 minutes. No sensitive token or password examples are included here.

## 7. Deployment, storage and validation

- Local persistent-server hosting uses PostgreSQL, an HTTPS reverse proxy, trusted CORS origins and demo seeding disabled for real data. Local interval scheduling expects one API worker. `DATABASE_URL` is required for runtime and provisioning; tests require a separate `POSTGRES_TEST_URL`.
- Vercel hosting uses `DATABASE_URL`, never ephemeral SQLite. The serverless entry initializes NestJS once per instance with the interval worker disabled. PostgreSQL transactions hold a dedicated connection, and scheduled notification jobs use an advisory lock to avoid overlapping execution. The application data model and permission rules are unchanged.
- [Backend CI and deployment](./.github/workflows/backend.yml) validates changes. Vercel's Git integration automatically deploys `main`; optional CI-gated deployment requires `VERCEL_ACTIONS_DEPLOY=true` and production-environment secrets. An external scheduler may call `GET /api/cron/notifications` using `CRON_SECRET`; previews cannot run it. Neon PostgreSQL is recommended through Vercel Marketplace, with a direct TLS connection for session-level advisory locks and a five-connection pool per function instance. Provisioning and credentials remain operator prerequisites.
- `make setup`, `make api`, `make web`, `make android`, and `make android-apk` are local entry points. The debug APK is a development client requiring a running Expo server; it is not a standalone production release.
- `make postgres-up` starts persistent PostgreSQL on Podman's Docker-compatible socket. `API_URL` defaults to the production backend `https://taskify-1-dun.vercel.app`. `make mobile-api` verifies the backend before saving the mobile endpoint. `make android-apk-release` runs [build-release-apk.sh](./apps/mobile/scripts/build-release-apk.sh), which embeds `API_URL`, runs prebuild, trusts a Zscaler root CA for Gradle when present and bundles a standalone test APK with the generated test signing key. `make web-release` exports the web app for the same URL.
- `npm run typecheck`, `npm test` and `npm run build:web` validate types, PostgreSQL API/mobile/serverless tests and the web bundle. API tests use temporary schemas in a disposable PostgreSQL database as described in the README.
- Old local SQLite files are not read, deleted or uploaded. A fresh PostgreSQL database does not contain the old accounts or work; any data transfer requires a separate verified cutover.

## 8. Current gaps and operational considerations

- No multi-tenant isolation, self-service password recovery, email verification, account deactivation, attachments or SSO.
- Signup is open, and user lookup for delegation uses exact account identifiers. The app is not a substitute for reviewed production identity/access policies.
- Delegation is full-perspective access, not tree-only or per-project access. An operator must decide whether this permission model is appropriate before deploying with real user data.
- In-app request alerts have no email delivery or request history. Native push needs platform configuration and delivery is best-effort.
- Production hosting, monitoring, retention, recovery, backups, native distribution and physical-device accessibility checks remain operational responsibilities.
- API rate limits are in-memory per instance, not distributed across serverless replicas. Native minute-based Vercel cron requires Pro/Enterprise; without a scheduler there is no cloud background push delivery. Function time limits, database connection budgets and push receipt monitoring require operational review before scaling.
