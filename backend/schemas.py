from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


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


MemberRole = Literal["owner", "member", "viewer"]
TaskStatus = Literal["todo", "in_progress", "done"]


class ProjectMemberInvite(BaseModel):
    email: str
    role: Literal["member", "viewer"] = "member"


class ProjectMemberRoleUpdate(BaseModel):
    role: MemberRole


class ProjectMemberOut(BaseModel):
    id: int
    project_id: int
    user_id: int
    username: str
    email: str
    role: MemberRole
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProjectMemberSummary(BaseModel):
    user_id: int
    username: str
    role: MemberRole


class ProjectOut(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    owner_id: int
    created_at: datetime
    task_count: int = 0
    done_task_count: int = 0
    in_progress_task_count: int = 0
    overdue_task_count: int = 0
    members: list[ProjectMemberSummary] = Field(default_factory=list)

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
    user_id: Optional[int] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class PaginationParams(BaseModel):
    limit: int = Field(default=50, ge=1, le=100)
    offset: int = Field(default=0, ge=0)
    search: Optional[str] = Field(default=None, max_length=100)


class TaskFilterParams(PaginationParams):
    status: Optional[TaskStatus] = None
    due_from: Optional[datetime] = None
    due_to: Optional[datetime] = None

    @model_validator(mode="after")
    def validate_due_range(self) -> "TaskFilterParams":
        if self.due_from and self.due_to and self.due_from > self.due_to:
            raise ValueError("due_from must be before or equal to due_to")
        return self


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
    database: str
