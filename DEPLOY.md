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
| `DEMO_MODE` | No | `false` | Enables `POST /auth/demo` (`true` enables issuing tokens for `demo@devboard.app` only; returns `403` when `false`). |
| `DEMO_USER_PASSWORD` | No | `demo1234` | Password set for `demo@devboard.app` when running `scripts/seed.py`. |

### Frontend (Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_API_URL` | Yes | Public HTTPS origin of the Render backend (e.g., `https://devboard-api.onrender.com`), with no trailing slash. Production builds throw an error at runtime if this is missing. |

---

## 2. Backend on Render

### Option A — Blueprint (`render.yaml`)
1. Push the repository to GitHub.
2. In Render, click **New → Blueprint** and select the repo (`render.yaml` is at the repo root).
3. Render provisions `devboard-db` (PostgreSQL) and `devboard-api` (using `backend/Dockerfile`, which runs `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}`).
4. Set `CORS_ORIGINS` on `devboard-api` to your Vercel URL once deployed.

### Option B — Manual Python Web Service
If deploying without Docker:
- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`

### Seeding & Resetting Demo Data
Open the **Render Shell** for `devboard-api` and run:
```bash
python scripts/seed.py
```
`scripts/seed.py` is **idempotent**: re-running it deletes any modified demo projects/tasks/activities under `demo@devboard.app` and restores the 3 demo projects, 25 tasks, and 60 active days of heatmap history.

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
- **Free PostgreSQL expiration:** Free Render Postgres databases **expire 30 days after creation** (1 GB storage, 256 MB RAM, max 100 connections, 1 free DB per workspace). After expiration there is a **14-day grace period** to upgrade before the database is permanently deleted. Back up data before day 30 or spin up a fresh database and re-run `alembic upgrade head` + `python scripts/seed.py`.
- **Single-instance WebSockets:** Keep Render at 1 instance; multi-instance fan-out would require Redis pub/sub.

### Vercel Hobby (Free) Tier
- **Bandwidth:** **100 GB/month** Fast Data Transfer and **10 GB/month** Fast Origin Transfer (hard cap — exceeding it pauses the deployment until the next billing cycle).
- **Builds:** 1 concurrent build, up to 45 minutes per build, max 100 deployments/day.
- **Usage restriction:** Hobby tier is restricted to personal, non-commercial projects.
