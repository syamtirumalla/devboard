from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict


class UserCreate(BaseModel):
    username: str
    email: str
    password: str


class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenData(BaseModel):
    username: str | None = None


class ProjectOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    owner_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TaskOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    status: str
    due_date: Optional[datetime] = None
    project_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ActivityOut(BaseModel):
    id: int
    action: str
    task_title: str
    project_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class HeatmapDay(BaseModel):
    date: str
    count: int


class HeatmapOut(BaseModel):
    days: list[HeatmapDay]
    total: int


class MessageOut(BaseModel):
    message: str


class HealthOut(BaseModel):
    status: str
