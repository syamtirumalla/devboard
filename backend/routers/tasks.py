from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from deps import get_current_user
import models
import schemas

router = APIRouter(prefix="/tasks", tags=["tasks"])

def get_owned_project(project_id: int, db: Session, current_user: models.User):
    project = db.query(models.Project).filter(
        models.Project.id == project_id,
        models.Project.owner_id == current_user.id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@router.post("/{project_id}/tasks", response_model=schemas.TaskOut)
def create_task(project_id: int, title: str, description: str = "", due_date: Optional[str] = None, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    get_owned_project(project_id, db, current_user)
    parsed_due = datetime.fromisoformat(due_date) if due_date else None
    task = models.Task(title=title, description=description, status="todo", due_date=parsed_due, project_id=project_id)
    activity = models.Activity(action="created", task_title=title, project_id=project_id)
    db.add(task)
    db.add(activity)
    db.commit()
    db.refresh(task)
    return task

@router.get("/{project_id}/tasks", response_model=list[schemas.TaskOut])
def get_tasks(project_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    project = get_owned_project(project_id, db, current_user)
    return project.tasks

@router.put("/{project_id}/tasks/{task_id}", response_model=schemas.TaskOut)
def update_task(project_id: int, task_id: int, title: str, status: str, description: str = "", due_date: Optional[str] = None, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    get_owned_project(project_id, db, current_user)
    task = db.query(models.Task).filter(models.Task.id == task_id, models.Task.project_id == project_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    status_changed = task.status != status
    task.title = title
    task.description = description
    task.status = status
    if due_date is not None:
        task.due_date = datetime.fromisoformat(due_date) if due_date else None
    if status_changed:
        db.add(models.Activity(action=f"moved to {status}", task_title=title, project_id=project_id))
    db.commit()
    db.refresh(task)
    return task

@router.delete("/{project_id}/tasks/{task_id}", response_model=schemas.MessageOut)
def delete_task(project_id: int, task_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    get_owned_project(project_id, db, current_user)
    task = db.query(models.Task).filter(models.Task.id == task_id, models.Task.project_id == project_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task_title = task.title
    db.delete(task)
    db.add(models.Activity(action="deleted", task_title=task_title, project_id=project_id))
    db.commit()
    return {"message": "Task deleted"}