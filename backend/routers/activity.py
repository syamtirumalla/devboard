from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_user
import models
import schemas

router = APIRouter(prefix="/activity", tags=["activity"])


def get_member_project_ids(db: Session, current_user: models.User) -> list[int]:
    rows = (
        db.query(models.ProjectMember.project_id)
        .filter(models.ProjectMember.user_id == current_user.id)
        .all()
    )
    return [row[0] for row in rows]


@router.get("/", response_model=list[schemas.ActivityOut])
def get_recent_activity(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_ids = get_member_project_ids(db, current_user)
    if not project_ids:
        return []
    return (
        db.query(models.Activity)
        .filter(models.Activity.project_id.in_(project_ids))
        .order_by(models.Activity.created_at.desc(), models.Activity.id.desc())
        .limit(50)
        .all()
    )


@router.get("/heatmap", response_model=schemas.HeatmapOut)
def get_activity_heatmap(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project_ids = get_member_project_ids(db, current_user)
    if not project_ids:
        return {"days": [], "total": 0}
    one_year_ago = datetime.now(timezone.utc) - timedelta(days=365)

    day_expr = func.date(models.Activity.created_at)
    rows = (
        db.query(
            day_expr.label("day"),
            func.count(models.Activity.id).label("count"),
        )
        .filter(
            models.Activity.project_id.in_(project_ids),
            models.Activity.created_at >= one_year_ago,
        )
        .group_by(day_expr)
        .all()
    )

    total = sum(r.count for r in rows)
    return {
        "days": [{"date": str(r.day), "count": r.count} for r in rows],
        "total": total,
    }
