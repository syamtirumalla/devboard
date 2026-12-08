import logging
import os
import subprocess
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from jose import jwt
from starlette.websockets import WebSocketDisconnect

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
    root_res = client.get("/", headers={"X-Request-ID": "req-root-1"})
    assert root_res.status_code == 200
    assert root_res.json() == {"message": "DevBoard API is running"}
    assert root_res.headers.get("x-request-id") == "req-root-1"

    health_res = client.get("/health")
    assert health_res.status_code == 200
    assert health_res.json() == {"status": "ok", "database": "ok"}
    assert health_res.headers.get("x-request-id")


def test_health_returns_503_when_database_fails(client):
    from database import get_db
    from main import app

    class BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise RuntimeError("db down")

    prev = app.dependency_overrides[get_db]
    app.dependency_overrides[get_db] = lambda: BrokenSession()
    try:
        res = client.get("/health")
        assert res.status_code == 503
        body = res.json()
        assert body["code"] == "service_unavailable"
        assert body["detail"] == "Database unavailable"
        assert body["request_id"]
    finally:
        app.dependency_overrides[get_db] = prev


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
    row.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db_session.commit()

    exp_refresh = client.post("/auth/refresh", json={"refresh_token": refresh_token})
    assert exp_refresh.status_code == 401
    assert "expired" in exp_refresh.json()["detail"].lower()

    invalid_refresh = client.post("/auth/refresh", json={"refresh_token": "does-not-exist"})
    assert invalid_refresh.status_code == 401

    expired_jwt = jwt.encode(
        {
            "sub": "expuser",
            "exp": datetime.now(UTC) - timedelta(minutes=1),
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
        {"exp": datetime.now(UTC) + timedelta(minutes=5)},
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
            "exp": datetime.now(UTC) + timedelta(minutes=5),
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
        created_at=datetime.now(UTC) - timedelta(days=400),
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
    assert db_session.query(models.ProjectMember).filter_by(user_id=users[0].id, role="owner").count() == 3
    assert db_session.query(models.Task).count() == 25
    assert db_session.query(models.Activity).count() > 60


def test_owner_membership_created_automatically_and_member_management(
    client, make_user_headers
):
    owner_hdr = make_user_headers("owner", "owner@example.com")
    bob_hdr = make_user_headers("bob", "bob@example.com")

    proj = client.post("/projects/", params={"title": "Team Board"}, headers=owner_hdr).json()
    pid = proj["id"]

    members = client.get(f"/projects/{pid}/members", headers=owner_hdr).json()
    assert len(members) == 1
    assert members[0]["username"] == "owner"
    assert members[0]["role"] == "owner"
    owner_id = members[0]["user_id"]

    # Invite unknown email -> 404
    missing = client.post(
        f"/projects/{pid}/members",
        json={"email": "nobody@example.com", "role": "viewer"},
        headers=owner_hdr,
    )
    assert missing.status_code == 404

    # Invite bob as viewer -> 201
    inv = client.post(
        f"/projects/{pid}/members",
        json={"email": "bob@example.com", "role": "viewer"},
        headers=owner_hdr,
    )
    assert inv.status_code == 201
    bob_id = inv.json()["user_id"]
    assert inv.json()["role"] == "viewer"

    # Duplicate invite -> 400
    dup = client.post(
        f"/projects/{pid}/members",
        json={"email": "bob@example.com", "role": "member"},
        headers=owner_hdr,
    )
    assert dup.status_code == 400

    # Last owner cannot be demoted or removed -> 400
    assert (
        client.patch(
            f"/projects/{pid}/members/{owner_id}",
            json={"role": "member"},
            headers=owner_hdr,
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/projects/{pid}/members/{owner_id}", headers=owner_hdr
        ).status_code
        == 400
    )

    # Promote bob to member
    promo = client.patch(
        f"/projects/{pid}/members/{bob_id}",
        json={"role": "member"},
        headers=owner_hdr,
    )
    assert promo.status_code == 200
    assert promo.json()["role"] == "member"

    # Remove bob -> bob loses access (404)
    rem = client.delete(f"/projects/{pid}/members/{bob_id}", headers=owner_hdr)
    assert rem.status_code == 200
    assert client.get(f"/projects/{pid}", headers=bob_hdr).status_code == 404
    assert (
        client.patch(
            f"/projects/{pid}/members/{bob_id}",
            json={"role": "viewer"},
            headers=owner_hdr,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/projects/{pid}/members/{bob_id}", headers=owner_hdr
        ).status_code
        == 404
    )


def test_viewer_cannot_write_and_member_cannot_change_roles(client, make_user_headers):
    owner_hdr = make_user_headers("owner", "owner@example.com")
    member_hdr = make_user_headers("member", "member@example.com")
    viewer_hdr = make_user_headers("viewer", "viewer@example.com")

    pid = client.post(
        "/projects/", params={"title": "Shared Board"}, headers=owner_hdr
    ).json()["id"]
    task_id = client.post(
        f"/tasks/{pid}/tasks", params={"title": "Seeded Task"}, headers=owner_hdr
    ).json()["id"]

    client.post(
        f"/projects/{pid}/members",
        json={"email": "member@example.com", "role": "member"},
        headers=owner_hdr,
    )
    client.post(
        f"/projects/{pid}/members",
        json={"email": "viewer@example.com", "role": "viewer"},
        headers=owner_hdr,
    )

    # Viewer can read projects, tasks, activity, heatmap
    assert client.get(f"/projects/{pid}", headers=viewer_hdr).status_code == 200
    assert len(client.get(f"/tasks/{pid}/tasks", headers=viewer_hdr).json()) == 1
    assert len(client.get("/activity/", headers=viewer_hdr).json()) == 1
    assert client.get("/activity/heatmap", headers=viewer_hdr).json()["total"] == 1

    # Viewer cannot write anything (403)
    assert (
        client.put(
            f"/projects/{pid}", params={"title": "No"}, headers=viewer_hdr
        ).status_code
        == 403
    )
    assert client.delete(f"/projects/{pid}", headers=viewer_hdr).status_code == 403
    assert (
        client.post(
            f"/tasks/{pid}/tasks", params={"title": "No"}, headers=viewer_hdr
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/tasks/{pid}/tasks/{task_id}",
            params={"title": "No", "status": "done"},
            headers=viewer_hdr,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/tasks/{pid}/tasks/{task_id}", headers=viewer_hdr
        ).status_code
        == 403
    )

    # Member can create/move tasks, and Activity.user_id records who did it
    m_task = client.post(
        f"/tasks/{pid}/tasks", params={"title": "Member Task"}, headers=member_hdr
    )
    assert m_task.status_code == 200
    acts = client.get("/activity/", headers=owner_hdr).json()
    assert acts[0]["task_title"] == "Member Task"
    assert acts[0]["user_id"] is not None
    assert acts[0]["user_id"] != acts[1]["user_id"]

    # Member cannot change roles, invite, remove members, or edit/delete project (403)
    members = client.get(f"/projects/{pid}/members", headers=member_hdr).json()
    viewer_id = [m["user_id"] for m in members if m["role"] == "viewer"][0]
    assert (
        client.patch(
            f"/projects/{pid}/members/{viewer_id}",
            json={"role": "member"},
            headers=member_hdr,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/projects/{pid}/members",
            json={"email": "other@example.com", "role": "viewer"},
            headers=member_hdr,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/projects/{pid}/members/{viewer_id}", headers=member_hdr
        ).status_code
        == 403
    )
    assert (
        client.put(
            f"/projects/{pid}", params={"title": "No"}, headers=member_hdr
        ).status_code
        == 403
    )


def test_pagination_filtering_and_error_envelope(client, make_user_headers):
    headers = make_user_headers("paguser", "pag@example.com")

    for title in ("Alpha Board", "Beta Board", "Gamma Board"):
        res = client.post(
            "/projects/", params={"title": title, "description": f"{title} desc"}, headers=headers
        )
        assert res.status_code == 200

    # Project pagination & search
    p_page = client.get("/projects/", params={"limit": 2, "offset": 1}, headers=headers)
    assert p_page.status_code == 200
    assert p_page.headers["x-total-count"] == "3"
    assert [p["title"] for p in p_page.json()] == ["Beta Board", "Gamma Board"]

    p_search = client.get("/projects/", params={"search": "beta"}, headers=headers)
    assert p_search.status_code == 200
    assert [p["title"] for p in p_search.json()] == ["Beta Board"]

    pid = p_search.json()[0]["id"]
    t1 = client.post(
        f"/tasks/{pid}/tasks",
        params={"title": "Fix login bug", "due_date": "2026-12-05T00:00:00Z"},
        headers=headers,
    ).json()["id"]
    t2 = client.post(
        f"/tasks/{pid}/tasks",
        params={"title": "Write docs", "due_date": "2026-12-15T00:00:00Z"},
        headers=headers,
    ).json()["id"]
    client.post(
        f"/tasks/{pid}/tasks",
        params={"title": "Deploy release", "due_date": "2026-12-25T00:00:00Z"},
        headers=headers,
    )
    client.put(
        f"/tasks/{pid}/tasks/{t2}",
        params={"title": "Write docs", "status": "done"},
        headers=headers,
    )

    # Task pagination boundaries
    t_page = client.get(
        f"/tasks/{pid}/tasks", params={"limit": 2, "offset": 1}, headers=headers
    )
    assert t_page.status_code == 200
    assert t_page.headers["x-total-count"] == "3"
    assert len(t_page.json()) == 2

    # Filter by status, due range, and search
    assert len(
        client.get(f"/tasks/{pid}/tasks", params={"status": "done"}, headers=headers).json()
    ) == 1
    ranged = client.get(
        f"/tasks/{pid}/tasks",
        params={"due_from": "2026-12-04T00:00:00Z", "due_to": "2026-12-10T00:00:00Z"},
        headers=headers,
    ).json()
    assert [t["id"] for t in ranged] == [t1]
    searched = client.get(
        f"/tasks/{pid}/tasks", params={"search": "docs"}, headers=headers
    ).json()
    assert [t["id"] for t in searched] == [t2]

    # Validation errors return consistent 422 envelope with request_id
    for bad_params in (
        {"limit": 0},
        {"limit": 101},
        {"offset": -1},
        {"status": "unknown"},
        {"due_from": "2026-12-20T00:00:00Z", "due_to": "2026-12-10T00:00:00Z"},
    ):
        bad = client.get(f"/tasks/{pid}/tasks", params=bad_params, headers=headers)
        assert bad.status_code == 422
        err_json = bad.json()
        assert err_json["code"] == "validation_error"
        assert "detail" in err_json
        assert err_json["request_id"]
        assert bad.headers.get("x-request-id") == err_json["request_id"]

    # 404 error envelope
    not_found = client.get("/projects/999999", headers=headers)
    assert not_found.status_code == 404
    assert not_found.json()["code"] == "http_404"
    assert not_found.json()["request_id"]


def test_websocket_rejects_unauthenticated_and_non_members(client, make_user_headers):
    owner_hdr = make_user_headers("wsowner", "wsowner@example.com")
    stranger_hdr = make_user_headers("wsstranger", "wsstranger@example.com")
    pid = client.post(
        "/projects/", params={"title": "WS Project"}, headers=owner_hdr
    ).json()["id"]

    # Missing / empty auth payload -> closed with 1008
    with pytest.raises(WebSocketDisconnect) as exc_missing:
        with client.websocket_connect(f"/ws/projects/{pid}") as ws:
            ws.send_json({"type": "auth", "token": ""})
            ws.receive_text()
    assert exc_missing.value.code == 1008

    # Invalid token in first message -> closed with 1008
    with pytest.raises(WebSocketDisconnect) as exc_invalid:
        with client.websocket_connect(f"/ws/projects/{pid}") as ws:
            ws.send_json({"type": "auth", "token": "invalid.jwt"})
            ws.receive_text()
    assert exc_invalid.value.code == 1008

    # Authenticated non-member via header -> closed with 1008
    stranger_token = stranger_hdr["Authorization"].split(" ", 1)[1]
    with pytest.raises(WebSocketDisconnect) as exc_stranger:
        with client.websocket_connect(
            f"/ws/projects/{pid}",
            headers={"Authorization": f"Bearer {stranger_token}"},
        ) as ws:
            ws.receive_text()
    assert exc_stranger.value.code == 1008

    # Legacy query string token alone is no longer accepted
    owner_token = owner_hdr["Authorization"].split(" ", 1)[1]
    with pytest.raises(WebSocketDisconnect) as exc_query:
        with client.websocket_connect(f"/ws/projects/{pid}?token={owner_token}") as ws:
            ws.send_text("not-json-auth")
            ws.receive_text()
    assert exc_query.value.code == 1008


def test_websocket_broadcasts_task_events_to_both_members(client, make_user_headers):
    owner_hdr = make_user_headers("wsalice", "wsalice@example.com")
    member_hdr = make_user_headers("wsbob", "wsbob@example.com")

    pid = client.post(
        "/projects/", params={"title": "Live Board"}, headers=owner_hdr
    ).json()["id"]
    client.post(
        f"/projects/{pid}/members",
        json={"email": "wsbob@example.com", "role": "member"},
        headers=owner_hdr,
    )

    alice_token = owner_hdr["Authorization"].split(" ", 1)[1]
    bob_token = member_hdr["Authorization"].split(" ", 1)[1]

    with client.websocket_connect(f"/ws/projects/{pid}") as ws_a:
        ws_a.send_json({"type": "auth", "token": alice_token})
        assert ws_a.receive_json() == {"type": "auth_ok", "project_id": pid}

        with client.websocket_connect(
            f"/ws/projects/{pid}",
            headers={"Authorization": f"Bearer {bob_token}"},
        ) as ws_b:
            assert ws_b.receive_json() == {"type": "auth_ok", "project_id": pid}

            ws_a.send_text("ping")
            assert ws_a.receive_text() == "pong"

            # Create broadcasts to both
            created = client.post(
                f"/tasks/{pid}/tasks",
                params={"title": "Realtime Task"},
                headers=owner_hdr,
            ).json()
            ev_a = ws_a.receive_json()
            ev_b = ws_b.receive_json()
            assert ev_a["type"] == "task_created"
            assert ev_b["type"] == "task_created"
            assert ev_a["task"]["id"] == created["id"]
            assert ev_b["task"]["title"] == "Realtime Task"

            # Move broadcasts to both
            client.put(
                f"/tasks/{pid}/tasks/{created['id']}",
                params={"title": "Realtime Task", "status": "done"},
                headers=member_hdr,
            )
            upd_a = ws_a.receive_json()
            upd_b = ws_b.receive_json()
            assert upd_a["type"] == "task_updated"
            assert upd_b["type"] == "task_updated"
            assert upd_a["task"]["status"] == "done"
            assert upd_b["task"]["status"] == "done"

            # Delete broadcasts to both
            client.delete(
                f"/tasks/{pid}/tasks/{created['id']}",
                headers=owner_hdr,
            )
            del_a = ws_a.receive_json()
            del_b = ws_b.receive_json()
            assert del_a == {
                "type": "task_deleted",
                "project_id": pid,
                "task_id": created["id"],
            }
            assert del_b == del_a


def test_websocket_token_never_appears_in_logs(client, make_user_headers, caplog):
    owner_hdr = make_user_headers("wslogowner", "wslogowner@example.com")
    token = owner_hdr["Authorization"].split(" ", 1)[1]
    pid = client.post(
        "/projects/", params={"title": "Log Redaction Project"}, headers=owner_hdr
    ).json()["id"]

    with caplog.at_level(logging.INFO):
        with client.websocket_connect(f"/ws/projects/{pid}") as ws:
            ws.send_json({"type": "auth", "token": token})
            assert ws.receive_json() == {"type": "auth_ok", "project_id": pid}

        # Simulate uvicorn access log and app log carrying query/bearer tokens
        logging.getLogger("uvicorn.access").info(
            '127.0.0.1:12345 - "WebSocket /ws/projects/%d?token=%s" [accepted]',
            pid,
            token,
        )
        logging.getLogger("devboard.api").info(
            "request path=/ws/projects/%d?token=%s auth=Bearer %s",
            pid,
            token,
            token,
        )

    assert token not in caplog.text
    assert "[REDACTED]" in caplog.text


def test_token_masking_filter_preserves_uvicorn_access_args():
    from uvicorn.logging import AccessFormatter

    from main import TokenMaskingFilter

    log_filter = TokenMaskingFilter()
    raw_token = "abc_secret_jwt_payload"
    record = logging.LogRecord(
        name="uvicorn.access",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg='%s - "%s %s HTTP/%s" %d',
        args=("127.0.0.1:54321", "GET", f"/ws/projects/1?token={raw_token}", "1.1", 101),
        exc_info=None,
    )

    assert log_filter.filter(record) is True
    assert isinstance(record.args, tuple)
    assert len(record.args) == 5

    formatter = AccessFormatter(
        fmt='%(client_addr)s - "%(request_line)s" %(status_code)s',
        use_colors=False,
    )
    formatted = formatter.format(record)
    assert "[REDACTED]" in formatted
    assert raw_token not in formatted

    # Verify plain messages without args and dict-based args are masked cleanly too
    plain_record = logging.LogRecord(
        name="devboard.api",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="WS /ws/projects/1?token=plain_secret %%done",
        args=(),
        exc_info=None,
    )
    log_filter.filter(plain_record)
    assert "plain_secret" not in plain_record.msg
    assert "[REDACTED]" in plain_record.msg

    dict_record = logging.LogRecord(
        name="devboard.api",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="path=%(path)s?token=inline_secret &token=%(tok)s %%",
        args={"path": "/ws/projects/1?token=dict_secret", "tok": "bare_secret"},
        exc_info=None,
    )
    log_filter.filter(dict_record)
    assert isinstance(dict_record.args, dict)
    assert "inline_secret" not in dict_record.msg
    assert dict_record.args["path"] == "/ws/projects/1?token=[REDACTED]"
    assert dict_record.args["tok"] == "[REDACTED]"


def test_demo_mode_disabled_refuses_demo_login(client, db_engine, monkeypatch):
    from sqlalchemy.orm import sessionmaker

    assert settings.DEMO_MODE is False
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)
    seed_script.seed_demo_data()

    res = client.post("/auth/demo")
    assert res.status_code == 403
    assert "disabled" in res.json()["detail"].lower()


def test_auth_me_and_demo_login(client, db_engine, monkeypatch):
    from sqlalchemy.orm import sessionmaker

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)
    seed_script.seed_demo_data()
    monkeypatch.setattr(settings, "DEMO_MODE", True)

    # Even if a client sends extra user identifiers, only demo@devboard.app gets a token
    demo_res = client.post(
        "/auth/demo",
        params={"email": "victim@example.com"},
        json={"username": "admin"},
    )
    assert demo_res.status_code == 200
    demo_tokens = demo_res.json()
    assert demo_tokens["access_token"]
    assert demo_tokens["refresh_token"]

    me_res = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {demo_tokens['access_token']}"},
    )
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "demo@devboard.app"

    projects = client.get(
        "/projects/",
        headers={"Authorization": f"Bearer {demo_tokens['access_token']}"},
    ).json()
    assert len(projects) == 3
    assert all(p["task_count"] > 0 for p in projects)
    assert any(p["done_task_count"] > 0 for p in projects)
    assert any(p["overdue_task_count"] > 0 for p in projects)
    assert all(len(p["members"]) == 1 for p in projects)


