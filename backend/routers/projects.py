from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

import models
import schemas
from database import get_db
from deps import get_current_user, get_project_membership, is_demo_user

router = APIRouter(prefix="/projects", tags=["projects"])


def _member_to_out(member: models.ProjectMember) -> schemas.ProjectMemberOut:
    return schemas.ProjectMemberOut(
        id=member.id,
        project_id=member.project_id,
        user_id=member.user_id,
        username=member.user.username,
        email=member.user.email,
        role=member.role,
        created_at=member.created_at,
    )


def _enrich_projects(
    db: Session, projects: list[models.Project]
) -> list[schemas.ProjectOut]:
    if not projects:
        return []
    project_ids = [p.id for p in projects]
    now = datetime.now(UTC)

    tasks = (
        db.query(
            models.Task.project_id,
            models.Task.status,
            models.Task.due_date,
        )
        .filter(models.Task.project_id.in_(project_ids))
        .all()
    )
    stats_map: dict[int, dict[str, int]] = {
        pid: {"total": 0, "done": 0, "in_progress": 0, "overdue": 0}
        for pid in project_ids
    }
    for pid, task_status, due_date in tasks:
        bucket = stats_map[pid]
        bucket["total"] += 1
        if task_status == "done":
            bucket["done"] += 1
        elif task_status == "in_progress":
            bucket["in_progress"] += 1
        if due_date is not None and task_status != "done":
            aware_due = (
                due_date.replace(tzinfo=UTC)
                if due_date.tzinfo is None
                else due_date
            )
            if aware_due < now:
                bucket["overdue"] += 1

    members_rows = (
        db.query(models.ProjectMember)
        .options(joinedload(models.ProjectMember.user))
        .filter(models.ProjectMember.project_id.in_(project_ids))
        .order_by(models.ProjectMember.id.asc())
        .all()
    )
    members_map: dict[int, list[schemas.ProjectMemberSummary]] = {
        pid: [] for pid in project_ids
    }
    for m in members_rows:
        members_map[m.project_id].append(
            schemas.ProjectMemberSummary(
                user_id=m.user_id,
                username=m.user.username,
                role=m.role,
            )
        )

    out: list[schemas.ProjectOut] = []
    for p in projects:
        s = stats_map[p.id]
        out.append(
            schemas.ProjectOut(
                id=p.id,
                title=p.title,
                description=p.description,
                owner_id=p.owner_id,
                created_at=p.created_at,
                task_count=s["total"],
                done_task_count=s["done"],
                in_progress_task_count=s["in_progress"],
                overdue_task_count=s["overdue"],
                members=members_map[p.id],
            )
        )
    return out


@router.post("/", response_model=schemas.ProjectOut)
def create_project(
    title: str,
    description: str = "",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project = models.Project(
        title=title,
        description=description,
        owner_id=current_user.id,
    )
    db.add(project)
    db.flush()
    db.add(
        models.ProjectMember(
            project_id=project.id,
            user_id=current_user.id,
            role="owner",
        )
    )
    db.commit()
    db.refresh(project)
    return _enrich_projects(db, [project])[0]


@router.get("/", response_model=list[schemas.ProjectOut])
def get_projects(
    response: Response,
    filters: Annotated[schemas.PaginationParams, Query()],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    query = (
        db.query(models.Project)
        .join(
            models.ProjectMember,
            models.ProjectMember.project_id == models.Project.id,
        )
        .filter(models.ProjectMember.user_id == current_user.id)
    )
    if filters.search:
        pattern = f"%{filters.search.strip()}%"
        query = query.filter(
            or_(
                models.Project.title.ilike(pattern),
                models.Project.description.ilike(pattern),
            )
        )

    total = query.count()
    response.headers["X-Total-Count"] = str(total)
    projects = (
        query.order_by(models.Project.id.asc())
        .offset(filters.offset)
        .limit(filters.limit)
        .all()
    )
    return _enrich_projects(db, projects)


@router.get("/{project_id}", response_model=schemas.ProjectOut)
def get_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project, _ = get_project_membership(project_id, db, current_user)
    return _enrich_projects(db, [project])[0]


@router.put("/{project_id}", response_model=schemas.ProjectOut)
def update_project(
    project_id: int,
    title: str,
    description: str = "",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project, _ = get_project_membership(
        project_id, db, current_user, allowed_roles=("owner",)
    )
    project.title = title
    project.description = description
    db.commit()
    db.refresh(project)
    return _enrich_projects(db, [project])[0]


@router.delete("/{project_id}", response_model=schemas.MessageOut)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project, _ = get_project_membership(
        project_id, db, current_user, allowed_roles=("owner",)
    )
    if is_demo_user(current_user) and project.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo user cannot delete other users' projects",
        )
    db.delete(project)
    db.commit()
    return {"message": "Project deleted"}


@router.get("/{project_id}/members", response_model=list[schemas.ProjectMemberOut])
def list_members(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_project_membership(project_id, db, current_user)
    members = (
        db.query(models.ProjectMember)
        .filter(models.ProjectMember.project_id == project_id)
        .order_by(models.ProjectMember.id.asc())
        .all()
    )
    return [_member_to_out(m) for m in members]


@router.post(
    "/{project_id}/members",
    response_model=schemas.ProjectMemberOut,
    status_code=status.HTTP_201_CREATED,
)
def invite_member(
    project_id: int,
    payload: schemas.ProjectMemberInvite,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_project_membership(project_id, db, current_user, allowed_roles=("owner",))
    target_user = (
        db.query(models.User).filter(models.User.email == payload.email).first()
    )
    if target_user is None:
        raise HTTPException(status_code=404, detail="User not found")

    existing = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == target_user.id,
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(status_code=400, detail="User is already a project member")

    member = models.ProjectMember(
        project_id=project_id,
        user_id=target_user.id,
        role=payload.role,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    return _member_to_out(member)


@router.patch(
    "/{project_id}/members/{user_id}",
    response_model=schemas.ProjectMemberOut,
)
def change_member_role(
    project_id: int,
    user_id: int,
    payload: schemas.ProjectMemberRoleUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if is_demo_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo user cannot change member roles",
        )
    get_project_membership(project_id, db, current_user, allowed_roles=("owner",))
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if member is None:
        raise HTTPException(status_code=404, detail="Member not found")

    if member.role == "owner" and payload.role != "owner":
        owner_count = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.project_id == project_id,
                models.ProjectMember.role == "owner",
            )
            .count()
        )
        if owner_count <= 1:
            raise HTTPException(
                status_code=400, detail="Project must have at least one owner"
            )

    member.role = payload.role
    db.commit()
    db.refresh(member)
    return _member_to_out(member)


@router.delete(
    "/{project_id}/members/{user_id}",
    response_model=schemas.MessageOut,
)
def remove_member(
    project_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if is_demo_user(current_user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo user cannot remove members",
        )
    get_project_membership(project_id, db, current_user, allowed_roles=("owner",))
    member = (
        db.query(models.ProjectMember)
        .filter(
            models.ProjectMember.project_id == project_id,
            models.ProjectMember.user_id == user_id,
        )
        .first()
    )
    if member is None:
        raise HTTPException(status_code=404, detail="Member not found")

    if member.role == "owner":
        owner_count = (
            db.query(models.ProjectMember)
            .filter(
                models.ProjectMember.project_id == project_id,
                models.ProjectMember.role == "owner",
            )
            .count()
        )
        if owner_count <= 1:
            raise HTTPException(
                status_code=400, detail="Project must have at least one owner"
            )

    db.delete(member)
    db.commit()
    return {"message": "Member removed"}
