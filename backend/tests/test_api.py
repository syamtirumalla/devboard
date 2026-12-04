import os
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from jose import jwt

import models
from config import settings

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _import_main_in_subprocess(env_overrides: dict[str, str]):
    env = os.environ.copy()
    for key in (
        "SECRET_KEY",
        "ALGORITHM",
        "ACCESS_TOKEN_EXPIRE_MINUTES",
        "DATABASE_URL",
        "CORS_ORIGINS",
    ):
        env.pop(key, None)
    env.update(env_overrides)
    env["PYTHONPATH"] = str(BACKEND_DIR)

    with tempfile.TemporaryDirectory() as tmpdir:
        return subprocess.run(
            [sys.executable, "-c", "import main"],
            cwd=tmpdir,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )


def test_refuses_to_start_without_secret_key():
    proc = _import_main_in_subprocess({})
    assert proc.returncode != 0
    assert "SECRET_KEY" in proc.stderr


def test_refuses_to_start_with_blank_secret_key():
    proc = _import_main_in_subprocess({"SECRET_KEY": "   "})
    assert proc.returncode != 0
    assert "SECRET_KEY" in proc.stderr


def test_refuses_short_or_placeholder_secret_keys():
    short_proc = _import_main_in_subprocess({"SECRET_KEY": "too-short-secret"})
    assert short_proc.returncode != 0
    assert "32 characters" in short_proc.stderr

    change_me_proc = _import_main_in_subprocess(
        {"SECRET_KEY": "please-change-me-to-something-much-longer"}
    )
    assert change_me_proc.returncode != 0
    assert "change-me" in change_me_proc.stderr

    example_secret = None
    for line in (BACKEND_DIR / ".env.example").read_text(encoding="utf-8").splitlines():
        if line.strip().startswith("SECRET_KEY="):
            example_secret = line.strip().split("=", 1)[1].strip()
    assert example_secret
    example_proc = _import_main_in_subprocess({"SECRET_KEY": example_secret})
    assert example_proc.returncode != 0
    assert ".env.example" in example_proc.stderr


def test_response_shapes_match_frontend_fields(client, make_user_headers):
    headers = make_user_headers("shapeuser", "shape@example.com")

    proj_res = client.post(
        "/projects/",
        params={"title": "Shape Project", "description": "Desc"},
        headers=headers,
    )
    assert proj_res.status_code == 200
    proj = proj_res.json()
    assert {"id", "title", "description", "owner_id", "created_at"} <= proj.keys()

    task_res = client.post(
        f"/tasks/{proj['id']}/tasks",
        params={"title": "Shape Task", "due_date": "2026-12-31"},
        headers=headers,
    )
    assert task_res.status_code == 200
    task = task_res.json()
    assert {
        "id",
        "title",
        "description",
        "status",
        "due_date",
        "project_id",
        "created_at",
    } <= task.keys()

    act_res = client.get("/activity/", headers=headers)
    assert act_res.status_code == 200
    act = act_res.json()[0]
    assert {"id", "action", "task_title", "project_id", "created_at"} <= act.keys()

    hm_res = client.get("/activity/heatmap", headers=headers)
    assert hm_res.status_code == 200
    hm = hm_res.json()
    assert {"days", "total"} <= hm.keys()
    assert {"date", "count"} <= hm["days"][0].keys()


def test_root_and_health(client):
    root_res = client.get("/")
    assert root_res.status_code == 200
    assert root_res.json() == {"message": "DevBoard API is running"}

    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json() == {"status": "ok"}


