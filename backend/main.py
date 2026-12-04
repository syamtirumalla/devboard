from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from database import engine
import models
from routers import activity, auth, projects, tasks

models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="DevBoard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(tasks.router)
app.include_router(activity.router)

@app.get("/")
def root():
    return {"message": "DevBoard API is running"}

@app.get("/health")
def health():
    return {"status": "ok"}