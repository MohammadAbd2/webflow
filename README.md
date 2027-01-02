# Webflow Project Hub

A client-facing project delivery workspace for a software studio. The React app has Admin, Employee, and Client dashboards. The Python API uses JWT access tokens and MySQL.

## Run the frontend

```sh
npm install
npm run dev
```

Sign-in, registration, notifications, direct/support messaging, authenticated PDF uploads, and shared account profile photos connect to the API. Client project requests and replies, accepted projects, team proposals and reviews, employee profile details, role-based completed-project reviews, dated sprints, and approved-project tasks connect to MySQL. Administrators can manage project completion/cancellation, approve contract changes, record party signatures, and delete contracts. Clients review product owners, product owners review project scrum masters, and scrum masters review accepted members of teams they lead. Persisted task creation uses API assignment rules, enforces one active task per teammate, and routes complex work toward the highest-level available member. Task comments, duplication, deletion, and task progress are persisted. Browser-only preview/sample dashboards and unsaved presentation preferences remain local. Scope drafting uses a configured OpenAI-compatible provider when all provider settings are present; otherwise it creates clearly labeled local suggestions.

## Run the full Docker stack

```sh
./scripts/docker-up.sh
```

The checked-in `.env.example` documents the available settings. No separate `.env` is required for local development; Compose uses local-only defaults unless you export overrides before starting the stack. Open `http://localhost:8080`. The API docs are available at `http://localhost:8000/docs`. The initial admin is created from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` when the API first starts. Set strong values before starting a shared environment.

Docker uses the named volumes `webflow_mysql_data` and `webflow_contracts_data`, preserving data across rebuilds. `./scripts/docker-up.sh` also creates these volumes for a fresh setup.

MySQL applies `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_ROOT_PASSWORD` only when `webflow_mysql_data` is first initialized. If you change these settings while reusing an existing volume, update the users inside that database with its current root credentials before restarting the API; the database health check verifies the app user's login so credential mismatches are reported as unhealthy rather than appearing ready.

## Back up and restore local Docker data

Create a private local folder for backups and keep it outside source control:

```sh
mkdir -p local-backups
docker compose exec -T db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --single-transaction "$MYSQL_DATABASE"' > local-backups/mysql.sql
docker compose exec -T api tar -czf - -C /data/contracts . > local-backups/contracts.tar.gz
```

To restore, start the database, import the SQL dump, start the API, and restore uploaded files:

```sh
docker compose up -d db
docker compose exec -T db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"' < local-backups/mysql.sql
docker compose up -d api
docker compose exec -T api tar -xzf - -C /data/contracts < local-backups/contracts.tar.gz
```

Never use `docker compose down -v` to restart or upgrade the stack; that removes persisted volumes. Verify the app and uploaded files after a restore.

## Seed local demo data

To populate a local development database with searchable demo clients, product owners, scrum masters, employees, projects, teams, invitations, tasks, sprints, a conversation, notifications, and a sample contract, run:

```sh
docker compose exec api python -m app.seed_demo
```

The seed is idempotent and is never run automatically. Demo accounts use `WebflowDemo123!` by default; override `WEBFLOW_DEMO_PASSWORD` in the environment before starting the API and seeding. Example accounts include `demo.admin@example.com`, `demo.owner@example.com`, `demo.scrum@example.com`, `demo.frontend@example.com`, and `demo.client@example.com`. This shared password is for local testing only.

## Test dashboards and project workflows with mock accounts

Seed the local Docker database with demo accounts and mock projects:

```sh
docker compose exec api python -m app.seed_demo
```

Every seeded account uses the value of `WEBFLOW_DEMO_PASSWORD`. In the default local stack, this is `WebflowDemo123!`. You can change it by exporting `WEBFLOW_DEMO_PASSWORD` before starting or recreating the API, then running the seeder again; rerunning the seeder updates the password for the demo accounts and keeps the seed data idempotent. Do not use the shared demo password outside local testing.

| Email | Role to test | Useful areas |
| --- | --- | --- |
| `demo.admin@example.com` | Administrator | Review & approvals, People & access, reports, project status, contract review |
| `demo.owner@example.com` | Employee with product-owner tag | Client requests, project setup, project steps, team proposals, employee directory |
| `demo.scrum@example.com` | Employee with scrum-master tag | Teams, invitations, project teams, task board, roadmap, sprint workflow |
| `demo.frontend@example.com` | Employee / team member | Employee dashboard, invitations, assigned tasks, task status, messages |
| `demo.backend@example.com` | Employee / team member | Employee dashboard, project work, task details, profile and growth |
| `demo.design@example.com` | Employee with scrum-master tag | Team workflows, design tasks, project membership, profile and review views |
| `demo.client@example.com` | Client | Client dashboard, project requests, project progress, messages and reviews |
| `demo.client2@example.com` | Client | A second client account and a separate project workspace |

The mock data includes two approved projects and one project waiting for administrator setup review. Northstar has a downloadable local-only sample owner agreement, recorded client and owner signatures, and final admin approval; its sprint is planned and its tasks are waiting so the Scrum master can start the sprint and an assigned team member can begin work. Lumen has no owner agreement and remains locked, while Harbor demonstrates pending setup review. Tasks use different priorities and assignments, and the seed also creates accepted and pending team memberships, a project request, a conversation, and a notification.

To test the main flows, sign in as the client and open the request and project views. Then sign in as the product owner to review the request and inspect setup. Use the scrum-master account for team and task views, and use team-member accounts to check invitations and assigned work. Finally, sign in as the administrator to review the pending project setup and account controls. Each user can only be signed in at a time in a browser profile, so use a separate private window or sign out between roles.

The seeder adds or updates its named mock records; it repairs only the known legacy Northstar demo agreement and does not replace other owner agreements or delete database content. For a clean demo environment, use a separate local database or Docker volume rather than running destructive database commands against a database containing real data. The optional `--local-admin` mode creates a separate local-only `admin` / `admin` account and should only be used on an isolated development machine.

Create the optional local administrator with `docker compose exec api python -m app.seed_demo --local-admin`. Sign in with username `admin` and password `admin`. The web container binds to localhost by default. Use these credentials only on a local development stack, and change the password in Settings before exposing it over the network.

## Production configuration

Set `APP_ENV=production` in the deployment environment. The API then refuses to start without an explicit remote `DATABASE_URL` with a strong password, an explicit `CORS_ORIGINS` allowlist, a `JWT_SECRET` that is at least 32 characters and is not a development placeholder, and a strong `MYSQL_ROOT_PASSWORD`. Use unique, generated database and bootstrap administrator credentials; do not use the example values from `.env.example` in a deployed environment. Keep MySQL and uploaded files on persistent storage, terminate TLS at the public ingress, and back up both named volumes before upgrades. The API applies versioned Alembic migrations during startup; review migration behavior and take a backup before deploying schema changes.

## Code layout

Start with `src/main.tsx`, which mounts React. In `src/App.tsx`, follow the selected view to see which screen receives the current user, project and actions.

| Folder | Responsibility |
| --- | --- |
| `src/layout/` and `src/dashboard/` | Sidebar, top bar, notifications and role-specific overviews |
| `src/components/` | Shared controls such as avatars, progress bars, empty states and the form dialog |
| `src/projects/`, `src/tasks/` and `src/sprints/` | Project workspace, roadmap, task board and sprint planning |
| `src/teams/`, `src/requests/` and `src/contracts/` | Team proposals, invitations, client requests and contract review |
| `src/account/`, `src/people/`, `src/admin/` and `src/messages/` | Account settings, profiles, administration and conversations |
| `src/hooks/`, `src/actions/` and `src/api/` | Loading, browser storage, updates and shared API requests |
| `src/data/` and `src/utils/` | Preview data, default project steps and formatting helpers |

`App.tsx` owns workspace state and navigation, while `src/dashboard/WorkspaceOverview.tsx` composes the welcome panel with the dashboard for the active role. `useAuthentication` owns the saved account session, `useWorkspaceSync` loads persisted workspace data, `useTaskActions` coordinates task mutations, and `useApprovalActions` groups contract and team decisions. The action implementations remain under `src/actions/` so screens and state orchestration do not own API mutation details.

For a walkthrough, follow a task from `src/tasks/Board.tsx` to `saveTaskPosition` in `src/actions/taskActions.ts`. The action updates the column positions and calls `applyTaskTriggers` to mark linked tasks. The workspace also calls this helper when it first loads tasks. Both the single-task and bulk planning forms use `src/sprints/SprintSelect.tsx`.

Run `npm test` (Vitest) to check task dependencies, roadmap progress, project status and API response handling. Run `npm run typecheck` to check TypeScript and `npm run build` to compile the frontend.

Authentication, project requests, project lifecycle/delivery steps, teams/invitations, tasks, sprints, contracts, reviews, messaging, notifications, user administration, and cancellations are organized in focused routers under `backend/app/routers/` and registered in `backend/app/main.py`. Shared project/employee/tag authorization checks live in `backend/app/permissions.py`, task assignment/progress helpers in `backend/app/task_utils.py`, and notification creation in `backend/app/notifications.py`; shared models, schemas, configuration, storage, and response serialization remain under `backend/app/`.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the primary component and API boundaries, their direct consumers, and the owners of shared logic.

## Run the verification suites

```sh
npm test
npm run typecheck
npm run lint
npm run lint:python
npm run build
API_IMAGE="$(docker compose images -q api)"
docker run --rm --network none \
  -v "$PWD:/workspace:ro" -w /workspace \
  -e PYTHONPATH=/workspace/backend:/app -e DATABASE_URL=sqlite:// \
  "$API_IMAGE" python -m unittest discover -s backend/tests -v
