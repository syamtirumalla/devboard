# DevBoard Interview Design Notes

Plain-language explanations of the key engineering decisions made at each step.

---

## Step 0 — Baseline Checks & Secret Validation

1. **Rejecting weak or placeholder `SECRET_KEY` values at startup**
   - *Decision:* Validate `SECRET_KEY` inside Pydantic `Settings` on import so the app refuses to boot if it is missing, blank, shorter than 32 characters, contains `change-me`, or matches `backend/.env.example`.
   - *Why:* Failing fast prevents accidentally deploying with a public default signing key, which would let anyone forge valid JWTs.
2. **Pinning API response shapes against frontend field usage**
   - *Decision:* Audited every property the React app reads and wrote automated tests asserting `ProjectOut`, `TaskOut`, `ActivityOut`, and `HeatmapOut` include those exact keys.
   - *Why:* Catching schema drift in CI avoids silent `undefined` UI bugs when backend models change.
3. **Adding ESLint flat config (`eslint.config.js`) early**
   - *Decision:* Configured ESLint 10 with React Hooks rules from Step 0 instead of deferring lint until the TypeScript rewrite.
   - *Why:* It immediately caught unsafe `setState`-in-effect patterns and kept every subsequent commit lint-clean.

---

## Step 1 — Security (Rate Limiting & Refresh Token Rotation)

1. **SHA-256 hashed refresh tokens with rotation & reuse detection**
   - *Decision:* Store only a SHA-256 hash of each high-entropy `secrets.token_urlsafe` refresh token in `refresh_tokens`, rotate on every `/auth/refresh` call (`replaced_by_id` + `revoked_at`), and revoke all active tokens for that user if a previously rotated token is replayed.
   - *Why:* If the database leaks, raw refresh tokens cannot be recovered; if a stolen token is replayed after the legitimate user already rotated it, the entire session family is invalidated immediately.
2. **Extracting client IP from the leftmost `X-Forwarded-For` entry**
   - *Decision:* Parse `X-Forwarded-For.split(",")[0].strip()` in `limiter.py` before falling back to `request.client.host`.
   - *Why:* Behind Render/Nginx reverse proxies, `request.client.host` is the proxy's internal IP—without reading `X-Forwarded-For`, one user hitting `/auth/login` too fast would rate-limit every user behind the same proxy.
3. **Single-flight 401 refresh queue in Axios**
   - *Decision:* Track `isRefreshing` and queue concurrent 401-failed requests in `failedQueue` so only one `/auth/refresh` request fires while parallel API calls wait for the new token.
   - *Why:* Without queueing, a page loading projects + activity in parallel with an expired access token would fire two simultaneous `/auth/refresh` calls—the second call would look like token reuse and forcibly log the user out.

---

## Step 2 — PostgreSQL, Alembic & Seed Data

1. **Removing `Base.metadata.create_all()` from app startup**
   - *Decision:* Manage schema exclusively with versioned Alembic migrations (`0001_initial_schema`, `0002_project_members`) and remove `create_all()` from `main.py`.
   - *Why:* `create_all()` cannot alter existing columns or add constraints in production and masks migration drift; running `alembic upgrade head` ensures every environment follows the exact same schema history.
2. **Normalizing `postgres://` / `postgresql://` to `postgresql+psycopg://` & indexing FKs**
   - *Decision:* Rewrite connection schemes in `database.py` for `psycopg` v3 and index every foreign key plus composite `(project_id, created_at)` on `activities`.
   - *Why:* Managed hosts like Render often hand out `postgresql://` URLs; normalizing prevents SQLAlchemy from looking for legacy `psycopg2`, while the composite index keeps the 365-day heatmap query fast as activity rows grow.
3. **Dual test runs (fast SQLite `:memory:` + real PostgreSQL 16)**
   - *Decision:* Keep unit tests fast on in-memory SQLite with `StaticPool`, and wire `TEST_DATABASE_URL` to test the exact same suite against real PostgreSQL.
   - *Why:* SQLite does not enforce `VARCHAR` lengths or strict FK cascades the way Postgres does—testing on real Postgres actually caught our 38-character Alembic revision ID exceeding `alembic_version.version_num`'s `VARCHAR(32)` limit.

