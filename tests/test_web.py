# اختبارات لوحة المطوّر ودخولها داخل تطبيق FastAPI الواحد.
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.shared.auth import demo_session
from backend.shared.settings import Settings

HOST = "127.0.0.1:8766"
JSON = {"Origin": f"http://{HOST}", "Content-Type": "application/json"}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    salt = "00" * 8
    digest = demo_session.pbkdf2_hmac("sha256", b"pw-dev", salt.encode(), 600000).hex()
    monkeypatch.setattr(demo_session, "ACCOUNTS", {"developer": (salt, digest)})
    app = create_app(Settings(api_token="tok", policy_path=str(Path(__file__).parents[1] / "config" / "policy.yaml")), tmp_path)
    return TestClient(app, base_url=f"http://{HOST}")


def login(c, role="developer", password="pw-dev"):
    return c.post("/api/login", json={"role": role, "password": password}, headers=JSON)


def test_dashboard_assets_are_served_only_from_the_whitelist(client):
    assert client.get("/").status_code == 200 and client.get("/developer.js").status_code == 200
    assert client.get("/pyproject.toml").status_code == 404 and client.get("/.env").status_code == 404


def test_requests_from_other_hosts_are_refused(client):
    assert client.get("/", headers={"Host": "evil.example"}).status_code == 403


def test_login_sets_a_server_side_session_and_wrong_password_is_refused(client):
    assert login(client, password="nope").status_code == 401
    assert client.get("/api/session").json() == {"role": None}
    assert login(client).status_code == 204
    assert client.get("/api/session").json() == {"role": "developer"}
    assert client.post("/api/logout", headers=JSON).status_code == 204
    assert client.get("/api/session").json() == {"role": None}


def test_login_rejects_cross_site_and_bad_payloads(client):
    assert client.post("/api/login", json={"role": "developer", "password": "pw-dev"}, headers={"Origin": "http://evil.example"}).status_code == 403
    assert client.post("/api/login", content=b"x" * 2000, headers=JSON).status_code == 400
    assert client.post("/api/login", content=b"[1]", headers=JSON).status_code == 400
    assert client.post("/api/login", content=b"{}", headers={"Origin": JSON["Origin"], "Content-Type": "text/plain"}).status_code == 400


def test_demo_data_needs_a_session_that_matches_the_requested_role(client):
    assert client.get("/developer-data.js?role=developer").status_code == 403
    login(client)
    assert client.get("/developer-data.js?role=developer").status_code == 200
    assert client.get("/developer-data.js?role=security").status_code == 403


def test_one_role_check_covers_both_the_api_token_and_the_dashboard_session(client):
    assert client.post("/security/r1/approve").status_code == 401  # بدون دخول
    login(client)  # جلسة مطوّر
    assert client.post("/security/r1/approve").status_code == 403  # السيرفر يقرر الدور من الجلسة: المطوّر ما يوافق أمنياً
    assert client.post("/security/r1/approve", headers={"Authorization": "Bearer tok"}).status_code != 401  # توكن النظام يمر من فحص الدور


def test_a_slow_login_does_not_block_other_users(monkeypatch):
    import threading
    import time

    real = demo_session.pbkdf2_hmac
    monkeypatch.setattr(demo_session, "pbkdf2_hmac", lambda *a, **k: (time.sleep(0.5), real(*a, **k))[1])
    started = threading.Thread(target=lambda: demo_session.login("developer", "x", ""))
    started.start()
    time.sleep(0.1)  # الدخول الأول يحسب البصمة الآن
    t0 = time.monotonic()
    demo_session.session_role("any-token")  # مستخدم ثاني يفتح صفحة
    assert time.monotonic() - t0 < 0.2
    started.join()
