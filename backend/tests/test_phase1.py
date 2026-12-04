import asyncio
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import timezone
from pathlib import Path
from urllib.parse import urlencode

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


async def _asgi_request(
    app,
    method: str,
    path: str,
    *,
    query: dict | None = None,
    headers: dict[str, str] | None = None,
    body: bytes = b"",
) -> tuple[int, dict[str, str], bytes]:
    """Invoke an ASGI app directly in-process without external HTTP clients."""
    raw_headers = []
    for k, v in (headers or {}).items():
        raw_headers.append((k.lower().encode("latin-1"), v.encode("latin-1")))
    if body and not any(k == b"content-length" for k, _ in raw_headers):
        raw_headers.append((b"content-length", str(len(body)).encode("latin-1")))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": urlencode(query or {}).encode("ascii"),
        "headers": raw_headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    sent_body = False
    status_code = 500
    resp_headers: dict[str, str] = {}
    resp_chunks: list[bytes] = []

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
            resp_headers.update(
                {
                    k.decode("latin-1").lower(): v.decode("latin-1")
                    for k, v in message.get("headers", [])
                }
            )
        elif message["type"] == "http.response.body":
            resp_chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, resp_headers, b"".join(resp_chunks)


def request(app, method: str, path: str, **kwargs):
    return asyncio.run(_asgi_request(app, method, path, **kwargs))


class StartupConfigTests(unittest.TestCase):
    def _import_in_subprocess(self, env_overrides: dict[str, str | None]):
        env = os.environ.copy()
        for key in (
            "SECRET_KEY",
            "ALGORITHM",
            "ACCESS_TOKEN_EXPIRE_MINUTES",
            "DATABASE_URL",
            "CORS_ORIGINS",
        ):
            env.pop(key, None)
        for key, val in env_overrides.items():
            if val is None:
                env.pop(key, None)
            else:
                env[key] = val

        with tempfile.TemporaryDirectory() as tmpdir:
            # Run from an empty temp dir so any local backend/.env is not picked up.
            return subprocess.run(
                [sys.executable, "-c", "import main"],
                cwd=tmpdir,
                env={**env, "PYTHONPATH": str(BACKEND_DIR)},
                capture_output=True,
                text=True,
                check=False,
            )

    def test_refuses_to_start_without_secret_key(self):
        proc = self._import_in_subprocess({})
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("SECRET_KEY", proc.stderr)

    def test_refuses_to_start_with_blank_secret_key(self):
        proc = self._import_in_subprocess({"SECRET_KEY": "   "})
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn("SECRET_KEY", proc.stderr)


class ApiAndSecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._tmpdir = tempfile.TemporaryDirectory()
        db_path = Path(cls._tmpdir.name) / "test.db"
        os.environ["SECRET_KEY"] = "test-secret-key-for-phase-1"
        os.environ["ALGORITHM"] = "HS256"
        os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "15"
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
        os.environ["CORS_ORIGINS"] = "https://app.example.com,http://localhost:5173"

        import main

        cls.app = main.app

    @classmethod
    def tearDownClass(cls):
        from database import engine

        engine.dispose()
        cls._tmpdir.cleanup()

    def _register(self, username: str, email: str, password: str = "secret123"):
        payload = json.dumps(
            {"username": username, "email": email, "password": password}
        ).encode("utf-8")
        return request(
            self.app,
            "POST",
            "/auth/register",
            headers={"content-type": "application/json"},
            body=payload,
        )

    def _login(self, username: str, password: str = "secret123") -> str:
        body = urlencode({"username": username, "password": password}).encode("utf-8")
        status, _, data = request(
            self.app,
            "POST",
            "/auth/login",
            headers={"content-type": "application/x-www-form-urlencoded"},
            body=body,
        )
        self.assertEqual(status, 200, data.decode())
        return json.loads(data)["access_token"]

    def test_cors_origins_from_env(self):
        status, headers, _ = request(
            self.app,
            "OPTIONS",
            "/health",
            headers={
                "origin": "https://app.example.com",
                "access-control-request-method": "GET",
            },
        )
        self.assertEqual(status, 200)
        self.assertEqual(
            headers.get("access-control-allow-origin"), "https://app.example.com"
        )

        _, blocked_headers, _ = request(
            self.app,
            "GET",
            "/health",
            headers={"origin": "https://evil.example.com"},
        )
        self.assertNotIn("access-control-allow-origin", blocked_headers)

    def test_timezone_aware_utc_now(self):
        import models

        now = models.utc_now()
        self.assertIsNotNone(now.tzinfo)
        self.assertEqual(now.tzinfo, timezone.utc)

    def test_all_15_endpoints_and_ownership(self):
        # 1. GET /
        status, _, body = request(self.app, "GET", "/")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"message": "DevBoard API is running"})

        # 2. GET /health
        status, _, body = request(self.app, "GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), {"status": "ok"})

        # 3. POST /auth/register & 4. POST /auth/login
        status, _, body = self._register("alice", "alice@example.com")
        self.assertEqual(status, 200, body.decode())
        status, _, body = self._register("bob", "bob@example.com")
        self.assertEqual(status, 200, body.decode())

        alice_token = self._login("alice")
        bob_token = self._login("bob")
        alice_hdr = {"authorization": f"Bearer {alice_token}"}
        bob_hdr = {"authorization": f"Bearer {bob_token}"}

        # Unauthenticated & invalid token rejected
        status, _, _ = request(self.app, "GET", "/projects/")
        self.assertEqual(status, 401)
        status, _, _ = request(
            self.app,
            "GET",
            "/projects/",
            headers={"authorization": "Bearer invalid.jwt.token"},
        )
        self.assertEqual(status, 401)

        # 5. POST /projects/
        status, _, body = request(
            self.app,
            "POST",
            "/projects/",
            query={"title": "Alice Alpha", "description": "First"},
            headers=alice_hdr,
        )
        self.assertEqual(status, 200, body.decode())
        project_id = json.loads(body)["id"]

        # 6. GET /projects/
        status, _, body = request(self.app, "GET", "/projects/", headers=alice_hdr)
        self.assertEqual(status, 200)
        self.assertEqual(len(json.loads(body)), 1)

        status, _, body = request(self.app, "GET", "/projects/", headers=bob_hdr)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [])

        # 7. GET /projects/{project_id} + ownership
        status, _, _ = request(
            self.app, "GET", f"/projects/{project_id}", headers=alice_hdr
        )
        self.assertEqual(status, 200)
        status, _, _ = request(
            self.app, "GET", f"/projects/{project_id}", headers=bob_hdr
        )
        self.assertEqual(status, 404)

        # 8. PUT /projects/{project_id} + ownership
        status, _, _ = request(
            self.app,
            "PUT",
            f"/projects/{project_id}",
            query={"title": "Hijacked", "description": "Nope"},
            headers=bob_hdr,
        )
        self.assertEqual(status, 404)

        status, _, body = request(
            self.app,
            "PUT",
            f"/projects/{project_id}",
            query={"title": "Alice Beta", "description": "Updated"},
            headers=alice_hdr,
        )
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["title"], "Alice Beta")

        # 10. POST /tasks/{project_id}/tasks + ownership
        status, _, _ = request(
            self.app,
            "POST",
            f"/tasks/{project_id}/tasks",
            query={"title": "Bob Task"},
            headers=bob_hdr,
        )
        self.assertEqual(status, 404)

        status, _, body = request(
            self.app,
            "POST",
            f"/tasks/{project_id}/tasks",
            query={"title": "Setup CI", "due_date": "2026-12-31"},
            headers=alice_hdr,
        )
        self.assertEqual(status, 200, body.decode())
        created_task = json.loads(body)
        self.assertIn("id", created_task)
        self.assertEqual(created_task["title"], "Setup CI")
        self.assertEqual(created_task["status"], "todo")
        task_id = created_task["id"]

        # 11. GET /tasks/{project_id}/tasks + ownership
        status, _, body = request(
            self.app, "GET", f"/tasks/{project_id}/tasks", headers=alice_hdr
        )
        self.assertEqual(status, 200)
        tasks_list = json.loads(body)
        self.assertEqual(len(tasks_list), 1)

        status, _, _ = request(
            self.app, "GET", f"/tasks/{project_id}/tasks", headers=bob_hdr
        )
        self.assertEqual(status, 404)

        # 12. PUT /tasks/{project_id}/tasks/{task_id} + ownership
        status, _, _ = request(
            self.app,
            "PUT",
            f"/tasks/{project_id}/tasks/{task_id}",
            query={"title": "Setup CI", "status": "done"},
            headers=bob_hdr,
        )
        self.assertEqual(status, 404)

        status, _, body = request(
            self.app,
            "PUT",
            f"/tasks/{project_id}/tasks/{task_id}",
            query={"title": "Setup CI", "status": "in_progress"},
            headers=alice_hdr,
        )
        self.assertEqual(status, 200)
        updated_task = json.loads(body)
        self.assertEqual(updated_task["id"], task_id)
        self.assertEqual(updated_task["title"], "Setup CI")
        self.assertEqual(updated_task["status"], "in_progress")

        # 14. GET /activity/ & 15. GET /activity/heatmap + ownership
        status, _, body = request(self.app, "GET", "/activity/", headers=alice_hdr)
        self.assertEqual(status, 200)
        self.assertEqual(len(json.loads(body)), 2)

        status, _, body = request(self.app, "GET", "/activity/", headers=bob_hdr)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body), [])

        status, _, body = request(
            self.app, "GET", "/activity/heatmap", headers=alice_hdr
        )
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["total"], 2)

        status, _, body = request(
            self.app, "GET", "/activity/heatmap", headers=bob_hdr
        )
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["total"], 0)

        # 13. DELETE /tasks/{project_id}/tasks/{task_id} + ownership
        status, _, _ = request(
            self.app, "DELETE", f"/tasks/{project_id}/tasks/{task_id}", headers=bob_hdr
        )
        self.assertEqual(status, 404)

        status, _, _ = request(
            self.app,
            "DELETE",
            f"/tasks/{project_id}/tasks/{task_id}",
            headers=alice_hdr,
        )
        self.assertEqual(status, 200)

        # 9. DELETE /projects/{project_id} + ownership
        status, _, _ = request(
            self.app, "DELETE", f"/projects/{project_id}", headers=bob_hdr
        )
        self.assertEqual(status, 404)

        status, _, _ = request(
            self.app, "DELETE", f"/projects/{project_id}", headers=alice_hdr
        )
        self.assertEqual(status, 200)


if __name__ == "__main__":
    unittest.main()
