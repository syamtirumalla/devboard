from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_user
import models
import schemas

router = APIRouter(prefix="/activity", tags=["activity"])

def get_owned_project_ids(db: Session, current_user: models.User):
    return [p.id for p in db.query(models.Project).filter(models.Project.owner_id == current_user.id).all()]

@router.get("/", response_model=list[schemas.ActivityOut])
def get_recent_activity(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project_ids = get_owned_project_ids(db, current_user)
    activities = (
        db.query(models.Activity)
        .filter(models.Activity.project_id.in_(project_ids))
        .order_by(models.Activity.created_at.desc(), models.Activity.id.desc())
        .limit(50)
        .all()
    )
    return activities

@router.get("/heatmap", response_model=schemas.HeatmapOut)
def get_activity_heatmap(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project_ids = get_owned_project_ids(db, current_user)
    one_year_ago = datetime.now(timezone.utc) - timedelta(days=365)

    rows = db.query(
        func.date(models.Activity.created_at).label("day"),
        func.count(models.Activity.id).label("count")
    ).filter(
        models.Activity.project_id.in_(project_ids),
        models.Activity.created_at >= one_year_ago
    ).group_by(func.date(models.Activity.created_at)).all()

    total = sum(r.count for r in rows)
    return {
        "days": [{"date": str(r.day), "count": r.count} for r in rows],
        "total": total
    }