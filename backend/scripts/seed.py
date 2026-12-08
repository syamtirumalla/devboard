"""Idempotent demo data seeder for DevBoard."""
import os
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import models  # noqa: E402
from config import settings  # noqa: E402
from database import SessionLocal  # noqa: E402
from routers.auth import hash_password  # noqa: E402

DEMO_USERNAME = "demo"
DEMO_EMAIL = "demo@devboard.app"


def seed_demo_data() -> None:
    demo_password = os.getenv("DEMO_USER_PASSWORD", "demo1234")
    now = datetime.now(UTC)

    db = SessionLocal()
    try:
        user = (
            db.query(models.User)
            .filter(models.User.email == DEMO_EMAIL)
            .first()
        )
        if user is None:
            user = models.User(
                username=DEMO_USERNAME,
                email=DEMO_EMAIL,
                hashed_password=hash_password(demo_password),
            )
            db.add(user)
            db.flush()
        else:
            user.username = DEMO_USERNAME
            user.hashed_password = hash_password(demo_password)

        # Reset demo user's existing projects (cascades to tasks & activities)
        existing_projects = (
            db.query(models.Project)
            .filter(models.Project.owner_id == user.id)
            .all()
        )
        for project in existing_projects:
            db.delete(project)
        db.flush()

        projects_spec = [
            (
                "DevBoard Core",
                "Core web app, auth hardening, and Kanban workflow",
                [
                    ("Set up Alembic migrations", "done", -5, "Initial schema + indexes"),
                    ("Implement refresh token rotation", "done", -2, "SHA-256 hashed tokens"),
                    ("Add slowapi login rate limits", "done", -1, "Respect X-Forwarded-For"),
                    ("Add member role checks", "in_progress", 2, "Owner, member, viewer"),
                    ("Build task detail drawer", "in_progress", 4, "Edit description and due date"),
                    ("Wire WebSocket live updates", "todo", 6, "Broadcast create/move/delete"),
                    ("Write Playwright smoke tests", "todo", -3, "Overdue regression check"),
                    ("Document Render deployment", "todo", 10, "Include cold-start behavior"),
                    ("Audit WCAG AA contrast", "todo", None, "Check light and dark themes"),
                ],
            ),
            (
                "API Observability",
                "Structured request logging, health checks, and metrics",
                [
                    ("Add X-Request-ID middleware", "done", -7, "Log method, path, status, latency"),
                    ("Verify Postgres connection in /health", "done", -4, "SELECT 1 check"),
                    ("Standardize error envelope", "in_progress", 1, "Consistent JSON detail"),
                    ("Add pagination on task lists", "in_progress", 3, "Limit/offset + total count"),
                    ("Filter tasks by due date range", "todo", 5, "from/to query params"),
                    ("Add search query parameter", "todo", 9, "Case-insensitive title filter"),
                    ("Benchmark heatmap query", "todo", -1, "Verify composite index usage"),
                    ("Configure GitHub Actions CI", "todo", 12, "Lint, test, coverage"),
                ],
            ),
            (
                "Launch Readiness",
                "Demo seed data, screenshots, and release checklist",
                [
                    ("Create deterministic seed script", "done", -6, "3 projects, 25 tasks, 60 days"),
                    ("Add Try Demo quick sign-in", "done", -2, "One-click evaluator login"),
                    ("Polish empty state illustrations", "in_progress", 1, "Inline SVG artwork"),
                    ("Test mobile drawer at 360px", "in_progress", 4, "Verify sidebar toggle"),
                    ("Capture light and dark screenshots", "todo", 7, "Save under docs/screenshots"),
                    ("Verify docker compose full stack", "todo", 8, "api + postgres + frontend"),
                    ("Review README accuracy", "todo", 11, "No overstated features"),
                    ("Tag v1.0 release candidate", "todo", None, "Final smoke test pass"),
                ],
            ),
        ]

        created_projects = []
        all_task_titles = []
        for title, description, task_specs in projects_spec:
            project = models.Project(
                title=title,
                description=description,
                owner_id=user.id,
                created_at=now - timedelta(days=150),
            )
            db.add(project)
            db.flush()
            db.add(
                models.ProjectMember(
                    project_id=project.id,
                    user_id=user.id,
                    role="owner",
                )
            )
            created_projects.append(project)

            for task_title, status, due_offset, task_desc in task_specs:
                due_date = (
                    now + timedelta(days=due_offset)
                    if due_offset is not None
                    else None
                )
                task = models.Task(
                    title=task_title,
                    description=task_desc,
                    status=status,
                    due_date=due_date,
                    project_id=project.id,
                    created_at=now - timedelta(days=30),
                )
                db.add(task)
                all_task_titles.append((project.id, task_title))

        # Generate ~60 varied days of activity across the past ~150 days.
        actions = [
            "created",
            "moved to in_progress",
            "moved to done",
            "created",
            "moved to in_progress",
        ]
        day_offsets = [
            0, 1, 2, 4, 5, 7, 9, 10, 12, 14,
            16, 18, 20, 21, 23, 25, 28, 30, 32, 35,
            37, 40, 42, 45, 48, 50, 53, 55, 58, 61,
            64, 67, 70, 73, 76, 80, 83, 86, 90, 94,
            97, 101, 105, 108, 112, 115, 119, 123, 127, 130,
            134, 138, 141, 145, 149, 153, 157, 161, 165, 170,
        ]
        for idx, offset in enumerate(day_offsets):
            events_on_day = (idx % 4) + 1  # 1 to 4 events per active day
            for ev in range(events_on_day):
                proj_id, task_title = all_task_titles[(idx + ev) % len(all_task_titles)]
                action = actions[(idx + ev) % len(actions)]
                ts = now - timedelta(days=offset, hours=(ev * 2 + 1))
                db.add(
                    models.Activity(
                        action=action,
                        task_title=task_title,
                        project_id=proj_id,
                        user_id=user.id,
                        created_at=ts,
                    )
                )

        db.commit()
        print(
            f"Seeded demo user '{DEMO_EMAIL}' with "
            f"{len(created_projects)} projects, {len(all_task_titles)} tasks, "
            f"and {len(day_offsets)} active days."
        )
    finally:
        db.close()


def seed_if_enabled() -> bool:
    if not settings.SEED_ON_START:
        print("SEED_ON_START is false; skipping startup seed.")
        return False
    seed_demo_data()
    return True


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if "--on-start" in args:
        seed_if_enabled()
    else:
        seed_demo_data()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
