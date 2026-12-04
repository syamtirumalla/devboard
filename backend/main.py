from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from config import settings
from database import engine
from limiter import limiter
import models
import schemas
from routers import activity, auth, projects, tasks

models.Base.metadata.create_all(bind=engine)

app = FastAPI(title="DevBoard API")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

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

@app.get("/", response_model=schemas.MessageOut)
def root():
    return {"message": "DevBoard API is running"}

@app.get("/health", response_model=schemas.HealthOut)
def health():
    return {"status": "ok"}