---

## Step 3 — RBAC, Pagination, Logging & DB Health Check

1. **Returning `404` to non-members and `403` to low-privilege members**
   - *Decision:* In `get_project_membership()`, users without a `project_members` row get `404 Not Found`, while `viewer` members attempting writes (or `member` users attempting role changes) get `403 Forbidden`.
   - *Why:* Returning `404` to outsiders prevents project ID enumeration, while `403` tells legitimate read-only members why an action was blocked.
2. **Single-transaction task + activity commits & `X-Total-Count` pagination**
   - *Decision:* Add task mutations and their `Activity` row in one `db.commit()`, and add Pydantic-validated `limit`/`offset`/filters returning `X-Total-Count` headers.
   - *Why:* One commit guarantees tasks and audit logs never get out of sync (and avoids SQLAlchemy expiring the task before FastAPI serializes it), while header-based totals added pagination without breaking existing array consumers.
3. **Structured request ID middleware + DB-backed `/health`**
   - *Decision:* Attach `X-Request-ID` to every log line, response header, and standardized error payload (`detail`, `code`, `request_id`), and run `SELECT 1` in `/health` (returning `503` if DB fails).
   - *Why:* Every bug report or failed request can be traced end-to-end in logs, and load balancers/Docker healthchecks won't route traffic to an API whose database connection is broken.

---

## Step 4 — Real-Time WebSockets

1. **Authenticating on WebSocket handshake via query token + membership check**
   - *Decision:* Validate the JWT access token and `project_members` membership before calling `websocket.accept()`, closing with `1008` (`Policy Violation`) if invalid.
   - *Why:* Browsers cannot attach custom `Authorization` headers to `new WebSocket()`, so validating before `accept()` ensures unauthenticated callers or non-members never join a room.
2. **Bridging sync SQLAlchemy routes to async WebSocket rooms via AnyIO**
   - *Decision:* Keep FastAPI's sync DB routes on the worker pool and call `anyio.from_thread.run(manager.broadcast, ...)` after `db.commit()` (short-circuiting if no sockets are connected).
   - *Why:* Blocking the asyncio event loop with sync DB calls hurts concurrency, while `anyio.from_thread.run` safely schedules broadcasts back onto the event loop only after data is durably committed.
3. **Exponential backoff + full query refetch on reconnect**
   - *Decision:* Reconnect with capped exponential backoff (`1s` to `30s`) and trigger a React Query refetch whenever the socket recovers from a drop.
   - *Why:* WebSockets do not replay missed messages after a network blip or server sleep; refetching on reconnect reconciles any events missed while offline.

---

## Step 5 — TypeScript, TanStack Query & Vitest

1. **Strict TypeScript + domain-split API modules**
   - *Decision:* Enabled `strict`, `noUnusedLocals`, and `noUnusedParameters` in `tsconfig.json` with shared response interfaces in `src/types/api.ts` and separate modules for auth, projects, tasks, and activity.
   - *Why:* Type errors catch backend/frontend contract mismatches at build time instead of runtime.
2. **Optimistic task moves with rollback + WebSocket cache patching**
   - *Decision:* Update the TanStack Query cache immediately in `onMutate` (rolling back on error) and patch `['tasks', projectId]` directly on incoming WebSocket events.
   - *Why:* Dragging or moving a card feels instant, and remote teammate updates appear without triggering full-board loading spinners.
3. **Failing loudly if `VITE_API_URL` is missing in production**
   - *Decision:* Throw an explicit error in `resolveApiBaseUrl()` when `import.meta.env.PROD` is true and `VITE_API_URL` is unset, instead of falling back to `127.0.0.1`.
   - *Why:* Silent `localhost` fallbacks are one of the most common deployment bugs; failing loudly makes misconfigured builds obvious immediately.

---

## Step 6 — Visual Redesign & Accessibility

1. **CSS custom properties (`light-dark` / `<meta name="color-scheme">`) + pre-paint script**
   - *Decision:* Define semantic tokens (`--bg-canvas`, `--bg-surface`, `--accent`, etc.) synced with `<meta name="color-scheme">` and an inline `<head>` script reading `localStorage`.
   - *Why:* Native scrollbars, date pickers, and custom components match the user's OS or saved theme on the very first frame with zero flash of light/dark mismatch.
