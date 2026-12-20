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


@pytest.fixture()
def sessions(tmp_path, monkeypatch):
    salt = "00" * 8
    digest = demo_session.pbkdf2_hmac("sha256", b"pw", salt.encode(), 600000).hex()
    monkeypatch.setattr(demo_session, "ACCOUNTS", {"developer": (salt, digest)})
    demo_session.configure(tmp_path / "s.db")
    return tmp_path / "s.db"


def test_a_slow_login_does_not_block_other_users(sessions, monkeypatch):
    import threading
    import time

    real = demo_session.pbkdf2_hmac
    monkeypatch.setattr(demo_session, "pbkdf2_hmac", lambda *a, **k: (time.sleep(0.5), real(*a, **k))[1])
    started = threading.Thread(target=lambda: demo_session.login("developer", "pw", ""))
    started.start()
    time.sleep(0.1)  # الدخول الأول يحسب البصمة الآن
    t0 = time.monotonic()
    demo_session.session_role("any-token")  # مستخدم ثاني يفتح صفحة
    assert time.monotonic() - t0 < 0.2
    started.join()


def test_many_users_can_be_logged_in_at_the_same_time(sessions):
    tokens = [demo_session.login("developer", "pw", "") for _ in range(5)]
    assert len(set(tokens)) == 5 and all(demo_session.session_role(t) == "developer" for t in tokens)


def test_sessions_live_in_the_file_so_another_process_sees_them(sessions):
    token = demo_session.login("developer", "pw", "")
    demo_session.configure(sessions)  # مثل عملية جديدة تفتح نفس الملف
    assert demo_session.session_role(token) == "developer"


def test_the_raw_cookie_value_is_never_stored(sessions):
    token = demo_session.login("developer", "pw", "")
    assert token.encode() not in sessions.read_bytes()


def test_logging_in_again_replaces_the_previous_session(sessions):
    old = demo_session.login("developer", "pw", "")
    new = demo_session.login("developer", "pw", old)
    assert demo_session.session_role(old) is None and demo_session.session_role(new) == "developer"


def test_expired_session_is_gone(sessions, monkeypatch):
    token = demo_session.login("developer", "pw", "")
    real = demo_session.time
    monkeypatch.setattr(demo_session, "time", lambda: real() + demo_session.LIFETIME + 1)
    assert demo_session.session_role(token) is None


def test_ten_wrong_attempts_in_a_minute_lock_the_login(sessions):
    for _ in range(10):
        assert demo_session.login("developer", "bad", "") is None
    with pytest.raises(PermissionError):
        demo_session.login("developer", "pw", "")


def test_security_dashboard_files_are_served_and_the_security_list_needs_a_login(client):
    assert client.get("/security.html").status_code == 200 and client.get("/security.js").status_code == 200
    assert client.get("/security.css").status_code == 200
    assert client.get("/security").status_code == 401


def test_security_list_shows_one_summary_per_release(tmp_path):
    from backend.security.policy import Decision
    from backend.security.store import SecurityRecord
    from backend.shared.models import Finding
    from backend.shared.models.fingerprint import fingerprint

    app = create_app(Settings(api_token="tok", users="sec:security:tsec",
                              policy_path=str(Path(__file__).parents[1] / "config" / "policy.yaml")), tmp_path)
    fp = fingerprint("semgrep", "r", "a.py", "x")
    f = Finding(tool="semgrep", name="r", file="a.py", line=3, severity="high", original_severity="error",
                description="d", fingerprint=fp, raw_report={})
    app.state.security_service.store.save(SecurityRecord(
        release_id="r-1", commit="c" * 40, scanned_commit="c" * 40, findings=[f],
        decision=Decision(result="fail", blocking=[fp], reasons=[])))
    c = TestClient(app, base_url=f"http://{HOST}")
    rows = c.get("/security", headers={"Authorization": "Bearer tsec"}).json()
    assert len(rows) == 1 and rows[0]["release_id"] == "r-1" and rows[0]["blocking"] == 1
    assert rows[0]["decision"] == "fail" and rows[0]["approved"] is False


def test_only_fonts_and_logos_are_served_from_assets(client):
    assert client.get("/assets/yaqidh-dark-transparent.png").status_code == 200
    assert client.get("/assets/fonts/plex-mono-latin-400.woff2").headers["content-type"].startswith("font/woff2")
    assert client.get("/assets/../backend/app.py").status_code == 404
    assert client.get("/assets/%2e%2e/backend/app.py").status_code == 404
    assert client.get("/security-theme.css").status_code == 200


def test_demo_data_exists_only_in_demo_mode(tmp_path, monkeypatch):
    from backend.security import demo
    monkeypatch.delenv("YAQIDH_DEMO_MODE", raising=False)
    off = create_app(Settings(), tmp_path / "off")
    assert off.state.security_service.store.all() == []
    assert TestClient(off).post("/security/demo/reset").status_code in (401, 403, 404)
    monkeypatch.setenv("YAQIDH_DEMO_MODE", "1")
    on = create_app(Settings(), tmp_path / "on")
    rows = {r.release_id: r for r in on.state.security_service.store.all()}
    assert set(rows) == {"demo-maktabati-128", "demo-nadhif-130", "demo-yaqidh-120"}
    svc = on.state.security_service
    with pytest.raises(Exception):
        svc.approve("demo-maktabati-128", "x")  # فيه ثغرات موقِفة
    svc.approve("demo-nadhif-130", "x")  # النظيف يقدر يوافق عليه
    demo.seed(svc.store)  # الإعادة تمسح قرار الزائر
    assert svc.get("demo-nadhif-130").approved_commit == ""
