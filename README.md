# DevBoard Prototype

[![CI](https://github.com/syamtirumalla/devboard/actions/workflows/ci.yml/badge.svg)](https://github.com/syamtirumalla/devboard/actions/workflows/ci.yml)

A full-stack project management tool with Kanban board.

## 🔗 Live Demo
**[devboard-rust.vercel.app](https://devboard-rust.vercel.app)**

## 🛠️ Tech Stack
| Layer | Technology |
|-------|------------|
| Frontend | React, Tailwind CSS, Vite |
| Backend | FastAPI, SQLAlchemy, SQLite |
| Auth | JWT + bcrypt password hashing |
| Deployment | Vercel (frontend) |

## ✨ Features
- User registration and login with JWT authentication
- Create and manage projects
- Kanban board with To Do / In Progress / Done columns
- JWT protected REST API + per-project WebSocket updates
- Password hashing with bcrypt

## Real-Time Architecture Note
Per-project WebSocket broadcasts (`/ws/projects/{project_id}`) use an in-memory connection registry (`ProjectConnectionManager`). This works on a single backend instance/worker; scaling horizontally across multiple backend instances or Uvicorn workers would require a shared pub/sub broker (such as Redis pub/sub) to fan out events across processes.

## 📁 Project Structure
```
devboard/
├── backend/          # FastAPI backend
│   ├── main.py
│   ├── models.py
│   ├── database.py
│   ├── schemas.py
│   └── routers/
│       ├── auth.py
│       ├── projects.py
│       └── tasks.py
└── frontend/         # React frontend
    └── src/
        ├── pages/
        │   ├── Login.jsx
        │   ├── Dashboard.jsx
        │   └── Kanban.jsx
        └── api.js
```

## 🚀 Run Locally

### Backend
```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```
API runs at `http://127.0.0.1:8000`  
Swagger docs at `http://127.0.0.1:8000/docs`

### Frontend
```bash
cd frontend
npm install
npm run dev
```
App runs at `http://localhost:5173`
````