2. **Headless Radix UI primitives + `@dnd-kit` keyboard drag-and-drop**
   - *Decision:* Build dialogs, drawers, dropdowns, tooltips, and filter tabs with Radix UI and board dragging with `@dnd-kit` (`PointerSensor` + `KeyboardSensor`) alongside quick-move buttons.
   - *Why:* Radix gives built-in focus trapping, Escape handling, and ARIA roles out of the box, and `@dnd-kit` ensures Kanban reordering works with both mouse and keyboard.
3. **Server-computed project stats & `/auth/demo` endpoint**
   - *Decision:* Aggregate `task_count`, `done_task_count`, `in_progress_task_count`, `overdue_task_count`, and member summaries in `GET /projects/`, and add a rate-limited `POST /auth/demo` route.
   - *Why:* Dashboard progress bars and stat cards stay accurate without N+1 frontend fetches, and `"Try the demo"` works without baking demo passwords into the frontend bundle.

---

## Step 7 — Docker & GitHub Actions CI

1. **Multi-stage Nginx frontend build + `alembic upgrade head` in API entrypoint**
   - *Decision:* Build the React bundle in `node:22-alpine` and serve static assets with `nginx:1.27-alpine` (`try_files ... /index.html`), while the backend container runs `alembic upgrade head` before starting `uvicorn`.
   - *Why:* Shipping only compiled static files in Nginx keeps the frontend image tiny and fast, and running migrations on container boot ensures schema updates apply before serving requests.
2. **One-shot `seed` service gated on `api` health**
   - *Decision:* Add a separate `seed` service in `docker-compose.yml` with `depends_on: api: condition: service_healthy` and `restart: "no"`.
   - *Why:* Seeding runs only after migrations and `/health` succeed, and exits cleanly without coupling demo data to application code startup.
3. **Whole-backend coverage without `omit` or `pragma: no cover`**
   - *Decision:* Run `pytest` in CI against both SQLite (reporting coverage across `config`, `database`, `deps`, `limiter`, `main`, `models`, `schemas`, `routers`, `scripts`, `ws_manager`) and a real Postgres 16 service container, alongside `ruff`, `eslint`, `tsc`, `vitest`, and `vite build`.
   - *Why:* Measuring the whole backend prevents hiding untested startup/config/seed code behind router-only coverage numbers.

---

## Step 8 — Deployment Prep (Render + Vercel)

1. **Keeping backend on Render (`render.yaml`) and frontend on Vercel (`vercel.json`)**
   - *Decision:* Deploy the static SPA to Vercel's CDN and the stateful FastAPI + WebSocket + Postgres backend to Render.
   - *Why:* Vercel excels at static SPAs, while Render supports persistent Python processes and long-lived WebSocket connections that serverless functions cannot hold open.
2. **Cold-start awareness (`WakingServerBanner` + `DEPLOY.md`)**
   - *Decision:* Surface a client banner whenever any request stays pending past 2.5 seconds and document Render's 15-minute idle spin-down and 30-day free Postgres expiration in `DEPLOY.md`.
   - *Why:* Evaluators clicking the live demo after idle periods understand why the first request takes ~30–60s instead of assuming the app is broken.
3. **Idempotent demo reset via `python scripts/seed.py`**
   - *Decision:* Design `seed.py` to wipe and recreate only `demo@devboard.app`'s projects/tasks/activities on each run.
   - *Why:* If public visitors mess up or delete the seeded demo boards, re-running one command in Render Shell cleanly restores the workspace without touching other users' accounts.

---

## Security Hardening — Demo Mode & WebSocket Token Handling

1. **Default-off `DEMO_MODE` flag plus server-side demo permission caps**
   - *Decision:* Keep `DEMO_MODE=false` by default in configuration so `POST /auth/demo` returns `403` in production unless explicitly enabled (for example in local Docker Compose), bind `/auth/demo` strictly to `demo@devboard.app`, rate-limit it separately via `RATE_LIMIT_DEMO`, and block `demo@devboard.app` on the server from changing roles, removing members, or deleting other users' projects and tasks (as well as disabling those controls in `MembersDialog`).
   - *Why:* One-click demo logins are convenient for reviewers, but anyone clicking the button shares a public account. Gating it behind an off-by-default env flag prevents unintended public access, and enforcing restrictions in the backend routers ensures someone using `curl` or modifying frontend state cannot abuse role/member management or delete another user's shared data.

