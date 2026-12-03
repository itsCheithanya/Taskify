# Orbit - mobile UI/UX approval package

**Design only. No application code or backend has been created.**

Orbit and Northstar are working names. All names, projects, dates and counts are fictional examples. These are editable vector design boards, not a native Figma file or a functional prototype.

## Review the screens

1. [CEO overview and project portfolio](01-ceo-overview.svg)
2. [Reporting hierarchy and manager access](02-hierarchy-and-access.svg)
3. [Employee task and CEO notifications](03-tasks-and-notifications.svg)

Open an SVG in a browser and zoom in, or drag it into Figma. Each board contains two 390 x 844 logical-pixel mobile screens. Imported vectors are editable, but do not include Figma Auto Layout, native components, or prototype connections.

## Design direction

A quiet, light interface with dark teal for primary actions. One summary, one exception list, then drill-down. No dense spreadsheet or full-company tree on the home screen.

- **CEO:** Overview, Projects, Teams, Inbox. See all company data.
- **Manager:** Team overview, Projects, Teams, Inbox. Same structure, filtered to their branch.
- **Employee:** My work, Projects, Inbox. Start with assigned tasks, grouped by overdue / today / upcoming. Project pages contain only their own tasks.
- Default filters persist per user. Scope is always visible. Counts are tappable filters, not decorative statistics.
- Project cards expose name, owner, status, done/total and deadline risk. Tasks and assignees appear only after opening a project.
- Tree nodes expose name, role, scoped task count and expansion. Expand one path at a time. At deeper levels, drill into a branch with a breadcrumb rather than squeezing more indentation into the screen.

## Visibility rule: a subtree, not an entire shared project

**A user can see their own tasks and tasks belonging to descendants in their reporting tree. No sibling branch access.**

Example:

```text
CEO
  Maya / Product director / owns Orion launch
    Alex / Engineering lead
      Leo / Backend engineer / API contract review
      Nina / Frontend engineer / Checkout UI
    Priya / Design lead
      Design contributors
  Jordan / Platform director
  Operations director
```

| Signed in as | Can see | Cannot see |
| --- | --- | --- |
| CEO | All branches, projects, tasks, owners and totals | Nothing excluded by reporting scope |
| Maya | Her own work, Alex's branch and Priya's branch | Platform and Operations work |
| Alex | His own work and Engineering descendants | Priya's Design work, Maya's own work or other directors' work |
| Leo | Tasks assigned to Leo and necessary context | Nina's tasks, managers' own tasks, sibling teams or organization totals |

For the MVP, assume one reporting parent per person and one owning branch per task. Assignments stay inside that branch. Cross-branch collaborators, delegated access and matrix reporting require a later explicit access policy; sharing a project must never grant access automatically.

Shared project names and a designated reporting manager can provide necessary context. Task descriptions, comments, files, activity and progress are scoped. Do not show hidden-work counts or labels such as "16 other tasks": those leak sibling information. A child sees branch progress, not company-wide project progress or status derived from hidden tasks.

This applies equally to search suggestions, dashboards, exports, assignee pickers, notifications, deep links and attachments. Enforce access on the server for every request. An unauthorized link shows "This item is unavailable" without revealing its title. Reassignment or reporting changes remove old access, invalidate cached scope and pending notifications, and retain an audit record.

## Status and deadline language

| Meaning | Treatment |
| --- | --- |
| Done / Completed | Green `#12634C`, check icon, "Done" |
| In progress | Blue `#2455AB`, progress icon, text |
| Not started | Slate `#536671`, hollow circle, text |
| Blocked | Amber `#865019`, blocker icon, text |
| Overdue | Red `#AB303C`, warning icon, explicit late label |

Done and Completed mean the same thing. Each task has exactly one phase. Overdue is a separate flag on unfinished work whose due date has passed; it is not a fifth phase. Finished-late tasks remain Done and can retain a historical "Completed late" label.

Projects have Done, In progress or Not started states, plus deadline-risk flags. Project status is independent of individual task phases; show branch-specific progress to restricted users.

### Consistent sample snapshot: 30 November 2026, 09:00

- 12 projects: 4 Done + 7 In progress + 1 Not started.
- 128 tasks: 78 Done + 32 In progress + 12 Not started + 6 Blocked.
- 9 unfinished overdue tasks across 2 projects; both projects also have passed project deadlines.
- Orion: 40 tasks = 24 Done + 10 In progress + 4 Not started + 2 Blocked; 4 overdue.
- Customer portal: 28 = 16 + 8 + 2 + 2; 5 overdue.
- Data platform: 20 = 8 + 8 + 2 + 2; none overdue.
- Other projects combined: 40 = 30 + 6 + 4 + 0; none overdue.
- Orion Engineering: 24 = 15 + 6 + 2 + 1; 3 overdue.
- Orion Design: 16 = 9 + 4 + 2 + 1; 1 overdue.
- Leo's API review is one of Engineering's blocked and overdue tasks, due 28 November.

