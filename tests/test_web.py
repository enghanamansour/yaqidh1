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
    assert client.get("/qa.html").status_code == 200 and client.get("/qa.js").status_code == 200 and client.get("/qa.css").status_code == 200
    assert client.get("/qa-demo.js").status_code == 200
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
    assert {"PR-128", "PR-123", "PR-121", "PR-127"} <= set(rows)
    svc = on.state.security_service
    with pytest.raises(Exception):
        svc.approve("PR-128", "x")  # فيه ثغرات موقِفة
    svc.approve("PR-123", "x")  # النظيف يقدر يوافق عليه
    demo.seed(svc.store)  # الإعادة تمسح قرار الزائر
    assert svc.get("PR-123").approved_commit == ""


# Sign in by username and verify that only the saved workspace opens.
# نتحقق أن الدخول بالاسم يفتح اللوحة المسجلة وحدها.
@pytest.mark.parametrize("workspace", ["developer", "qa", "security"])
def test_local_member(client, workspace):
    payload = {"username": "Example_1", "password": "Demo#123"}
    def signup(**changes):
        return client.post("/api/register", json=payload | {"role": workspace} | changes, headers=JSON).status_code
    assert signup(role="admin") == 400
    assert signup(username="admin") == 409
    # Reject each missing requirement and a space used instead of a symbol.
    # نختبر غياب كل شرط وحالة استخدام مسافة بدل الرمز.
    for invalid in ("Aa1#abc", "demo#123", "DEMO#123", "Demo#abc", "Demo1234", "Demo 123"):
        assert signup(password=invalid) == 400
    assert signup() == 201
    assert signup(username="example_1") == 409
    assert client.post("/api/login", json=payload, headers=JSON).status_code == 204
    assert client.get("/api/session").json()["role"] == workspace
    for target in ("developer", "qa", "security"):
        assert client.get("/developer-data.js?role=" + target).status_code == (200 if target == workspace else 403)
    assert client.post("/security/r1/approve").status_code == 401


# Verify the admin can switch workspaces without receiving approval powers.
# نتحقق من تنقل المشرف دون منحه صلاحية الاعتماد.
def test_admin_preview(client, monkeypatch):
    monkeypatch.setitem(demo_session.ACCOUNTS, "admin", demo_session.ACCOUNTS["developer"])
    assert client.post("/api/login", json={"username":"admin","password":"pw-dev"}, headers=JSON).status_code == 204
    for role in ("developer", "qa", "security"):
        assert client.get("/developer-data.js?role=" + role).status_code == 200
    assert client.get("/developer-data.js?role=admin").status_code == 403
    assert client.post("/security/r1/approve").status_code == 401
    assert client.get("/qa/reports").status_code == 200 and client.get("/qa/heals").status_code == 200
    assert client.post("/qa/reports/demo/maktabati/7/decision", json={}).status_code == 401


# Check direct visits, wrong roles, successful sign-in and logout.
# نختبر الرابط المباشر ورفض غير المشرف والدخول والخروج.
def test_admin_access(client, monkeypatch):
    monkeypatch.setitem(demo_session.ACCOUNTS, "admin", demo_session.ACCOUNTS["developer"])
    def visit():
        return client.get("/admin", follow_redirects=False)
    assert visit().headers["location"] == "/?role=login&next=admin"
    assert login(client).status_code == 204
    assert visit().status_code == 303
    def enter(name, password):
        return client.post("/api/admin/login", json={"username": name, "password": password}, headers=JSON)
    assert enter("developer", "pw-dev").status_code == 401
    assert enter("admin", "wrong").status_code == 401
    assert visit().status_code == 303
    assert enter("admin", "pw-dev").status_code == 204
    assert visit().status_code == 200
    assert client.post("/api/logout", headers=JSON).status_code == 204
    assert visit().status_code == 303

# Exercise admin isolation, redaction and workspace restrictions.
# نختبر عزل الإدارة وحجب الأسرار وحدود تغيير المساحة.
def test_admin_overview(client, monkeypatch):
    monkeypatch.setitem(demo_session.ACCOUNTS, "admin", demo_session.ACCOUNTS["developer"])
    path = "/api/admin/overview"
    edit = "/api/admin/workspace"
    payload = {"username": "tester", "password": "Demo#123", "role": "developer"}
    move = {"name": "tester", "role": "developer", "new": "qa"}
    assert client.get(path).status_code == 403
    assert client.post("/api/register", json=payload, headers=JSON).status_code == 201
    login_data = {"username": "tester", "password": "Demo#123"}
    assert client.post("/api/login", json=login_data, headers=JSON).status_code == 204
    assert client.post(edit, json=move, headers=JSON).status_code == 403
    assert client.get(path).status_code == 403
    client.cookies.clear()
    assert client.post("/api/admin/login", json={"username":"admin","password":"pw-dev"}, headers=JSON).status_code == 204
    data = client.get(path).json()
    assert data["sessions"] == 1 and set(data["users"][0]) == {"name", "role", "fixed", "uid", "disabled"}
    move["uid"] = data["users"][0]["uid"]
    assert client.post(edit, json=move | {"new":"admin"}, headers=JSON).status_code == 409
    assert client.post(edit, json=move, headers=JSON).status_code == 204
    data = client.get(path).json()
    assert data["sessions"] == 0 and data["users"][0]["role"] == "qa"
    assert data["changes"][0]["name"] == "tester"