def test_cors_origins_from_env(client):
    allowed = client.options(
        "/health",
        headers={
            "Origin": "https://app.example.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "https://app.example.com"

    disallowed = client.get("/health", headers={"Origin": "https://evil.example.com"})
    assert "access-control-allow-origin" not in disallowed.headers


def test_register_and_login_success(client):
    reg = client.post(
        "/auth/register",
        json={"username": "alice", "email": "alice@example.com", "password": "pw123"},
    )
    assert reg.status_code == 200
    reg_data = reg.json()
    assert reg_data["username"] == "alice"
    assert reg_data["email"] == "alice@example.com"
    assert "id" in reg_data
    assert "hashed_password" not in reg_data

    login = client.post(
        "/auth/login",
        data={"username": "alice", "password": "pw123"},
    )
    assert login.status_code == 200
    login_data = login.json()
    assert login_data["token_type"] == "bearer"
    assert login_data["access_token"]


def test_register_duplicate_email(client):
    first = client.post(
        "/auth/register",
        json={"username": "alice", "email": "dup@example.com", "password": "pw123"},
    )
    assert first.status_code == 200

    dup = client.post(
        "/auth/register",
        json={"username": "alice2", "email": "dup@example.com", "password": "pw456"},
    )
    assert dup.status_code == 400
    assert dup.json()["detail"] == "Email already registered"


def test_login_wrong_password(client):
    client.post(
        "/auth/register",
        json={"username": "alice", "email": "alice@example.com", "password": "pw123"},
    )
    bad = client.post(
        "/auth/login",
        data={"username": "alice", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.json()["detail"] == "Invalid credentials"


def test_invalid_and_missing_tokens_rejected(client):
    no_auth = client.get("/projects/")
    assert no_auth.status_code == 401

    bad_sig = client.get(
        "/projects/",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert bad_sig.status_code == 401

    missing_sub_token = jwt.encode(
        {"exp": datetime.now(timezone.utc) + timedelta(minutes=5)},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    missing_sub = client.get(
        "/projects/",
        headers={"Authorization": f"Bearer {missing_sub_token}"},
    )
    assert missing_sub.status_code == 401

    ghost_token = jwt.encode(
        {
            "sub": "nonexistent-user",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    ghost = client.get(
        "/projects/",
        headers={"Authorization": f"Bearer {ghost_token}"},
    )
    assert ghost.status_code == 401


def test_project_crud_for_owner(client, make_user_headers):
    headers = make_user_headers("alice", "alice@example.com")

    created = client.post(
        "/projects/",
        params={"title": "DevBoard", "description": "Initial"},
        headers=headers,
    )
    assert created.status_code == 200
    project = created.json()
    project_id = project["id"]
    assert project["title"] == "DevBoard"

    listed = client.get("/projects/", headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    fetched = client.get(f"/projects/{project_id}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json()["id"] == project_id

    updated = client.put(
        f"/projects/{project_id}",
        params={"title": "DevBoard v2", "description": "Updated"},
        headers=headers,
    )
    assert updated.status_code == 200
    assert updated.json()["title"] == "DevBoard v2"

    deleted = client.delete(f"/projects/{project_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json() == {"message": "Project deleted"}


def test_user_a_cannot_read_update_or_delete_user_b_projects(client, make_user_headers):
    alice_hdr = make_user_headers("alice", "alice@example.com")
    bob_hdr = make_user_headers("bob", "bob@example.com")

    bob_proj = client.post(
        "/projects/",
        params={"title": "Bob Secret", "description": "Private"},
        headers=bob_hdr,
    )
    assert bob_proj.status_code == 200
    bob_project_id = bob_proj.json()["id"]

    # Read isolation
    assert client.get("/projects/", headers=alice_hdr).json() == []
    assert client.get(f"/projects/{bob_project_id}", headers=alice_hdr).status_code == 404

    # Update isolation
    upd = client.put(
        f"/projects/{bob_project_id}",
        params={"title": "Hijacked", "description": "Bad"},
        headers=alice_hdr,
    )
    assert upd.status_code == 404
    assert (
        client.get(f"/projects/{bob_project_id}", headers=bob_hdr).json()["title"]
        == "Bob Secret"
    )

    # Delete isolation
    dele = client.delete(f"/projects/{bob_project_id}", headers=alice_hdr)
    assert dele.status_code == 404
    assert client.get(f"/projects/{bob_project_id}", headers=bob_hdr).status_code == 200


def test_user_a_cannot_access_user_b_tasks_or_activity(client, make_user_headers):
    alice_hdr = make_user_headers("alice", "alice@example.com")
    bob_hdr = make_user_headers("bob", "bob@example.com")

    bob_project_id = client.post(
        "/projects/",
        params={"title": "Bob Project"},
        headers=bob_hdr,
    ).json()["id"]

    bob_task_id = client.post(
        f"/tasks/{bob_project_id}/tasks",
        params={"title": "Bob Task"},
        headers=bob_hdr,
    ).json()["id"]

    # Task isolation
    assert (
        client.get(f"/tasks/{bob_project_id}/tasks", headers=alice_hdr).status_code
        == 404
    )
    assert (
        client.post(
            f"/tasks/{bob_project_id}/tasks",
            params={"title": "Injected"},
            headers=alice_hdr,
        ).status_code
        == 404
    )
    assert (
        client.put(
            f"/tasks/{bob_project_id}/tasks/{bob_task_id}",
            params={"title": "Tampered", "status": "done"},
            headers=alice_hdr,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/tasks/{bob_project_id}/tasks/{bob_task_id}",
            headers=alice_hdr,
        ).status_code
        == 404
    )

    # Activity & heatmap isolation
    assert client.get("/activity/", headers=alice_hdr).json() == []
    assert client.get("/activity/heatmap", headers=alice_hdr).json()["total"] == 0
    assert len(client.get("/activity/", headers=bob_hdr).json()) == 1


def test_task_create_move_delete_and_activity_rows(client, make_user_headers):
    headers = make_user_headers("alice", "alice@example.com")
    project_id = client.post(
        "/projects/",
        params={"title": "Board"},
        headers=headers,
    ).json()["id"]

    # Create task
    create_res = client.post(
        f"/tasks/{project_id}/tasks",
        params={"title": "Write tests", "due_date": "2026-12-31"},
        headers=headers,
    )
    assert create_res.status_code == 200
    created = create_res.json()
    assert {"id", "title", "status"} <= created.keys()
    assert created["title"] == "Write tests"
    assert created["status"] == "todo"
    task_id = created["id"]

    # Move task (status changes -> writes Activity)
    move_res = client.put(
        f"/tasks/{project_id}/tasks/{task_id}",
        params={"title": "Write tests", "status": "in_progress"},
        headers=headers,
    )
    assert move_res.status_code == 200
    moved = move_res.json()
    assert moved["id"] == task_id
    assert moved["title"] == "Write tests"
    assert moved["status"] == "in_progress"

    # Update title & due_date without status change -> does NOT write another move Activity
    rename_res = client.put(
        f"/tasks/{project_id}/tasks/{task_id}",
        params={
            "title": "Write pytest tests",
            "status": "in_progress",
            "due_date": "2027-01-15",
        },
        headers=headers,
    )
    assert rename_res.status_code == 200
    assert rename_res.json()["title"] == "Write pytest tests"
    assert rename_res.json()["due_date"].startswith("2027-01-15")

    # Delete task -> captures title before deleting and writes deleted Activity
    del_res = client.delete(f"/tasks/{project_id}/tasks/{task_id}", headers=headers)
    assert del_res.status_code == 200
    assert del_res.json() == {"message": "Task deleted"}
    assert client.get(f"/tasks/{project_id}/tasks", headers=headers).json() == []

    # Verify 404 on missing task
    assert (
        client.put(
            f"/tasks/{project_id}/tasks/{task_id}",
            params={"title": "Ghost", "status": "done"},
            headers=headers,
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/tasks/{project_id}/tasks/{task_id}", headers=headers).status_code
        == 404
    )

    activities = client.get("/activity/", headers=headers).json()
    assert [(a["action"], a["task_title"]) for a in activities] == [
        ("deleted", "Write pytest tests"),
        ("moved to in_progress", "Write tests"),
        ("created", "Write tests"),
    ]


def test_heatmap_totals_and_365_day_window(client, db_session, make_user_headers):
    headers = make_user_headers("alice", "alice@example.com")
    project_id = client.post(
        "/projects/",
        params={"title": "Heatmap Project"},
        headers=headers,
    ).json()["id"]

    t1 = client.post(
        f"/tasks/{project_id}/tasks",
        params={"title": "Task 1"},
        headers=headers,
    ).json()["id"]
    client.put(
        f"/tasks/{project_id}/tasks/{t1}",
        params={"title": "Task 1", "status": "done"},
        headers=headers,
    )
    client.delete(f"/tasks/{project_id}/tasks/{t1}", headers=headers)

    # Seed an activity older than 365 days; it should NOT count toward the 365-day heatmap.
    old_activity = models.Activity(
        action="created",
        task_title="Ancient Task",
        project_id=project_id,
        created_at=datetime.now(timezone.utc) - timedelta(days=400),
    )
    db_session.add(old_activity)
    db_session.commit()

    heatmap_res = client.get("/activity/heatmap", headers=headers)
    assert heatmap_res.status_code == 200
    heatmap = heatmap_res.json()
    assert heatmap["total"] == 3
    assert sum(day["count"] for day in heatmap["days"]) == 3