```

The Python suite uses isolated SQLite databases for migration compatibility, project lifecycle, task operations, messaging, and task-drafting provider behavior.
Install the backend development/lint dependencies with `python -m pip install -r backend/requirements-dev.txt` before running `npm run lint:python` locally.

## Workflow represented by the API

- A client or employee creates a project and selects a project owner.
- The client posts a project request to product owners or selects a specific owner. The owner accepts and proposes steps and teams.
- Each team has one tagged scrum master. Scrum masters confirm or suggest member edits; the owner accepts edits before admin review.
- An admin approves project setup. Admins and tagged project owners may create planning tasks while the team proposal is still in review.
- Employees accept or decline invitations. A member can only work on one active task; task assignment can choose the highest level available for complex work.
- The latest project contract must be approved for signatures, signed by the client and owner, and finally approved by an administrator before a sprint or task can enter active delivery.
- Clients and project teams can see project contracts. PDF uploads and amendments are tracked, and admin review is required before an amendment is active.
- A client submits a cancellation request; the project remains active until an admin approves it.

## API areas

`/auth` login, registration, current user · `/users` employee directory and tags · `/projects` project and roadmap data · `/projects/{id}/teams` team proposals · `/teams/{id}/review` Scrum-master review and `/teams/{id}/review/owner` owner approval · `/invitations` employee decisions · `/projects/{id}/tasks` task queue and `/tasks/{id}` task updates, comments, duplication and deletion · `/projects/{id}/sprints` sprint planning and reviews · `/projects/{id}/contracts` contract uploads and signatures · `/employees/{id}/reviews` employee reviews · `/messages/*` conversation delivery · `/notifications` notifications · `/admin/*` user, project, contract, cancellation, and review controls. Routers are organized in `backend/app/routers/` for auth, cancellations, contracts, messaging, notifications, project requests, projects, reviews, sprints, tasks, teams, and user administration.

Passwords are hashed and JWTs expire after 12 hours. Admin accounts are provisioned from environment settings; public registration cannot create an admin. Contract and profile-photo files are stored in the Docker `contracts_data` volume. The API applies Alembic migrations before provisioning accounts and serving requests; `cd backend && alembic upgrade head` can also be used to apply them manually.

## Deploy on Fly.io

The Fly setup uses three apps in one Fly organization: a public Nginx app, a private FastAPI app, and a private MySQL 8.4 app. The API and database have persistent Fly Volumes for uploaded files and database files. Fly Volumes attach to one Machine and are not replicated, so this is a single-instance deployment. Use a managed database or add a tested replication and recovery plan before relying on it for high availability. Keep off-platform database backups; daily volume snapshots are not a complete backup plan.

### 1. Create the Fly apps and volumes

Install `flyctl`, sign in with `fly auth login`, and choose three unique app names. Replace the `change-me` names in `fly.web.toml`, `fly.api.toml`, and `fly.mysql.toml`. In `fly.web.toml`, set `API_UPSTREAM` to `<your-api-app>.internal:8000`. Set the production site origin in `fly.api.toml` `CORS_ORIGINS` to the final public URL. The examples use region `ams`; use the same region for all three apps.

Create the apps using the exact names in the config files:

```sh
fly apps create <your-web-app>
fly apps create <your-api-app>
fly apps create <your-mysql-app>
```

Create the volumes before deploying:

```sh
fly volumes create contracts_data --app <your-api-app> --region ams --size 1
fly volumes create mysql_data --app <your-mysql-app> --region ams --size 10
```

### 2. Set secrets and deploy

Generate fresh secret values in a local terminal. Keep them out of source control and do not paste them into chat. These shell variables remain available for the commands in the same terminal session:

```sh
export MYSQL_PASSWORD="$(openssl rand -hex 24)"
export MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)"
export JWT_SECRET="$(openssl rand -hex 48)"
export ADMIN_PASSWORD="$(openssl rand -hex 24)"
export MYSQL_APP="<your-mysql-app>"
export API_APP="<your-api-app>"
export ADMIN_EMAIL="<an-email-you-control>"
```

Store the database credentials on the MySQL app, then give the API its connection URL and application secrets:

```sh
fly secrets set --app "$MYSQL_APP" \
  MYSQL_DATABASE=stride MYSQL_USER=stride \
  MYSQL_PASSWORD="$MYSQL_PASSWORD" MYSQL_ROOT_PASSWORD="$MYSQL_ROOT_PASSWORD"

fly secrets set --app "$API_APP" \
  DATABASE_URL="mysql+pymysql://stride:${MYSQL_PASSWORD}@${MYSQL_APP}.internal:3306/stride" \
  MYSQL_ROOT_PASSWORD="$MYSQL_ROOT_PASSWORD" JWT_SECRET="$JWT_SECRET" \
  BOOTSTRAP_ADMIN_EMAIL="$ADMIN_EMAIL" BOOTSTRAP_ADMIN_PASSWORD="$ADMIN_PASSWORD"
```

Deploy in this order so the private MySQL host is available before the API starts:

```sh
fly deploy --config fly.mysql.toml
fly logs --app "$MYSQL_APP"
fly deploy --config fly.api.toml
fly logs --app "$API_APP"
fly deploy --config fly.web.toml
fly status --app <your-web-app>
```

The first API startup applies the schema migrations and creates the administrator account from the bootstrap secrets. Save the admin email and password in your password manager. The bootstrap password is only used when that email does not already exist.

Optional task drafting can use an OpenAI-compatible chat-completions endpoint. Set `AI_TASKS_API_URL`, `AI_TASKS_API_KEY`, and `AI_TASKS_MODEL` together in the API environment; when all three are absent, scope is split into local suggestions and saved as non-AI drafts. Partial configuration or provider failures return an error rather than silently presenting local output as generated AI.

### 3. Attach the custom domain

After the web app responds at its `.fly.dev` URL, register the domain and follow the DNS instructions Fly prints:

```sh
fly certs add webflow.hostyw.com --app <your-web-app>
fly certs setup webflow.hostyw.com --app <your-web-app>
```

For a subdomain, Fly normally offers a CNAME to the web app's `.fly.dev` hostname. Add the record at the authoritative DNS provider for `hostyw.com`, remove conflicting records for `webflow`, and check certificate issuance with `fly certs check webflow.hostyw.com --app <your-web-app>`. The API remains private; browser requests go through Nginx at the same origin under `/api/`.

### 4. Check the deployment

Open the custom domain and confirm the landing page loads, sign in with the bootstrap administrator, and check People & access, project approvals, and the API-backed dashboard. Create a test account and verify profile photo or contract upload survives an API Machine restart. Inspect app logs with `fly logs --app <app-name>` if a service fails to start. Do not run `app.seed_demo` against production; it is for isolated local test databases.
