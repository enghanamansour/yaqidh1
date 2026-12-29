# اختبارات خدمة المطوّر: إشعار GitHub، التعليق، حالة الـcommit، قرار المطوّر دون رفع الإصلاح. GitHub هنا نسخة وهمية.
import hashlib
import hmac
import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.developer import CheckRun, CheckStatus, problem
from backend.developer.fix import LineFixRule, RuleBasedFixProposer
from backend.developer.github import GitHubError, _extract, check_branch, check_repo
from backend.developer.comment import render_comment
from backend.developer.service import DeveloperService, PullRequestEvent, parse_pull_request_event
from backend.developer.store import DeveloperStore, record_key
from backend.shared.settings import Settings

REPO, SHA, SHA2 = "acme/shop", "a" * 40, "b" * 40
BAD, GOOD = "    if input.length === 0:", "    if input.trim().length === 0:"
RULE = LineFixRule(BAD, GOOD, "نظّف العنوان.")
SECRET = "whsec"


class FakeGitHub:
    def __init__(self, head=SHA):
        self.comments, self.statuses, self.head = [], [], head

    def post_comment(self, repo, pr, body, comment_id=""):
        self.comments.append((repo, pr, body, comment_id))
        return comment_id or "77"

    def set_status(self, repo, sha, state, description, context):
        self.statuses.append((sha[:1], state))

    def head_sha(self, repo, pull_request):
        return self.head

    def fetch_source(self, repo, sha, dest):
        (dest / "app").mkdir()
        (dest / "app" / "books.py").write_text(f"def add(input):\n{BAD}\n        raise ValueError\n")


class FakeQa:
    def check_revision(self, submission):
        return CheckRun(CheckStatus.FAILED, findings=(problem(
            "x", file_path="app/books.py", line_number=2, check_id="blank", expected="E", actual="A"),))

    def check_isolated_patch(self, submission, diff):
        return CheckRun(CheckStatus.PASSED if GOOD in diff else CheckStatus.FAILED)


def event(sha=SHA, same_repo=True):
    return PullRequestEvent(REPO, 5, sha, "feature", same_repo)


def make(tmp_path, github=None, qa=FakeQa()):
    gh = github or FakeGitHub()
    svc = DeveloperService(DeveloperStore(tmp_path), gh, qa=qa, fixer=RuleBasedFixProposer({"blank": RULE}), dashboard_url="http://d")
    return svc, gh


def payload(action="opened", sha=SHA, repo=REPO, head_repo=REPO):
    return {"action": action, "number": 5, "repository": {"full_name": repo},
            "pull_request": {"head": {"sha": sha, "ref": "feature", "repo": {"full_name": head_repo}}}}


def test_event_parsing_accepts_pr_events_and_ignores_the_rest():
    e = parse_pull_request_event(payload())
    assert (e.repository, e.pull_request, e.revision, e.branch, e.same_repo) == (REPO, 5, SHA, "feature", True)
    assert parse_pull_request_event(payload(action="closed")) is None
    assert parse_pull_request_event(payload(head_repo="evil/fork")).same_repo is False
    assert parse_pull_request_event(payload(sha="zz")) is None
    assert parse_pull_request_event({"action": "opened"}) is None
    assert parse_pull_request_event(payload(repo="bad repo")) is None


def test_repo_and_branch_names_are_validated():
    for bad in ("../x", "a/b/c", "a b/c", ""):
        with pytest.raises(GitHubError):
            check_repo(bad)
    for bad in ("-x", "a..b", "a b", "x.lock", "a:b", ""):
        with pytest.raises(GitHubError):
            check_branch(bad)
    assert check_branch("feature/x-1") == "feature/x-1"


def test_review_saves_the_report_comments_and_sets_the_commit_status(tmp_path):
    svc, gh = make(tmp_path)
    svc.review(event())
    rec = svc.store.get(record_key(REPO, 5))
    assert rec.status == "fix_ready_for_developer" and rec.fix.proven and rec.revision == SHA
    assert gh.statuses[0][1] == "pending" and gh.statuses[-1][1] == "failure"
    body = gh.comments[0][2]
    assert "إصلاح مقترح" in body and "نظّف" not in body and GOOD not in body  # التعليق قصير: بدون الكود والتفاصيل
    assert rec.comment_id == "77"


def test_a_second_review_of_the_same_commit_does_nothing_and_a_new_commit_edits_the_same_comment(tmp_path):
    svc, gh = make(tmp_path)
    svc.review(event())
    svc.review(event())
    assert len(gh.comments) == 1
    gh.head = SHA2
    svc.review(event(SHA2))
    assert len(gh.comments) == 2 and gh.comments[1][3] == "77"  # عدّلنا نفس التعليق
    rec = svc.store.get(record_key(REPO, 5))
    assert rec.revision == SHA2 and rec.decision == ""


