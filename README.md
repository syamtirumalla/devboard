# DevBoard

[![CI](https://github.com/syamtirumalla/devboard/actions/workflows/ci.yml/badge.svg)](https://github.com/syamtirumalla/devboard/actions/workflows/ci.yml)

DevBoard is a full-stack project and task management web application with role-based project membership, real-time Kanban board updates over WebSockets, and a 365-day activity heatmap.

---

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript SPA (Vite / TanStack Query)"]
    API["FastAPI API + WebSocket Rooms (Uvicorn)"]
    DB["PostgreSQL (SQLAlchemy 2.0 + Alembic)"]

    Browser -->|"REST JSON + Bearer JWT + /auth/refresh"| API
    Browser <-->|"WebSocket /ws/projects/:id"| API
    API -->|"SQL queries & single-tx mutations"| DB
```

---

## Screenshots

| Sign In | Dashboard |
|---|---|
| ![Login screen](docs/screenshots/login.png) | ![Dashboard overview](docs/screenshots/dashboard.png) |

| Kanban Board (Light) | Kanban Board (Dark) |
|---|---|
| ![Kanban light theme](docs/screenshots/kanban-light.png) | ![Kanban dark theme](docs/screenshots/kanban-dark.png) |

| Activity & 365-Day Heatmap |
|---|
| ![Activity heatmap and feed](docs/screenshots/activity.png) |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript (strict), Vite, Tailwind CSS, TanStack Query, Radix UI, `@dnd-kit`, `sonner`, `@fontsource/inter` |
| Backend | FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2 (`pydantic-settings`), `slowapi`, `python-jose`, `passlib` + `bcrypt==4.0.1` |
| Database | PostgreSQL 16 (`psycopg` v3) in Docker/production; SQLite `:memory:` with `StaticPool` for unit tests |
| Tooling & CI | `pytest`, `pytest-cov`, `ruff`, `vitest`, React Testing Library, `eslint`, `tsc`, Docker Compose, GitHub Actions |

---

## Features Implemented

- **Authentication & Security:** User registration, password hashing (`bcrypt`), 15-minute JWT access tokens, SHA-256 hashed refresh tokens stored in `refresh_tokens` with rotation + reuse detection, explicit `/auth/logout` revocation, optional `"Try the demo"` quick sign-in (`/auth/demo`, gated by `DEMO_MODE` and restricted to `demo@devboard.app` with server-side guards against role changes, member removal, and deleting others' data), `slowapi` rate limiting on auth routes respecting `X-Forwarded-For`, and Axios single-flight 401 refresh queueing.
- **Role-Based Project Access (`project_members`):** Automatic `owner` membership on project creation; invite by email, change role (`owner` / `member` / `viewer`), and remove member endpoints with last-owner protection. Non-members receive `404`; viewers receive `403` on writes.
- **Kanban & Atomic Activity Logging:** Create, move (drag-and-drop with `@dnd-kit` or column buttons), edit in a detail drawer, filter (`All` / `Overdue` / `Due this week` / search), and delete tasks with confirmation. Task mutations and `activities` rows commit in a single database transaction.
- **Real-Time Board Sync:** Per-project authenticated WebSocket rooms (`/ws/projects/{project_id}`) broadcast `task_created`, `task_updated`, and `task_deleted` events to connected members, with exponential-backoff reconnect and cache refetch on drop.
- **Activity & Heatmap:** Recent activity feed grouped by day (covering every project the user belongs to) and a 365-day activity heatmap with month/weekday labels, tooltips, and streak calculation.
- **UI & Accessibility:** Light/dark theme toggle persisted in `localStorage` with FOUC prevention, collapsible sidebar / mobile drawer, skeleton loaders, error boundary, 404 page, and `"Waking up the server..."` cold-start banner.

---

## Local Setup

### Option 1: Docker Compose (Recommended)

Runs PostgreSQL 16, runs Alembic migrations (`alembic upgrade head`), starts FastAPI, seeds the demo user (`demo@devboard.app`), and serves the production frontend via Nginx:

```bash
docker compose up --build
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8000`
- Interactive API docs: `http://localhost:8000/docs`

Stop services:

```bash
docker compose down
```

### Option 2: Run Manually (Without Docker)

#### Backend
```bash
cd backend
python -m venv venv
# Windows: .\venv\Scripts\activate
# macOS/Linux: source venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env
# Edit backend/.env and set a strong SECRET_KEY (>= 32 chars, not a placeholder)
alembic upgrade head
python scripts/seed.py
uvicorn main:app --reload
```

#### Frontend
```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

---

## Environment Variables

Templates are provided in [backend/.env.example](backend/.env.example) and [frontend/.env.example](frontend/.env.example).

| Service | Variable | Purpose |
|---|---|---|
| Backend | `SECRET_KEY` | Required JWT signing secret (`>= 32` chars; startup refuses placeholders or blank values) |
| Backend | `DATABASE_URL` | SQLAlchemy database URL (`postgresql+psycopg://...` or `sqlite:///./devboard.db`) |
| Backend | `CORS_ORIGINS` | Allowed frontend origins (comma-separated or JSON array) |
| Backend | `ALGORITHM` | JWT signing algorithm (default `HS256`) |
| Backend | `ACCESS_TOKEN_EXPIRE_MINUTES` | Access token TTL in minutes (default `15`) |
| Backend | `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh token TTL in days (default `7`) |
| Backend | `RATE_LIMIT_LOGIN` | Login rate limit (default `10/minute`) |
| Backend | `RATE_LIMIT_REGISTER` | Registration rate limit (default `5/minute`) |
| Backend | `RATE_LIMIT_DEMO` | Demo login rate limit (default `5/minute`) |
| Backend | `DEMO_MODE` | Enable `POST /auth/demo` for `demo@devboard.app` (`false` by default; `true` in `docker-compose.yml` and `render.yaml`) |
| Backend | `SEED_ON_START` | Run idempotent `scripts/seed.py --on-start` before API startup (`false` by default; `true` in `render.yaml`) |
| Seed script | `DEMO_USER_PASSWORD` | Password assigned to `demo@devboard.app` by `scripts/seed.py` (default `demo1234`; auto-generated in `render.yaml`) |
| Frontend | `VITE_API_URL` | Backend base URL; required in production builds (throws if missing) |

---

## API Overview

Interactive OpenAPI documentation is available at `/docs` (Swagger UI) and `/redoc` when the backend is running.

- **System:** `GET /`, `GET /health` (runs `SELECT 1` DB check)
- **Auth (`/auth`):** `POST /register`, `POST /login`, `POST /demo`, `GET /me`, `POST /refresh`, `POST /logout`
- **Projects & Members (`/projects`):** `POST /`, `GET /` (paginated + `search`), `GET /{project_id}`, `PUT /{project_id}`, `DELETE /{project_id}`, `GET /{project_id}/members`, `POST /{project_id}/members`, `PATCH /{project_id}/members/{user_id}`, `DELETE /{project_id}/members/{user_id}`
- **Tasks (`/tasks`):** `POST /{project_id}/tasks`, `GET /{project_id}/tasks` (paginated + `status`, `due_from`, `due_to`, `search`), `PUT /{project_id}/tasks/{task_id}`, `DELETE /{project_id}/tasks/{task_id}`
- **Activity (`/activity`):** `GET /`, `GET /heatmap`
- **Real-time:** `WS /ws/projects/{project_id}` (first-message JSON auth or `Authorization: Bearer` header)

---

## Testing

### Backend (from `backend/`)
```bash
ruff check .
pytest --cov=config --cov=database --cov=deps --cov=limiter --cov=main --cov=models --cov=schemas --cov=routers --cov=scripts --cov=ws_manager --cov-report=term-missing
```
To run against a PostgreSQL instance:
```bash
TEST_DATABASE_URL=postgresql+psycopg://devboard:devboard@localhost:5432/devboard_test pytest
```

### Frontend (from `frontend/`)
```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

---

## Deployment

See [DEPLOY.md](DEPLOY.md) for Render (`render.yaml`) + Vercel (`frontend/vercel.json`) setup, full environment variable lists, free-tier limits, and resetting demo data with `python scripts/seed.py`.

---

## Known Limitations

- **Single-instance WebSocket rooms & rate limits:** `ProjectConnectionManager` stores active WebSockets in process memory (`dict[int, set[WebSocket]]`), and `slowapi` uses in-memory storage by default. Scaling across multiple backend instances or Uvicorn workers would require a Redis pub/sub broker for WebSocket fan-out and a Redis backend for `slowapi`.
- **Browser token storage & WebSocket auth:** Access and refresh tokens are stored in `localStorage` rather than `HttpOnly` cookies so the Vercel frontend and Render backend work reliably cross-origin without third-party cookie restrictions; any XSS vulnerability could read those tokens. On WebSockets, the browser client sends `{ "type": "auth", "token": ... }` as the first frame after `onopen` (and the server accepts the upgrade before closing with `1008` if unauthenticated) so tokens never appear in URLs or server access logs, while any legacy `?token=` query parameters or `Bearer` tokens are masked to `[REDACTED]` by `TokenMaskingFilter`.
- **Free-tier hosting constraints & demo data resets:** Render's free web tier spins down after 15 minutes of inactivity (causing ~1 minute cold starts). Because `render.yaml` enables `SEED_ON_START=true`, idempotent startup seeding resets `demo@devboard.app`'s projects, tasks, and activities whenever the server wakes from spin-down or redeploys. Additionally, Render's free PostgreSQL database expires after 30 days (with a 14-day grace period to upgrade before permanent deletion per [Render's Free Tier documentation](https://render.com/docs/free)).
