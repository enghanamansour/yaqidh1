# العرض العام: يفتح من أي رابط، وكل زائر له قصته، والباقي مقفل.
import os
import subprocess
import sys

import pytest
from fastapi.testclient import TestClient

from backend import public_demo
from backend.app import create_app
from backend.shared.auth import demo_session
from backend.shared.settings import Settings

ORIGIN = {"origin": "https://yaqidh.example"}


@pytest.fixture
def app(tmp_path, monkeypatch):
    monkeypatch.setenv("YAQIDH_DEMO_MODE", "1")
    application = create_app(Settings(data_dir=str(tmp_path)))
    public_demo.install(application)
    yield application
    demo_session.stateless(False)


def visitor(app):
    client = TestClient(app, base_url="https://yaqidh.example", headers=ORIGIN)

    def enter(role):
        assert client.post("/api/demo/enter", json={"role": role}).status_code == 204

    def act(action):
        return client.post("/api/demo/story", json={"action": action})

    return client, enter, act


def step(client):
    return client.get("/api/demo/story").json()["step"]


def test_two_visitors_do_not_share_progress(app):
    (a, enter_a, act_a), (b, enter_b, _) = visitor(app), visitor(app)
    enter_a("developer")
    enter_b("developer")
    assert act_a("push").status_code == 200
    assert (step(a), step(b)) == (1, 0)


def test_whole_story_is_kept_in_the_visitor_cookies(app):
    client, enter, act = visitor(app)
    enter("developer")
    act("push")
    act("push")
    enter("qa")
    act("qa_approve")
    enter("developer")
    act("push")
    assert step(client) == 4
    assert client.post("/security/PR-128/exception-requests", json={"fingerprint": "D-cve03"}).status_code == 200
    assert step(client) == 5
    enter("security")
    assert client.post("/security/PR-128/exceptions", json={"fingerprint": "D-cve03"}).status_code == 200
    assert client.post("/security/PR-128/approve").status_code == 200
    assert step(client) == 6
    record = client.get("/security/PR-128").json()
    assert record["approved_commit"] == record["commit"] and record["reports"]
    assert all(len(v) <= 3900 for k, v in client.cookies.items() if k.startswith("yq_r_"))

    assert client.post("/security/demo/reset").status_code == 200
    assert not client.get("/security/PR-128").json()["approved_commit"]


def test_only_demo_paths_are_open(app):
    client, enter, _ = visitor(app)
    enter("developer")
    for path in ("/docs", "/openapi.json", "/admin", "/api/admin/overview", "/developer/inbox"):
        assert client.get(path).status_code == 404, path
    for path in ("/api/login", "/api/register", "/security/PR-128/scan", "/security/PR-128/fix"):
        assert client.post(path, json={}).status_code == 404, path
    assert client.get("/").status_code == 200 and client.get("/security.js").status_code == 200


def test_developer_page_gets_its_demo_profile(app):
    client, enter, _ = visitor(app)
    enter("developer")
    assert client.get("/api/developer/profile").json()["name"] == "developer"
    assert client.post("/api/developer/profile", json={}).status_code == 404


def test_broken_cookie_falls_back_to_the_sample(app):
    client, enter, _ = visitor(app)
    enter("security")
    client.cookies.set("yq_r_PR-128", "not-a-record")
    assert client.get("/security/PR-128").status_code == 200


def test_versioned_files_are_cached_but_pages_and_data_are_not(app):
    client, enter, _ = visitor(app)
    assert "immutable" in client.get("/developer.js?v=1").headers["cache-control"]
    for path in ("/", "/developer.js", "/api/demo/story"):
        assert client.get(path).headers["cache-control"] == "no-store"
    enter("developer")
    # ملف يحتاج جلسة: المتصفح يحفظه، والـ CDN لا.
    assert client.get("/developer-data.js?v=1&role=developer").headers["cache-control"].startswith("private")


def test_vercel_entrypoint_imports():
    code = "from backend.vercel_app import app; assert app.state.public_demo"
    assert subprocess.run([sys.executable, "-c", code], env={**os.environ, "PYTHONPATH": "."}).returncode == 0