## Key interactions

1. **CEO overview -> overdue -> project -> task:** tap the overdue banner to filter projects, open Orion, then inspect the exact late tasks and owners.
2. **Teams -> project selector -> reporting tree:** select a project, expand director -> lead -> employee -> assigned tasks. The unfiltered tree includes all authorized teams; project filtering shows only involved branches.
3. **Manager -> project:** Alex sees Engineering's 24 tasks, not Orion's 40. Tabs reveal scoped tasks, people and activity.
4. **Employee -> task -> Update status:** opens a bottom sheet with the four phases. Blocked requires a short reason. Save shows confirmation only after persistence; failure preserves edits and offers retry. Completion records actor and timestamp.
5. **Create and assign:** CEO/managers use the plus action. Sheet fields: title, project, owner from authorized descendants, due date; description optional. Advanced fields stay collapsed. No employee reassignment outside their scope.
6. **Inbox -> project brief:** grouped counts are a dated snapshot. Open the project for live totals; label changes since the digest clearly.

## Notifications without overload

Proposed MVP defaults, subject to approval:

- One daily brief at 09:00 in the organization's timezone, grouped by project with Done / In progress / Not started / Blocked counts.
- Immediate alerts for newly overdue work and newly blocked tasks, grouped and deduplicated per project. Do not push every routine task transition.
- Each brief shows snapshot time. CEO briefs use all teams; manager briefs use descendants; employee alerts concern their own assignments.
- Preferences: daily brief time, push on/off, urgent alerts, quiet hours and per-project mute. Muting push does not erase inbox history.
- Ask for device notification permission when the user enables alerts, not at first launch. Declining still leaves the in-app inbox usable.
- Default lock-screen preview is generic: "Your project brief is ready." Opening requires authentication and a fresh access check.
- An unread marker is separate from task status. Opening an alert marks it read; unread badges count notification groups, not tasks.

## Cross-platform and accessibility specification

- Shared information architecture and visual language on iOS and Android. Native back behavior, safe areas, keyboard handling, date pickers and notification permission flows.
- The boards illustrate one compact phone size, not final responsive implementation. Larger phones retain readable gutters; tablets can show list and detail side by side.
- 48 x 48 logical-pixel interactive targets; a small drawn icon has a larger invisible hit area. Primary body text 14-16, screen titles 23-28; secondary 12-13 only. Support system font scaling and layout reflow.
- Status always includes text or shape, not color alone. Screen readers announce scope, tree level, expanded state, assignee, phase and due date. Charts have equivalent text totals.
- Visible focus, reduced-motion support and no swipe-only actions. Overdue and Blocked remain distinguishable without color.
- Confirm accessible text contrast during implementation and test VoiceOver/TalkBack. Do not treat a static design as proof of mobile accessibility compliance.

## Required non-happy-path states

| State | UI behavior |
| --- | --- |
| No tasks in scope | "No tasks assigned yet"; managers get an authorized assign action |
| No search results | Keep search/filter visible; offer Clear filters |
| Loading | Stable skeletons; never display fake zero counts |
| Fetch failed | Explicit error and Retry; retain previous data labeled with last updated time |
| Offline | Persistent offline banner; cached authorized content only; updates disabled for MVP |
| Save failed | Preserve draft, explain failure and Retry; never claim saved |
| Access removed | Clear restricted cached content; return to scoped home with neutral notice |
| Deep tree | Branch drill-in with breadcrumb and Back; no horizontal organization-chart panning |
| Notifications denied | Inbox remains available; link to system settings only on user request |

## Scope for approval

**MVP:** authentication and roles; teams/reporting hierarchy; projects; tasks/assignees/due dates; strict branch access; CEO/team summaries; search and filters; task updates; scoped activity; grouped inbox and push preferences.

**Later, not assumed:** dependencies, attachments, recurring tasks, calendar view, time tracking, reports/export, SSO, delegated access and integrations. Avoid adding these to the first release merely because other tools have them.

**Approval choices:** visual direction; summary density; hierarchy interaction; strict branch-only access; notification defaults; working name. Application implementation starts only after design approval. A shared React Native/Expo implementation is a possible next step, not a commitment made by these designs.

## Open-source references

These original layouts use general workflow ideas, not copied interface assets or source code:

- [Plane](https://github.com/makeplane/plane): reference for organizing project work, tasks and scoped views. Its public repository describes task, sprint, document and triage workflows; the MVP here deliberately stays smaller.
- [OpenProject - relations and hierarchies](https://www.openproject.org/docs/user-guide/work-packages/work-package-relations-hierarchies/): reference for parent-child work organization and explicit relationships. Its task hierarchy is not a substitute for our reporting-tree permission model.

References reviewed for this proposal. No third-party code, fonts or image assets are bundled.
