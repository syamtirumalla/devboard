import os
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from jose import jwt

import models
from config import settings
from database import normalize_database_url
from routers.auth import hash_refresh_token
from scripts import seed as seed_script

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
    assert login_data["refresh_token"]


def test_login_rate_limit_429_respects_x_forwarded_for(client, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_LOGIN", "2/minute")
    client.post(
        "/auth/register",
        json={"username": "rluser", "email": "rl@example.com", "password": "pw123"},
    )

    hdr_ip1 = {"X-Forwarded-For": "203.0.113.10, 10.0.0.1"}
    r1 = client.post(
        "/auth/login",
        data={"username": "rluser", "password": "wrong"},
        headers=hdr_ip1,
    )
    r2 = client.post(
        "/auth/login",
        data={"username": "rluser", "password": "wrong"},
        headers=hdr_ip1,
    )
    r3 = client.post(
        "/auth/login",
        data={"username": "rluser", "password": "wrong"},
        headers=hdr_ip1,
    )
    assert r1.status_code == 401
    assert r2.status_code == 401
    assert r3.status_code == 429

    # Different client IP in X-Forwarded-For has its own bucket.
    r_other = client.post(
        "/auth/login",
        data={"username": "rluser", "password": "pw123"},
        headers={"X-Forwarded-For": "203.0.113.11"},
    )
    assert r_other.status_code == 200


def test_register_rate_limit_429(client, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_REGISTER", "2/minute")
    hdr = {"X-Forwarded-For": "198.51.100.5"}

    r1 = client.post(
        "/auth/register",
        json={"username": "u1", "email": "u1@example.com", "password": "pw1"},
        headers=hdr,
    )
    r2 = client.post(
        "/auth/register",
        json={"username": "u2", "email": "u2@example.com", "password": "pw2"},
        headers=hdr,
    )
    r3 = client.post(
        "/auth/register",
        json={"username": "u3", "email": "u3@example.com", "password": "pw3"},
        headers=hdr,
    )
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r3.status_code == 429


def test_refresh_token_rotation_and_hashed_storage(client, db_session):
    client.post(
        "/auth/register",
        json={"username": "rotuser", "email": "rot@example.com", "password": "pw123"},
    )
    login = client.post(
        "/auth/login",
        data={"username": "rotuser", "password": "pw123"},
    )
    assert login.status_code == 200
    token_1 = login.json()["refresh_token"]

    stored = db_session.query(models.RefreshToken).one()
    assert stored.token_hash != token_1
    assert stored.token_hash == hash_refresh_token(token_1)
    assert stored.revoked_at is None

    refreshed = client.post("/auth/refresh", json={"refresh_token": token_1})
    assert refreshed.status_code == 200
    data = refreshed.json()
    token_2 = data["refresh_token"]
    assert token_2 != token_1
    assert data["access_token"]

    # New access token works on protected endpoint.
    me_projects = client.get(
        "/projects/",
        headers={"Authorization": f"Bearer {data['access_token']}"},
    )
    assert me_projects.status_code == 200

    db_session.expire_all()
    rows = db_session.query(models.RefreshToken).order_by(models.RefreshToken.id).all()
    assert len(rows) == 2
    assert rows[0].revoked_at is not None
    assert rows[0].replaced_by_id == rows[1].id
    assert rows[1].revoked_at is None


def test_refresh_token_reuse_rejected_and_revokes_active_tokens(client):
    client.post(
        "/auth/register",
        json={"username": "reuse", "email": "reuse@example.com", "password": "pw123"},
    )
    token_1 = client.post(
        "/auth/login",
        data={"username": "reuse", "password": "pw123"},
    ).json()["refresh_token"]

    rot = client.post("/auth/refresh", json={"refresh_token": token_1})
    assert rot.status_code == 200
    token_2 = rot.json()["refresh_token"]

    # Reusing rotated token_1 is rejected AND invalidates token_2.
    reused = client.post("/auth/refresh", json={"refresh_token": token_1})
    assert reused.status_code == 401
    assert "reuse" in reused.json()["detail"].lower()

    after_reuse = client.post("/auth/refresh", json={"refresh_token": token_2})
    assert after_reuse.status_code == 401


def test_expired_refresh_and_access_tokens_rejected(client, db_session):
    client.post(
        "/auth/register",
        json={"username": "expuser", "email": "exp@example.com", "password": "pw123"},
    )
    refresh_token = client.post(
        "/auth/login",
        data={"username": "expuser", "password": "pw123"},
    ).json()["refresh_token"]

    row = db_session.query(models.RefreshToken).one()
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=1)
    db_session.commit()

    exp_refresh = client.post("/auth/refresh", json={"refresh_token": refresh_token})
    assert exp_refresh.status_code == 401
    assert "expired" in exp_refresh.json()["detail"].lower()

    invalid_refresh = client.post("/auth/refresh", json={"refresh_token": "does-not-exist"})
    assert invalid_refresh.status_code == 401

    expired_jwt = jwt.encode(
        {
            "sub": "expuser",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    res = client.get(
        "/projects/",
        headers={"Authorization": f"Bearer {expired_jwt}"},
    )
    assert res.status_code == 401


def test_logout_revokes_refresh_token(client):
    client.post(
        "/auth/register",
        json={"username": "outuser", "email": "out@example.com", "password": "pw123"},
    )
    refresh_token = client.post(
        "/auth/login",
        data={"username": "outuser", "password": "pw123"},
    ).json()["refresh_token"]

    out_res = client.post("/auth/logout", json={"refresh_token": refresh_token})
    assert out_res.status_code == 200
    assert out_res.json() == {"message": "Logged out"}

    after_logout = client.post("/auth/refresh", json={"refresh_token": refresh_token})
    assert after_logout.status_code == 401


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


def test_normalize_database_url_schemes():
    assert (
        normalize_database_url("postgres://user:pw@host:5432/db")
        == "postgresql+psycopg://user:pw@host:5432/db"
    )
    assert (
        normalize_database_url("postgresql://user:pw@host:5432/db")
        == "postgresql+psycopg://user:pw@host:5432/db"
    )
    assert normalize_database_url("sqlite:///./devboard.db") == "sqlite:///./devboard.db"


def test_seed_demo_data_is_idempotent(db_engine, db_session, monkeypatch):
    from sqlalchemy.orm import sessionmaker

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)

    seed_script.seed_demo_data()
    seed_script.seed_demo_data()

    users = db_session.query(models.User).filter_by(email="demo@devboard.app").all()
    assert len(users) == 1
    assert db_session.query(models.Project).filter_by(owner_id=users[0].id).count() == 3
    assert db_session.query(models.Task).count() == 25
    assert db_session.query(models.Activity).count() > 60
