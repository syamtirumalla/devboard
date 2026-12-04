from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.orm import Session

import models
from config import settings
from database import get_db

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

DEMO_USER_EMAIL = "demo@devboard.app"


def is_demo_user(user: models.User) -> bool:
    """Return True if the authenticated account is the seeded demo user."""
    return user.email == DEMO_USER_EMAIL


def authenticate_token(token: str, db: Session) -> models.User:
    """Validate a JWT access token and return the matching User or raise 401."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )
        username: str | None = payload.get("sub")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = db.query(models.User).filter(models.User.username == username).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    """Decode JWT bearer token and return the authenticated User."""
    return authenticate_token(token, db)


def get_project_membership(
    project_id: int,
    db: Session,
    current_user: models.User,
    allowed_roles: tuple[str, ...] | None = None,
) -> tuple[models.Project, models.ProjectMember]:
    """Return (project, membership) or raise 404 (non-member) / 403 (insufficient role)."""
    row = (
        db.query(models.Project, models.ProjectMember)
        .join(
            models.ProjectMember,
            models.ProjectMember.project_id == models.Project.id,
        )
        .filter(
            models.Project.id == project_id,
            models.ProjectMember.user_id == current_user.id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )
    project, membership = row
    if allowed_roles is not None and membership.role not in allowed_roles:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient permissions",
        )
    return project, membership
