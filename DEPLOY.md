# Deploying DevBoard (Render + Vercel)

This document covers deploying the FastAPI + PostgreSQL backend on **Render** and the React/Vite frontend on **Vercel**.

---

## 1. Environment Variables Reference

### Backend (Render Web Service)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `SECRET_KEY` | Yes | — | JWT signing secret (`>= 32` chars, cannot match `.env.example` or contain `change-me`). Generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. |
| `DATABASE_URL` | Yes | `sqlite:///./devboard.db` | PostgreSQL connection string (`postgres://` and `postgresql://` are normalized to `postgresql+psycopg://` automatically). |
| `CORS_ORIGINS` | Yes | `http://localhost:5173,http://localhost:5174` | Comma-separated or JSON array of allowed frontend origins (e.g., `https://your-app.vercel.app`). |
| `ALGORITHM` | No | `HS256` | JWT signing algorithm. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No | `15` | Access token lifetime in minutes. |
| `REFRESH_TOKEN_EXPIRE_DAYS` | No | `7` | Refresh token lifetime in days. |
| `RATE_LIMIT_LOGIN` | No | `10/minute` | `slowapi` limit for `POST /auth/login`. |
| `RATE_LIMIT_REGISTER` | No | `5/minute` | `slowapi` limit for `POST /auth/register`. |
| `RATE_LIMIT_DEMO` | No | `5/minute` | `slowapi` limit for `POST /auth/demo`. |
| `DEMO_MODE` | No | `false` | Enables `POST /auth/demo` (`true` enables issuing tokens for `demo@devboard.app` only; returns `403` when `false`). Enabled (`"true"`) in `render.yaml`. |
| `SEED_ON_START` | No | `false` | When `true`, runs idempotent `scripts/seed.py --on-start` after migrations before Uvicorn starts. Enabled (`"true"`) in `render.yaml`. |
| `DEMO_USER_PASSWORD` | No | `demo1234` | Password set for `demo@devboard.app` when running `scripts/seed.py` (auto-generated via `generateValue: true` in `render.yaml`). |

### Frontend (Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_API_URL` | Yes | Public HTTPS origin of the Render backend (e.g., `https://devboard-api.onrender.com`), with no trailing slash. Production builds throw an error at runtime if this is missing. |

---

## 2. Backend on Render

### Option A — Blueprint (`render.yaml`)
1. Push the repository to GitHub.
2. In Render, click **New → Blueprint** and select the repo (`render.yaml` is at the repo root).
3. Render provisions `devboard-db` (PostgreSQL) and `devboard-api` (using `backend/Dockerfile`, which runs `alembic upgrade head && python scripts/seed.py --on-start && uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}`).
4. `render.yaml` automatically enables `DEMO_MODE="true"`, `SEED_ON_START="true"`, generates `SECRET_KEY` and `DEMO_USER_PASSWORD`, and requires you to set `CORS_ORIGINS` (`sync: false`) to your Vercel URL once deployed.
5. `backend/config.py` refuses to start if the `RENDER` environment variable is set while `DATABASE_URL` points to SQLite, ensuring deploys fail fast if PostgreSQL is misconfigured.

### Option B — Manual Python Web Service
If deploying without Docker:
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `alembic upgrade head && python scripts/seed.py --on-start && uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`

### Automatic Startup Seeding (`SEED_ON_START`)
Render free web services do **not** provide interactive Shell access or one-off job runners. Instead, `devboard-api` checks `SEED_ON_START` on startup (enabled in `render.yaml`):
- After `alembic upgrade head` completes, `python scripts/seed.py --on-start` seeds `demo@devboard.app`, 3 projects, 25 tasks, and 60 active days of heatmap history when `SEED_ON_START=true` (and exits immediately when `false`).
- `scripts/seed.py` is **idempotent**: each startup under `SEED_ON_START=true` wipes and recreates only `demo@devboard.app`'s projects, tasks, and activities without touching any other registered user's data. Whenever a spun-down free service cold-starts or redeploys, the demo workspace resets cleanly.
- To reset demo data manually on Render, trigger a **Manual Deploy** in the Render dashboard. Locally or with Docker Compose (`docker compose up`), run `python scripts/seed.py` or rely on the Compose `seed` service.

---

## 3. Frontend on Vercel

1. In Vercel, import the GitHub repository.
2. Set **Root Directory** to `frontend`.
3. **Framework Preset:** Vite (`npm run build`, output directory `dist`).
4. Add Environment Variable `VITE_API_URL` pointing to your Render backend URL (`https://...onrender.com`).
5. Deploy. `frontend/vercel.json` rewrites client routes (`/dashboard`, `/kanban/:id`, `/activity`, `/login`) to `/index.html`.
6. Copy the resulting `https://...vercel.app` URL into `CORS_ORIGINS` on Render and trigger a Render restart/redeploy if needed.

---

## 4. Free-Tier Limits & Operational Notes

### Render Free Tier
- **Web Service spin-down:** Free web services spin down after **15 minutes** without inbound HTTP or active WebSocket traffic. The next request triggers a cold start that can take around **1 minute** (DevBoard shows a *"Waking up the server..."* banner after 2.5 seconds).
- **Instance hours:** **750 free instance hours/month** per workspace (hours only accrue while the service is awake).
- **Free PostgreSQL expiration:** Free Render Postgres databases **expire 30 days after creation**, followed by a **14-day grace period** to upgrade before the database and its data are permanently deleted (see [Render's Free Tier documentation](https://render.com/docs/free)). Back up data before day 30 or spin up a fresh database; `alembic upgrade head` and `python scripts/seed.py --on-start` will initialize the schema and demo data on startup.
- **Single-instance WebSockets:** Keep Render at 1 instance; multi-instance fan-out would require Redis pub/sub.

### Vercel Hobby (Free) Tier
- Check [Vercel's pricing page](https://vercel.com/pricing) for current Hobby plan bandwidth, build, deployment, and personal/non-commercial usage limits.