def test_demo_login_rate_limit_429(client, db_engine, monkeypatch):
    from sqlalchemy.orm import sessionmaker

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)
    seed_script.seed_demo_data()
    monkeypatch.setattr(settings, "DEMO_MODE", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_DEMO", "2/minute")

    ip_headers = {"X-Forwarded-For": "203.0.113.55"}
    assert client.post("/auth/demo", headers=ip_headers).status_code == 200
    assert client.post("/auth/demo", headers=ip_headers).status_code == 200
    r3 = client.post("/auth/demo", headers=ip_headers)
    assert r3.status_code == 429


def test_demo_user_cannot_change_roles_remove_members_or_delete_others_data(
    client, db_engine, make_user_headers, monkeypatch
):
    from sqlalchemy.orm import sessionmaker

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)
    seed_script.seed_demo_data()
    monkeypatch.setattr(settings, "DEMO_MODE", True)

    demo_token = client.post("/auth/demo").json()["access_token"]
    demo_hdr = {"Authorization": f"Bearer {demo_token}"}

    # Give the demo project an additional invited member by creating a third user
    other_hdr = make_user_headers("demotarget", "demotarget@example.com")
    other_id = client.get("/auth/me", headers=other_hdr).json()["id"]

    # Check on a demo-owned project
    demo_projects = client.get("/projects/", headers=demo_hdr).json()
    demo_pid = demo_projects[0]["id"]
    invite_res = client.post(
        f"/projects/{demo_pid}/members",
        json={"email": "demotarget@example.com", "role": "member"},
        headers=demo_hdr,
    )
    assert invite_res.status_code == 201

    role_res = client.patch(
        f"/projects/{demo_pid}/members/{other_id}",
        json={"role": "viewer"},
        headers=demo_hdr,
    )
    assert role_res.status_code == 403

    remove_res = client.delete(
        f"/projects/{demo_pid}/members/{other_id}",
        headers=demo_hdr,
    )
    assert remove_res.status_code == 403

    demo_me = client.get("/auth/me", headers=demo_hdr).json()
    demo_id = demo_me["id"]

    # Even if another user grants demo@devboard.app owner access to their project,
    # demo cannot delete that user's tasks or project.
    other_pid = client.post(
        "/projects/", params={"title": "Other User Project"}, headers=other_hdr
    ).json()["id"]
    other_task_id = client.post(
        f"/tasks/{other_pid}/tasks",
        params={"title": "Protected Task"},
        headers=other_hdr,
    ).json()["id"]
    assert (
        client.post(
            f"/projects/{other_pid}/members",
            json={"email": "demo@devboard.app", "role": "member"},
            headers=other_hdr,
        ).status_code
        == 201
    )
    assert (
        client.patch(
            f"/projects/{other_pid}/members/{demo_id}",
            json={"role": "owner"},
            headers=other_hdr,
        ).status_code
        == 200
    )

    del_task = client.delete(
        f"/tasks/{other_pid}/tasks/{other_task_id}",
        headers=demo_hdr,
    )
    assert del_task.status_code == 403

    del_proj = client.delete(f"/projects/{other_pid}", headers=demo_hdr)
    assert del_proj.status_code == 403


