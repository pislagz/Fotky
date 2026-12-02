"""#551: sessions store the User-Agent, and a user can rename their devices."""

import pytest
from fastapi.testclient import TestClient

from photos_viewer import app_db, session_auth
from photos_viewer.main import create_app

PASSWORD = "correct-horse-battery"
IPHONE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)


@pytest.fixture
def env(tmp_path):
    app = create_app()
    conn = app_db.connect(tmp_path)
    app.dependency_overrides[session_auth.get_db] = lambda: conn

    def make():
        return TestClient(app, base_url="https://testserver")

    admin = make()
    admin.post("/api/setup/admin", json={"username": "admin", "password": PASSWORD})
    yield make, conn
    conn.close()


def _login(client, username="admin", ua=IPHONE_UA):
    r = client.post(
        "/api/auth/login",
        json={"username": username, "password": PASSWORD},
        headers={"user-agent": ua},
    )
    assert r.status_code == 200
    return client


def test_login_stores_user_agent(env):
    make, conn = env
    _login(make())
    assert conn.execute("SELECT device FROM sessions").fetchone()["device"] == IPHONE_UA


def test_missing_user_agent_stays_empty(env):
    make, conn = env
    c = make()
    c.headers.pop("user-agent", None)
    c.post(
        "/api/auth/login",
        json={"username": "admin", "password": PASSWORD},
        headers={"user-agent": ""},
    )
    assert conn.execute("SELECT device FROM sessions").fetchone()["device"] is None


def test_rename_wins_and_clears(env):
    make, _ = env
    c = _login(make())
    [dev] = c.get("/api/me/devices").json()
    assert (
        dev["is_current"] and dev["device"] == IPHONE_UA and dev["device_name"] is None
    )
    r = c.put(f"/api/me/devices/{dev['id']}/name", json={"name": "  Pawel's iPhone "})
    assert r.status_code == 200 and r.json()["device_name"] == "Pawel's iPhone"
    assert c.get("/api/me/devices").json()[0]["device_name"] == "Pawel's iPhone"
    assert c.get("/api/admin/sessions").json()[0]["device_name"] == "Pawel's iPhone"
    r = c.put(f"/api/me/devices/{dev['id']}/name", json={"name": ""})
    assert r.json()["device_name"] is None


def test_name_too_long_is_422(env):
    make, _ = env
    c = _login(make())
    dev = c.get("/api/me/devices").json()[0]
    r = c.put(f"/api/me/devices/{dev['id']}/name", json={"name": "x" * 61})
    assert r.status_code == 422


def test_other_users_device_is_404(env):
    make, conn = env
    admin = _login(make())
    conn.execute(
        "INSERT INTO users (username, password_hash, role) VALUES ('b', ?, 'user')",
        (session_auth.hash_password(PASSWORD),),
    )
    conn.commit()
    other = _login(make(), "b")
    mine = admin.get("/api/me/devices").json()
    assert len(mine) == 1
    r = other.put(f"/api/me/devices/{mine[0]['id']}/name", json={"name": "hijack"})
    assert r.status_code == 404
    assert [d["id"] for d in other.get("/api/me/devices").json()] != [mine[0]["id"]]


def test_requires_login(env):
    make, _ = env
    c = make()
    assert c.get("/api/me/devices").status_code == 401
    assert c.put("/api/me/devices/x/name", json={"name": "a"}).status_code in (401, 403)