def test_without_qa_the_state_is_clear_and_nothing_is_approved(tmp_path):
    svc, gh = make(tmp_path, qa=None)
    svc.review(event())
    rec = svc.store.get(record_key(REPO, 5))
    assert rec.status == "qa_not_connected" and rec.fix is None and gh.statuses[-1][1] == "pending"


def test_a_qa_crash_is_recorded_without_leaking_its_message(tmp_path):
    class Boom(FakeQa):
        def check_revision(self, s):
            raise RuntimeError("token=ghp_secretsecretsecret")

    svc, gh = make(tmp_path, qa=Boom())
    svc.review(event())
    rec = svc.store.get(record_key(REPO, 5))
    assert rec.status == "error" and "ghp_" not in rec.model_dump_json() and gh.statuses[-1][1] == "error"


# Approving leaves the PR untouched and blocked until a fresh revision passes.
# قبول المقترح لا يغير الفرع ولا يفتح الدمج قبل فحص نسخة جديدة.
def test_manual_approval_and_archive(tmp_path):
    svc, gh = make(tmp_path)
    svc.review(event())
    rec = svc.decide(REPO, 5, "approved", "developer", SHA)
    assert rec.decision == "approved" and gh.statuses[-1][1] == "failure"
    assert not hasattr(gh, "push_fix")
    gh.head = SHA2
    svc.review(event(SHA2))
    latest = svc.store.get(record_key(REPO, 5))
    assert latest.decision == "" and latest.previous[0].decision == "approved"
    assert latest.previous[0].revision == SHA


def test_a_decision_is_final_and_needs_a_proven_fix(tmp_path):
    from backend.developer.service import DeveloperError
    svc, gh = make(tmp_path)
    with pytest.raises(DeveloperError):
        svc.decide(REPO, 5, "approved", "x", SHA)  # لا تقرير
    svc.review(event())
    svc.decide(REPO, 5, "rejected", "x", SHA)
    with pytest.raises(DeveloperError):
        svc.decide(REPO, 5, "approved", "x", SHA)


# Reject decisions made against a stale report.
# نرفض القرارات المرسلة من تقرير قديم.
def test_stale_decision(tmp_path):
    from backend.developer.service import DeveloperError
    svc, _ = make(tmp_path)
    svc.review(event())
    with pytest.raises(DeveloperError):
        svc.decide(REPO, 5, "approved", "dev", SHA2)


def test_the_comment_lists_the_problems_without_code(tmp_path):
    svc, _ = make(tmp_path)
    svc.review(event())
    text = render_comment(svc.store.get(record_key(REPO, 5)), "http://d")
    assert "`blank` في `app/books.py:2`" in text and GOOD.strip() not in text and "diff" not in text.lower()


# --- HTTP ---

def sign(body: bytes, secret=SECRET):
    return "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