def test_seed_on_start_flag(db_engine, db_session, monkeypatch):
    from sqlalchemy.orm import sessionmaker

    assert settings.SEED_ON_START is False

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    monkeypatch.setattr(seed_script, "SessionLocal", TestingSession)

    # Default SEED_ON_START=False -> --on-start skips seeding
    assert seed_script.seed_if_enabled() is False
    seed_script.main(["--on-start"])
    assert (
        db_session.query(models.User)
        .filter(models.User.email == seed_script.DEMO_EMAIL)
        .first()
        is None
    )

    # SEED_ON_START=True -> --on-start seeds idempotently
    monkeypatch.setattr(settings, "SEED_ON_START", True)
    assert seed_script.seed_if_enabled() is True
    assert (
        db_session.query(models.User)
        .filter(models.User.email == seed_script.DEMO_EMAIL)
        .first()
        is not None
    )
    assert db_session.query(models.Project).count() == 3

    # Re-running remains idempotent
    seed_script.main(["--on-start"])
    assert db_session.query(models.Project).count() == 3

    # Dockerfile runs migrations -> conditional seed -> uvicorn in order
    dockerfile = (BACKEND_DIR / "Dockerfile").read_text(encoding="utf-8")
    mig_idx = dockerfile.index("alembic upgrade head")
    seed_idx = dockerfile.index("python scripts/seed.py --on-start")
    uvicorn_idx = dockerfile.index("uvicorn main:app")
    assert mig_idx < seed_idx < uvicorn_idx


def test_refuses_sqlite_when_render_env_is_set(monkeypatch):
    from pydantic import ValidationError

    from config import Settings

    valid_secret = "a-sufficiently-long-secret-key-for-testing-32chars"

    # Subprocess startup with RENDER=true and default/explicit SQLite URL refuses to start
    proc = _import_main_in_subprocess(
        {
            "SECRET_KEY": valid_secret,
            "RENDER": "true",
            "DATABASE_URL": "sqlite:///./devboard.db",
        }
    )
    assert proc.returncode != 0
    assert "SQLite" in proc.stderr
    assert "Render" in proc.stderr

    # Direct Settings instantiation fails with SQLite when RENDER is set
    monkeypatch.setenv("RENDER", "true")
    with pytest.raises(ValidationError, match="SQLite"):
        Settings(
            _env_file=None,
            SECRET_KEY=valid_secret,
            DATABASE_URL="sqlite:///./devboard.db",
        )

    # PostgreSQL URL is accepted even when RENDER=true
    pg_settings = Settings(
        _env_file=None,
        SECRET_KEY=valid_secret,
        DATABASE_URL="postgresql+psycopg://user:pass@host:5432/devboard",
    )
    assert pg_settings.DATABASE_URL.startswith("postgresql")