# Verify removal against temporary accounts only.
# نختبر الحذف على حسابات مؤقتة فقط.
def test_admin_removal(client, monkeypatch):
    monkeypatch.setitem(demo_session.ACCOUNTS, "admin", demo_session.ACCOUNTS["developer"])
    ids = {}
    def remove(name):
        return client.post("/api/admin/remove", json={"name": name, "role": "developer", "uid": ids.get(name, 1)}, headers=JSON).status_code

    payload = {"username": "tester", "password": "Demo#123", "role": "developer"}
    assert client.post("/api/register", json=payload, headers=JSON).status_code == 201
    token = demo_session.login(None, "Demo#123", None, "tester")
    demo = demo_session.login("developer", "pw-dev", None)
    assert token and demo and remove("tester") == 403
    assert client.post("/api/admin/login", json={"username":"admin","password":"pw-dev"}, headers=JSON).status_code == 204
    assert all(u["role"] != "admin" for u in client.get("/api/admin/overview").json()["users"])
    ids.update({u["name"]:u["uid"] for u in client.get("/api/admin/overview").json()["users"]})
    assert remove("admin") == 409
    # Re-enabling requires a fresh login. Reusing a name never reuses its history.
    # يتطلب التفعيل دخولًا جديدًا ولا تنتقل السجلات عند إعادة استخدام الاسم.
    target = {"name":"tester", "role":"developer", "uid":ids["tester"]}
    assert client.post("/api/admin/disable", json=target, headers=JSON).status_code == 204
    assert not demo_session.session_role(token)
    assert not demo_session.login(None, "Demo#123", None, "tester")
    assert client.post("/api/admin/enable", json=target, headers=JSON).status_code == 204
    token = demo_session.login(None, "Demo#123", None, "tester")
    assert token
    assert remove("tester") == 204 and remove("tester") == 409
    assert not demo_session.session_role(token) and demo_session.session_role(demo) == "developer"
    assert client.post("/api/register", json=payload, headers=JSON).status_code == 201
    assert remove("tester") == 409
    snapshot = client.get("/api/admin/overview").json()
    assert snapshot["users"][0]["uid"] != ids["tester"]
    assert all(event["uid"] == ids["tester"] for event in snapshot["changes"])
    assert remove("developer") == 204
    assert not demo_session.session_role(demo)
    assert not demo_session.login("developer", "pw-dev", None)
    assert client.get("/api/admin/overview").json()["sessions"] == 0


def test_landing_demo_files_are_served(client):
    assert client.get("/landing-demo.js").status_code == 200 and client.get("/landing-demo.css").status_code == 200


def test_developer_security_files_are_served(client):
    assert client.get("/developer-security.js").status_code == 200 and client.get("/developer-security.css").status_code == 200


def enter(c, role="developer", headers=JSON):
    return c.post("/api/demo/enter", json={"role": role}, headers=headers)


def test_demo_entry_is_closed_outside_demo_mode(client, monkeypatch):
    monkeypatch.delenv("YAQIDH_DEMO_MODE", raising=False)
    assert enter(client).status_code == 404
    assert client.get("/api/session").json() == {"role": None}


def test_demo_entry_opens_only_a_demo_workspace_from_this_computer(client, monkeypatch):
    monkeypatch.setenv("YAQIDH_DEMO_MODE", "1")
    assert enter(client, "admin").status_code == 400
    assert enter(client, headers={**JSON, "Origin": "http://evil.example"}).status_code == 403
    assert enter(client).status_code == 204
    assert client.get("/api/session").json() == {"role": "developer"}


def test_demo_story_moves_one_request_between_the_three_roles(tmp_path, monkeypatch):
    monkeypatch.setenv("YAQIDH_DEMO_MODE", "1")
    monkeypatch.setattr(demo_session, "ACCOUNTS", {r: ("00" * 8, "00" * 32) for r in ("developer", "qa", "security")})
    settings = Settings(api_token="tok", policy_path=str(Path(__file__).parents[1] / "config" / "policy.yaml"))
    client = TestClient(create_app(settings, tmp_path), base_url=f"http://{HOST}")

    def step():
        return client.get("/api/demo/story").json()["step"]

    def act(action):
        return client.post("/api/demo/story", json={"action": action}, headers=JSON).status_code

    enter(client)
    assert step() == 0 and act("qa_approve") == 409
    assert act("push") == 200 and act("push") == 200 and step() == 2
    enter(client, "qa")
    assert act("push") == 409 and act("qa_approve") == 200
    enter(client)
    assert act("push") == 200 and step() == 4
    assert act("back") == 200 and step() == 3
    assert act("push") == 200 and step() == 4
    service = client.app.state.security_service
    service.request_exception("PR-128", "D-cve03", "المطوّر")
    assert step() == 5
    service.grant_exception("PR-128", "D-cve03", "", "مراجع الأمن")
    service.approve("PR-128", "مراجع الأمن")
    assert step() == 6
    assert act("reset") == 200 and step() == 0