@pytest.fixture()
def api(tmp_path):
    settings = Settings(api_token="tok", github_webhook_secret=SECRET, users="dev:developer:tdev,sec:security:tsec",
                        policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml"))
    app = create_app(settings, tmp_path)
    app.state.developer_service = DeveloperService(
        DeveloperStore(tmp_path / "d"), FakeGitHub(), qa=FakeQa(), fixer=RuleBasedFixProposer({"blank": RULE}), dashboard_url="http://d")
    return TestClient(app, base_url="http://127.0.0.1:8766"), app.state.developer_service


def post_hook(c, data, sig=None, event="pull_request"):
    body = json.dumps(data).encode()
    return c.post("/developer/webhook/github", content=body,
                  headers={"x-hub-signature-256": sig or sign(body), "x-github-event": event, "content-type": "application/json"})


def test_webhook_requires_a_valid_signature(api):
    c, _ = api
    assert post_hook(c, payload(), sig="sha256=bad").status_code == 401
    assert c.post("/developer/webhook/github", content=b"{}").status_code == 401


def test_webhook_is_off_without_a_secret(tmp_path):
    app = create_app(Settings(policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml")), tmp_path)
    c = TestClient(app, base_url="http://127.0.0.1:8766")
    assert c.post("/developer/webhook/github", content=b"{}").status_code == 503


def test_a_signed_pr_event_starts_a_review_and_other_events_are_ignored(api):
    c, svc = api
    assert post_hook(c, {}, event="ping").json() == {"ok": True}
    assert post_hook(c, {}, event="push").json() == {"ignored": "push"}
    r = post_hook(c, payload())
    assert r.status_code == 202 and r.json()["accepted"]
    assert svc.store.get(record_key(REPO, 5)).status == "fix_ready_for_developer"  # المهمة الخلفية خلصت


# Seed an already linked record only in the isolated test store.
# نجهّز سجلًا مرتبطًا بهوية مسبقًا داخل مخزن الاختبارات المعزول فقط.
def seed_owned_report(service, uid):
    record = service.store.get(record_key(REPO, 5))
    record.owner_id = uid
    service.store.save(record)


def test_reports_need_a_login_and_only_a_developer_can_decide(api):
    c, _ = api
    post_hook(c, payload())
    assert c.get("/developer/reports").status_code == 401
    # Unassigned reports must not be visible to developer tokens.
    # لا تظهر تقارير غير مسندة لحسابات المطوّرين.
    assert c.get("/developer/reports", headers={"Authorization":"Bearer tdev"}).json() == []
    seed_owned_report(api[1], "api:dev")
    dev, sec = {"Authorization": "Bearer tdev"}, {"Authorization": "Bearer tsec"}
    assert len(c.get("/developer/reports", headers=sec).json()) == 1
    assert c.get("/developer/reports/acme/shop/5", headers=dev).json()["status"] == "fix_ready_for_developer"
    assert c.get("/developer/reports/acme/shop/9", headers=dev).status_code == 404
    url = "/developer/reports/acme/shop/5/fix/decision"
    assert c.post(url, json={"revision": SHA, "decision": "approved"}, headers=sec).status_code == 403
    assert c.post(url, json={"revision": SHA, "decision": "approved"}, headers=dev).json()["decision"] == "approved"
    assert c.post(url, json={"revision": SHA, "decision": "rejected"}, headers=dev).status_code == 409


def test_extract_skips_links_and_paths_that_escape(tmp_path):
    import io
    import tarfile
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        def add(name, data=b"x", typ=tarfile.REGTYPE, link=""):
            i = tarfile.TarInfo(name); i.size = len(data) if typ == tarfile.REGTYPE else 0; i.type = typ; i.linkname = link
            t.addfile(i, io.BytesIO(data) if typ == tarfile.REGTYPE else None)
        add("root/ok.txt"); add("root/../../evil.txt"); add("root/link", typ=tarfile.SYMTYPE, link="/etc/passwd")
    buf.seek(0)
    _extract(buf, tmp_path / "out")
    assert (tmp_path / "out" / "ok.txt").exists() and not (tmp_path / "evil.txt").exists() and not (tmp_path / "out" / "link").exists()


# A clean revision enters the human queue only after an independent rescan.
# تدخل النسخة طابور الجودة البشرية بعد نجاح فحصها المستقل فقط.
def test_dashboard_handoff_and_revision_history(api):
    client, service = api
    headers = {"Authorization": "Bearer tdev"}
    def queue():
        return client.get("/developer/reports?ready_for_qa=true", headers=headers).json()

    assert client.get("/developer/connection", headers=headers).json()["qa"]
    assert post_hook(client, payload()).status_code == 202
    seed_owned_report(service, "api:dev")
    assert queue() == []
    assert client.get("/developer/reports", headers=headers).json()[0]["fix"]["attempts"] == []
    service.qa.check_revision = lambda submission: CheckRun(CheckStatus.PASSED)
    service.github.head = SHA2
    assert post_hook(client, payload("synchronize", SHA2)).status_code == 202
    assert queue()[0]["revision"] == SHA2
    assert queue()[0]["previous"][0]["revision"] == SHA
    assert service.github.statuses[-1][1] == "pending"
    assert queue()[0]["history"][-1]["kind"] == "qa_ready"


# The built-in JS rule produces a reviewable patch without editing the checkout.
# تنشئ قاعدة العنوان اقتراحًا دون تعديل الملف الأصلي.
def test_default_rule_keeps_original(tmp_path):
    from backend.developer.fix import DEFAULT_RULES
    from backend.developer.github import GitHubApi
    assert not hasattr(GitHubApi, "push_fix")
    source = tmp_path / "books.js"
    original = "  if (!input.length) return false;\n"
    source.write_text(original)
    finding = problem("blank", file_path="books.js", line_number=1, check_id="blank-title-js")
    proposal = RuleBasedFixProposer(DEFAULT_RULES).propose([finding], tmp_path, [])
    assert "input.trim()" in proposal and source.read_text() == original


# Delayed events and changes during a scan must not result in handoff.
# نمنع تسليم نتيجة قديمة عند تأخر الإشعار أو تغيّر النسخة أثناء الفحص.
def test_revision_changes_while_scanning(tmp_path):
    qa = FakeQa()
    svc, gh = make(tmp_path, qa=qa)
    def moved(submission):
        gh.head = SHA2
        return CheckRun(CheckStatus.PASSED)
    qa.check_revision = moved
    svc.review(event())
    assert svc.store.get(record_key(REPO, 5)).status == "error"
    svc.review(event(SHA2))
    svc.review(event())
    current = svc.store.get(record_key(REPO, 5))
    assert current.status == "ready_for_qa_review" and current.revision == SHA2


# Verify two independent personal accounts against the same local PR.
# نختبر عزل مطوّرين على الطلب نفسه باستخدام بيانات اختبار محلية.
def test_personal_reports(api, monkeypatch):
    from backend.shared.auth import demo_session
    c, service = api
    origin = {"Origin": "http://127.0.0.1:8766"}
    monkeypatch.setitem(demo_session.ACCOUNTS, "admin", demo_session.ACCOUNTS["developer"])
    for username in ("alice", "bob"):
        assert c.post("/api/register", headers=origin, json=dict(username=username, role="developer",password="Example#1")).status_code == 201
    def enter(name):
        assert c.post("/api/login", headers=origin, json=dict(username=name,password="Example#1")).status_code == 204
        return c.get("/api/developer/profile").json()["uid"]
    uid = enter("alice")
    assert post_hook(c, payload()).status_code == 202
    path = "/developer/reports/acme/shop/5"
    decision = dict(revision=SHA, decision="approved")
    target = dict(repository=REPO, pull_request=5, revision=SHA, uid=uid)
    assert c.get(path).status_code == 404
    assert c.post("/api/admin/assign",headers=origin,json=target).status_code in (404, 405)
    # Use a separate test-only admin credential.
    # نحصر بيانات دخول المشرف المؤقتة في الاختبار.
    import hashlib
    monkeypatch.setitem(demo_session.ACCOUNTS,"admin",("salt",hashlib.pbkdf2_hmac("sha256",b"Example#1",b"salt",600000).hex()))
    enter_admin = c.post("/api/admin/login",headers=origin,json=dict(username="admin",password="Example#1"))
    assert enter_admin.status_code == 204
    # Even a signed-in administrator has no assignment route.
    # لا يملك المشرف مسارًا للإسناد حتى بعد الدخول.
    assert c.post("/api/admin/assign",headers=origin,json=target).status_code in (404, 405)
    assert service.store.get(record_key(REPO, 5)).owner_id is None
    seed_owned_report(service, uid)
    assert enter("bob") != uid
    assert c.get("/developer/reports").json() == c.get("/developer/inbox").json() == []
    assert c.get(path).status_code == 404
    assert c.post(path+"/fix/decision", headers=origin,json=decision).status_code == 404
    assert enter("alice") == uid
    assert c.get(path).json()["owner_id"] == uid
    item = c.get("/developer/inbox").json()[0]
    assert item["unread"]
    assert c.post("/developer/inbox/read",headers=origin,json={item["report"]:item["version"]}).status_code == 200
    assert not c.get("/developer/inbox").json()[0]["unread"]
    assert c.post(path+"/fix/decision",json=decision).status_code == 403
    result = c.post(path+"/fix/decision",headers=origin,json=decision).json()
    assert result["decided_by_id"] == result["history"][-1]["actor_id"] == uid
    assert result["status"] == "fix_ready_for_developer"
    assert c.get("/developer/inbox").json()[0]["unread"]
    service.github.head = SHA2
    assert post_hook(c, payload("synchronize", SHA2)).status_code == 202
    updated = c.get(path).json()
    assert updated["owner_id"] == uid and updated["decided_by_id"] is None
    assert updated["previous"][0]["decided_by_id"] == uid
    profile = dict(display="Alice",current="Wrong#123",password="Changed#2")
    assert c.post("/api/developer/profile",headers=origin,json=profile).status_code == 400
    profile["current"] = "Example#1"
    assert c.post("/api/developer/profile",headers=origin,json=profile).status_code == 204
    assert c.get("/developer/reports").status_code == 401
    assert c.post("/api/login",headers=origin,json=dict(username="alice",password="Changed#2")).status_code == 204
    assert c.get("/api/developer/profile").json()["display"] == "Alice"


# A generated draft has to pass the same isolated checks as a rule-based patch.
# تمر مسودة المولّد بنفس تجربة العزل المفروضة على الاقتراح المبني على قاعدة.
def test_generated_draft_requires_verification(api):
    from backend.developer.fix import GeneratedFixProposer
    _, service = api
    def generate(findings, root, failures):
        patch = RuleBasedFixProposer({"blank": RULE}).propose(findings, root, failures)
        return patch, "Verified in isolation"
    service.fixer = GeneratedFixProposer(generate)
    service.review(parse_pull_request_event(payload()))
    rec = service.store.get(record_key(REPO, 5))
    assert rec.fix and rec.verification == "passed" and rec.fix.explanation == "Verified in isolation"
    assert rec.status == "fix_ready_for_developer"
