from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

import models
import schemas
from database import get_db
from deps import get_current_user, get_project_membership, is_demo_user
from ws_manager import manager

router = APIRouter(prefix="/tasks", tags=["tasks"])

WRITE_ROLES = ("owner", "member")


@router.post("/{project_id}/tasks", response_model=schemas.TaskOut)
def create_task(
    project_id: int,
    title: str,
    description: str = "",
    due_date: str | None = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_project_membership(project_id, db, current_user, allowed_roles=WRITE_ROLES)
    parsed_due = datetime.fromisoformat(due_date) if due_date else None
    task = models.Task(
        title=title,
        description=description,
        status="todo",
        due_date=parsed_due,
        project_id=project_id,
    )
    activity = models.Activity(
        action="created",
        task_title=title,
        project_id=project_id,
        user_id=current_user.id,
    )
    db.add(task)
    db.add(activity)
    db.commit()
    db.refresh(task)
    manager.broadcast_from_thread(
        project_id,
        {
            "type": "task_created",
            "project_id": project_id,
            "task": schemas.TaskOut.model_validate(task).model_dump(mode="json"),
        },
    )
    return task


@router.get("/{project_id}/tasks", response_model=list[schemas.TaskOut])
def get_tasks(
    project_id: int,
    response: Response,
    filters: Annotated[schemas.TaskFilterParams, Query()],
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_project_membership(project_id, db, current_user)
    query = db.query(models.Task).filter(models.Task.project_id == project_id)

    if filters.status is not None:
        query = query.filter(models.Task.status == filters.status)
    if filters.due_from is not None:
        query = query.filter(
            models.Task.due_date.is_not(None),
            models.Task.due_date >= filters.due_from,
        )
    if filters.due_to is not None:
        query = query.filter(
            models.Task.due_date.is_not(None),
            models.Task.due_date <= filters.due_to,
        )
    if filters.search:
        pattern = f"%{filters.search.strip()}%"
        query = query.filter(
            or_(
                models.Task.title.ilike(pattern),
                models.Task.description.ilike(pattern),
            )
        )

    total = query.count()
    response.headers["X-Total-Count"] = str(total)
    return (
        query.order_by(models.Task.id.asc())
        .offset(filters.offset)
        .limit(filters.limit)
        .all()
    )


@router.put("/{project_id}/tasks/{task_id}", response_model=schemas.TaskOut)
def update_task(
    project_id: int,
    task_id: int,
    title: str,
    status: str,
    description: str = "",
    due_date: str | None = None,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    get_project_membership(project_id, db, current_user, allowed_roles=WRITE_ROLES)
    task = (
        db.query(models.Task)
        .filter(models.Task.id == task_id, models.Task.project_id == project_id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    status_changed = task.status != status
    task.title = title
    task.description = description
    task.status = status
    if due_date is not None:
        task.due_date = datetime.fromisoformat(due_date) if due_date else None
    if status_changed:
        db.add(
            models.Activity(
                action=f"moved to {status}",
                task_title=title,
                project_id=project_id,
                user_id=current_user.id,
            )
        )
    db.commit()
    db.refresh(task)
    manager.broadcast_from_thread(
        project_id,
        {
            "type": "task_updated",
            "project_id": project_id,
            "task": schemas.TaskOut.model_validate(task).model_dump(mode="json"),
        },
    )
    return task


@router.delete("/{project_id}/tasks/{task_id}", response_model=schemas.MessageOut)
def delete_task(
    project_id: int,
    task_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project, _ = get_project_membership(
        project_id, db, current_user, allowed_roles=WRITE_ROLES
    )
    if is_demo_user(current_user) and project.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo user cannot delete other users' tasks",
        )
    task = (
        db.query(models.Task)
        .filter(models.Task.id == task_id, models.Task.project_id == project_id)
        .first()
    )
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task_title = task.title
    db.delete(task)
    db.add(
        models.Activity(
            action="deleted",
            task_title=task_title,
            project_id=project_id,
            user_id=current_user.id,
        )
    )
    db.commit()
    manager.broadcast_from_thread(
        project_id,
        {
            "type": "task_deleted",
            "project_id": project_id,
            "task_id": task_id,
        },
    )
    return {"message": "Task deleted"}
