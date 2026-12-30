# Webflow architecture and consumers

This map records the primary public component and router boundaries used by the running application. Leaf controls are kept in the feature folders beside the workflow that owns them.

## Frontend entry points

| Export or boundary | Direct consumer | Responsibility |
| --- | --- | --- |
| `App` in `src/App.tsx` | `src/main.tsx` | Compose routes, account state, feature screens, and shared actions. |
| `WorkspaceOverview` in `src/dashboard/WorkspaceOverview.tsx` | `App` | Compose the welcome message and role-specific dashboard. |
| `useAuthentication` and `useWorkspaceSync` | `App` | Own session transitions and load/refresh server-backed workspace state. |
| `projectActions`, `requestActions`, `profileActions`, `teamActions`, `contractActions`, `taskActions` | `App` through `useApprovalActions` or direct hook calls | Keep network mutations outside screens and mirror successful API responses into state. |
| `ClientOverview`, `EmployeeOverview`, `AdminOverview` | `App` | Role-specific dashboard summaries and entry points. |
| `ProjectsPage`, `ProjectWorkspace` | `App` and `ClientOverview` | Project list and participant workspace composition. |
| `TaskQueue`, `TaskDetail`, `Board` | `App`, `ProjectWorkspace`, and `EmployeeOverview` | Task creation, details, board actions, and employee work lists. |
| `RoadmapControls`, `SprintLifecyclePanel`, `ProjectCompletionControls` | `ProjectWorkspace` | Project-scoped roadmap, sprint, and completion workflows. |
| `TeamReview`, `ScrumTeams`, `RosterInvitations`, `ProjectTeamProposal` | `App` or `Modal` | Team setup, review, roster, and invitation workflows. |
| `Contracts`, `Messages`, `NotificationCenter` | `App`, `Topbar`, or `Sidebar` | Contract decisions, conversation state, and notification navigation. |
| `UserSearchPicker`, `EmptyState`, `Avatar`, `Stat`, `Progress` | Feature screens and shared dialogs | Reusable controls used by feature-owned views. |

## Backend router consumers

`backend/app/main.py` validates deployment settings, registers each router, applies Alembic revisions, provisions configured accounts/tags, and runs the overdue-project completion worker. It no longer owns domain API handlers.

| Router or shared module | Direct consumer | Responsibility |
| --- | --- | --- |
| `routers/auth.py` | `main.py` registration | Registration, login, and account-session endpoints. |
| `routers/project_requests.py` | `main.py`, `routers/projects.py`, `routers/teams.py` | Client request lifecycle; exports request-status synchronization and admin-recipient lookup. |
| `routers/projects.py` | `main.py`, completion worker | Project CRUD, delivery steps, and completion; exports project finalization/notification helpers. |
| `routers/teams.py` | `main.py` registration | Rosters, project teams, invitations, Scrum-master/owner review, and final admin setup approval. |
| `routers/tasks.py`, `routers/sprints.py` | `main.py` registration | Task lifecycle, task discussions, and sprint planning/review. |
| `routers/contracts.py`, `routers/reviews.py` | `main.py` registration | Contract files/signatures and employee/project reviews. |
| `routers/messaging.py`, `routers/notifications.py` | `main.py` registration | Conversations, delivery/read state, notifications, and read acknowledgements. |
| `routers/users.py`, `routers/cancellations.py` | `main.py` registration | Employee/admin account management, reports, profile photos, and cancellation requests. |
| `permissions.py` | Project, team, task, sprint, review, and user routers | Shared project membership, tag, role, and employee validation. |
| `task_utils.py` | `routers/tasks.py` | Task ordering, assignment candidates, and project progress. |
| `notifications.py` | Domain routers | Add notifications in the caller's current database transaction. |
| `serializers.py`, `schemas.py`, `models.py` | Routers and shared helpers | Shared response, request, and database contracts. |

## Verification ownership

- `tests/apiResponse.test.ts` protects safe frontend response parsing; `tests/workspace.test.ts` covers dependency, roadmap, and status helpers.
- `backend/tests/test_migrations.py` covers fresh and legacy schemas; the other Python tests exercise project lifecycle, task operations, provider fallback, and message delivery/read behavior.
- `README.md` documents the local stack, optional task-drafting provider, and backup/restore steps.