2. **First-message WebSocket authentication instead of `?token=` URL parameters**
   - *Decision:* Remove `?token=<jwt>` from the WebSocket URL in the React client, accept the WebSocket handshake on the backend, and require the client to send `{"type": "auth", "token": "<jwt>"}` (or an `Authorization: Bearer` header) within 5 seconds before registering the socket and sending `auth_ok`.
   - *Why:* Browser `new WebSocket(url)` cannot set custom headers cleanly across browsers, so putting tokens in query strings used to be common — but URLs end up in Uvicorn access logs, reverse proxy logs, and browser history. Moving the token into the first encrypted TLS frame keeps credentials out of URLs; accepting and immediately closing with code `1008` preserves clean auth rejection within the browser WebSocket API's constraints.

3. **Logging redaction filter (`TokenMaskingFilter`) as defense in depth**
   - *Decision:* Attach a `logging.Filter` across `devboard.api`, `uvicorn.access`, `uvicorn.error`, and `httpx` that masks `token=`, `access_token=`, `refresh_token=`, and `Bearer <token>` values to `[REDACTED]` in each string arg while preserving `record.args` tuple/dict structure (and never calling `record.getMessage()`).
   - *Why:* Even after moving the frontend to first-message WebSocket auth, old clients, bots, or manual tests might still hit `?token=...`, and `uvicorn.access` relies on `AccessFormatter` unpacking 5 positional elements from `record.args`. The earlier version collapsed `record.args = ()`, which passed pytest because `caplog` formats records directly via `%` instead of running Uvicorn's `AccessFormatter`, whereas every real Uvicorn access log in production failed to unpack 5 arguments until tuple/dict `record.args` preservation and an `AccessFormatter` regression test were added.

---

## Render Deployment Fixes (`fix/render-deploy`)

1. **Startup seeding behind `SEED_ON_START` instead of a manual Render Shell step**
   - *Decision:* Add `SEED_ON_START: bool = False` in `backend/config.py`, add `--on-start` mode to `backend/scripts/seed.py`, and wire `backend/Dockerfile` to execute `alembic upgrade head && python scripts/seed.py --on-start && uvicorn ...`.
   - *Why:* Render's free web tier has no interactive shell or one-off job runner, so relying on manual post-deploy seeding leaves the deployed demo broken. Gating seeding behind `SEED_ON_START` keeps local/custom environments clean while making Render Blueprint deploys self-bootstrapping, with the deliberate tradeoff that `demo@devboard.app`'s workspace resets to its clean state whenever a spun-down container cold-starts or redeploys.
2. **Failing fast if `RENDER` is set with a SQLite `DATABASE_URL`**
   - *Decision:* Add a Pydantic `model_validator` in `backend/config.py` that raises a `ValueError` when the `RENDER` environment variable is active and `DATABASE_URL` starts with `sqlite`.
   - *Why:* Render containers run on ephemeral filesystems; accidentally booting with `sqlite:///./devboard.db` would appear to work at deploy time and silently wipe all user data on every restart. Rejecting SQLite at startup turns a silent data-loss bug into an immediate, diagnosable deploy error.
3. **Auto-generated `DEMO_USER_PASSWORD` and explicit blueprint flags in `render.yaml`**
   - *Decision:* Set `DEMO_MODE: "true"`, `SEED_ON_START: "true"`, `DEMO_USER_PASSWORD` with `generateValue: true`, and keep `CORS_ORIGINS` as `sync: false` inside `render.yaml`.
   - *Why:* Even though public visitors log in through `POST /auth/demo`, having `generateValue: true` avoids deploying a predictable default password onto a public `POST /auth/login` endpoint while letting Render inject a unique per-deploy password, and `sync: false` forces setting the actual Vercel frontend origin on blueprint setup instead of leaving localhost defaults.
