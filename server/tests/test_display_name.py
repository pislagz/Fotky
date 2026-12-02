"""#555: optional display name. The username stays the login identifier."""

from __future__ import annotations

from fastapi.testclient import TestClient

from photos_viewer import session_auth
from photos_viewer.main import create_app
from tests.test_admin_panel import _admin_client, _non_admin_client
from tests.test_family_login import _app
from tests.test_library_assets import _create_user


def test_self_set_clear_and_validate(tmp_path):
    conn, client = _non_admin_client(tmp_path)
    try:
        assert client.get("/api/me").json()["display_name"] is None
        r = client.put("/api/me/display-name", json={"display_name": "  Bob   B  "})
        assert r.status_code == 204, r.text
        me = client.get("/api/me").json()
        assert me["display_name"] == "Bob B"
        assert me["username"] == "bob"
        assert (
            client.put(
                "/api/me/display-name", json={"display_name": "x" * 65}
            ).status_code
            == 422
        )
        assert (
            client.put(
                "/api/me/display-name", json={"display_name": "a\x00b"}
            ).status_code
            == 422
        )
        assert client.get("/api/me").json()["display_name"] == "Bob B"
        assert (
            client.put("/api/me/display-name", json={"display_name": ""}).status_code
            == 204
        )
        assert client.get("/api/me").json()["display_name"] is None
    finally:
        conn.close()


def test_display_name_requires_session(tmp_path):
    app = create_app()
    from photos_viewer import app_db

    conn = app_db.connect(tmp_path)
    app.dependency_overrides[session_auth.get_db] = lambda: conn
    client = TestClient(app, base_url="https://testserver")
    try:
        r = client.put("/api/me/display-name", json={"display_name": "x"})
        assert r.status_code == 401
    finally:
        conn.close()


def test_admin_sets_and_clears_for_any_user(tmp_path):
    conn, client = _admin_client(tmp_path)
    try:
        _create_user(conn, "carol")
        r = client.patch("/api/admin/users/carol", json={"display_name": "Carol C"})
        assert r.status_code == 200, r.text
        assert r.json()["display_name"] == "Carol C"
        assert r.json()["username"] == "carol"
        listed = {u["username"]: u for u in client.get("/api/admin/users").json()}
        assert listed["carol"]["display_name"] == "Carol C"
        # Other fields leave it alone.
        r = client.patch("/api/admin/users/carol", json={"disabled": False})
        assert r.json()["display_name"] == "Carol C"
        assert (
            client.patch(
                "/api/admin/users/carol", json={"display_name": "x" * 65}
            ).status_code
            == 422
        )
        r = client.patch("/api/admin/users/carol", json={"display_name": ""})
        assert r.json()["display_name"] is None
    finally:
        conn.close()


def test_non_admin_cannot_edit_others(tmp_path):
    conn, client = _non_admin_client(tmp_path)
    try:
        _create_user(conn, "carol")
        r = client.patch("/api/admin/users/carol", json={"display_name": "Hax"})
        assert r.status_code == 403
        row = conn.execute(
            "SELECT display_name FROM users WHERE username='carol'"
        ).fetchone()
        assert row["display_name"] is None
    finally:
        conn.close()


def test_profile_picker_prefers_display_name(tmp_path):
    conn, client = _app(tmp_path)
    try:
        ann = _create_user(conn, "ann")
        _create_user(conn, "kid")
        conn.execute("UPDATE users SET display_name = 'Annie' WHERE id = ?", (ann,))
        conn.commit()
        profiles = client.get("/api/auth/profiles").json()["profiles"]
        assert [p["display_name"] for p in profiles] == ["Annie", "kid"]
    finally:
        conn.close()
