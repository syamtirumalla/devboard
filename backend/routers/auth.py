import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from jose import jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

import models
import schemas
from config import settings
from database import get_db
from deps import DEMO_USER_EMAIL, get_current_user
from limiter import limiter

router = APIRouter(prefix="/auth", tags=["auth"])

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def hash_refresh_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_access_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(UTC) + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def _issue_token_pair(db: Session, user: models.User) -> tuple[str, str, models.RefreshToken]:
    access_token = create_access_token(data={"sub": user.username})
    raw_refresh = secrets.token_urlsafe(48)
    now = datetime.now(UTC)
    refresh_row = models.RefreshToken(
        user_id=user.id,
        token_hash=hash_refresh_token(raw_refresh),
        expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    db.add(refresh_row)
    return access_token, raw_refresh, refresh_row


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt


@router.post("/register", response_model=schemas.UserResponse)
@limiter.limit(lambda: settings.RATE_LIMIT_REGISTER)
def register(
    request: Request,
    user: schemas.UserCreate,
    db: Session = Depends(get_db),
):
    existing = db.query(models.User).filter(
        models.User.email == user.email
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed = hash_password(user.password)
    new_user = models.User(
        username=user.username,
        email=user.email,
        hashed_password=hashed,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user


@router.post("/login", response_model=schemas.Token)
@limiter.limit(lambda: settings.RATE_LIMIT_LOGIN)
def login(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: Session = Depends(get_db),
):
    db_user = db.query(models.User).filter(
        models.User.username == form_data.username
    ).first()
    if not db_user or not verify_password(form_data.password, db_user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    access_token, raw_refresh, _ = _issue_token_pair(db, db_user)
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": raw_refresh,
        "token_type": "bearer",
    }


@router.post("/demo", response_model=schemas.Token)
@limiter.limit(lambda: settings.RATE_LIMIT_DEMO)
def login_demo(
    request: Request,
    db: Session = Depends(get_db),
):
    if not settings.DEMO_MODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo mode is disabled",
        )
    demo_user = (
        db.query(models.User)
        .filter(models.User.email == DEMO_USER_EMAIL)
        .first()
    )
    if demo_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demo user is not seeded",
        )
    access_token, raw_refresh, _ = _issue_token_pair(db, demo_user)
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": raw_refresh,
        "token_type": "bearer",
    }


@router.get("/me", response_model=schemas.UserResponse)
def read_current_user(
    current_user: models.User = Depends(get_current_user),
):
    return current_user


@router.post("/refresh", response_model=schemas.Token)
def refresh_tokens(
    payload: schemas.RefreshRequest,
    db: Session = Depends(get_db),
):
    token_hash = hash_refresh_token(payload.refresh_token)
    db_token = (
        db.query(models.RefreshToken)
        .filter(models.RefreshToken.token_hash == token_hash)
        .first()
    )
    if db_token is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token",
        )

    now = datetime.now(UTC)
    if db_token.revoked_at is not None or db_token.replaced_by_id is not None:
        # Token reuse detected: revoke every active refresh token for this user.
        (
            db.query(models.RefreshToken)
            .filter(
                models.RefreshToken.user_id == db_token.user_id,
                models.RefreshToken.revoked_at.is_(None),
            )
            .update({"revoked_at": now}, synchronize_session=False)
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token reuse detected",
        )

    if _as_utc(db_token.expires_at) <= now:
        db_token.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token expired",
        )

    access_token, new_raw_refresh, new_row = _issue_token_pair(db, db_token.user)
    db.flush()
    db_token.revoked_at = now
    db_token.replaced_by_id = new_row.id
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": new_raw_refresh,
        "token_type": "bearer",
    }


@router.post("/logout", response_model=schemas.MessageOut)
def logout(
    payload: schemas.RefreshRequest,
    db: Session = Depends(get_db),
):
    token_hash = hash_refresh_token(payload.refresh_token)
    db_token = (
        db.query(models.RefreshToken)
        .filter(models.RefreshToken.token_hash == token_hash)
        .first()
    )
    if db_token is not None and db_token.revoked_at is None:
        db_token.revoked_at = datetime.now(UTC)
        db.commit()
    return {"message": "Logged out"}
