# اختبارات الوصل بين المراحل: موافقة الجودة تبدأ فحص الأمن، والنتائج ترجع لـ GitHub، والطلب يظهر لصاحبه.
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.developer import CheckRun, CheckStatus, problem
from backend.developer.comment import render_comment
from backend.developer.github import GitHubError
from backend.developer.service import PullRequestEvent
from backend.developer.store import DeveloperRecord, record_key
from backend.qa import QaSettings
from backend.shared.auth import demo_session
from backend.shared.fix import SandboxUnavailable
from backend.shared.models import FixProposal
from backend.shared.settings import Settings
from tests.security.helpers import finding
from tests.security.test_service import FakeTool

REPO, PR, SHA, SHA2 = "acme/shop", 5, "a" * 40, "b" * 40
KEY = record_key(REPO, PR)
QA, SEC = {"Authorization": "Bearer t-qa"}, {"Authorization": "Bearer t-sec"}


class GitHub:
    def __init__(self):
        self.head, self.statuses, self.comments, self.fetches, self.broken = SHA, [], [], 0, False

    def head_sha(self, repo, pull_request):
        return self.head

    def set_status(self, repo, sha, state, description, context):
        self.statuses.append((context, state))

    def post_comment(self, repo, pull_request, body, comment_id=""):
        self.comments.append((body, comment_id))
        return comment_id or "77"

    def fetch_source(self, repo, sha, dest):
        self.fetches += 1
        if self.broken:
            raise GitHubError("تعذّر")


class Checks:
    findings = ()

    def check_revision(self, submission):
        return CheckRun(CheckStatus.FAILED if self.findings else CheckStatus.PASSED, findings=self.findings)

    def check_isolated_patch(self, submission, diff):
        return CheckRun(CheckStatus.FAILED)


@pytest.fixture()
def app(tmp_path):
    settings = Settings(users="sara:qa:t-qa,noor:security:t-sec", github_users="Hana:developer",
                        policy_path=str(Path(__file__).parents[1] / "config" / "policy.yaml"))
    app = create_app(settings, tmp_path, QaSettings())
    app.state.gh = GitHub()
    app.state.developer_service.github = app.state.qa_review.github = app.state.gh
    app.state.developer_service.qa = Checks()
    app.state.security_service.trivy = FakeTool("trivy", [finding("F-1", "high", "high", tool="trivy")])
    app.state.security_service.semgrep = FakeTool("semgrep")
    return app


def push(app, sha=SHA, author="hana"):
    app.state.gh.head = sha
    event = PullRequestEvent(REPO, PR, sha, "feature", True, author, "Add wishlist")
    app.state.developer_service.review(event)
    app.state.release_flow.resume(event)


def decide(app, decision="approved", reason=""):
    return TestClient(app).post(f"/qa/reports/{REPO}/{PR}/decision", headers=QA,
                                json={"revision": app.state.gh.head, "decision": decision, "reason": reason})


def test_security_waits_for_the_quality_approval_then_starts_by_itself(app):
    push(app)
    assert not app.state.security_service.store.exists(KEY) and "يبدأ بعد موافقة" in app.state.gh.comments[-1][0]
    assert decide(app).status_code == 200
    rec = app.state.security_service.get(KEY)
    assert (rec.scanned_commit, rec.title, len(rec.findings)) == (SHA, "Add wishlist", 1)
    assert app.state.gh.statuses[-3:] == [("yaqidh/developer", "success"), ("yaqidh/security", "pending"), ("yaqidh/security", "failure")]
    body, comment_id = app.state.gh.comments[-1]
    assert "فحص الأمن: ❌ فشل" in body and comment_id == "77"


def test_a_quality_rejection_reaches_github_and_never_starts_security(app):
    push(app)
    decide(app, "rejected", "السلة ناقصة")
    assert app.state.gh.statuses[-1] == ("yaqidh/developer", "failure") and not app.state.security_service.store.exists(KEY)


def test_the_security_approval_reaches_github(app):
    app.state.security_service.trivy = FakeTool("trivy")
    push(app)
    decide(app)
    assert app.state.gh.statuses[-1] == ("yaqidh/security", "pending")
    assert TestClient(app).post(f"/security/{KEY}/approve", headers=SEC).status_code == 200
    assert app.state.gh.statuses[-1] == ("yaqidh/security", "success") and "جاهز للإطلاق" in app.state.gh.comments[-1][0]


def test_an_interrupted_or_incomplete_scan_runs_again_when_github_resends(app):
    fixing(app, True)
    push(app)
    app.state.gh.broken = True
    decide(app)
    assert app.state.gh.statuses[-1] == ("yaqidh/security", "error")
    app.state.gh.broken = False
    app.state.security_service.semgrep = FakeTool("semgrep", error="غير مثبّت")
    push(app)
    assert app.state.gh.statuses[-1] == ("yaqidh/security", "error") and "ما اشتغل: semgrep" in app.state.gh.comments[-1][0]
    app.state.security_service.semgrep = FakeTool("semgrep")
    push(app)
    assert app.state.gh.statuses[-1] == ("yaqidh/security", "failure")
    done = app.state.gh.fetches
    push(app)
    assert app.state.gh.fetches == done  # الفحص مكتمل، ما نعيده


def test_old_security_results_are_not_shown_on_a_new_revision(app):
    push(app)
    decide(app)
    push(app, SHA2)
    assert "فحص الأمن: " not in app.state.gh.comments[-1][0]
    before = len(app.state.gh.statuses)
    app.state.security_service.reject(KEY, "noor", "قديمة")
    assert len(app.state.gh.statuses) == before


def test_the_request_shows_up_only_for_the_developer_who_opened_it(app):
    push(app)
    assert app.state.developer_service.store.get(KEY).owner_id == demo_session.account_id("developer") is not None
    push(app, author="someone-else")
    assert app.state.developer_service.store.get(KEY).owner_id == demo_session.account_id("developer")
    app.state.developer_service.review(PullRequestEvent(REPO, 6, SHA, "feature", True, "stranger"))
    assert app.state.developer_service.store.get(record_key(REPO, 6)).owner_id is None


def test_tool_text_in_the_comment_cannot_ping_link_or_break_out():
    bad = problem("@hana [x](https://evil.test) <img>", file_path="a.py", check_id="c`d", actual="`code` @team")
    text = render_comment(DeveloperRecord(release_id="r", revision=SHA, status="needs_fix", findings=[bad]), "http://d")
    assert not any(s in text for s in ("@hana", "@team", "](https://evil", "https://evil", "<img>", "c`d"))


# --- إصلاح الأمن بعد الفحص ---

DIFF = "--- a/requirements.txt\n+++ b/requirements.txt\n@@ -1 +1 @@\n-flask==0.12.2\n+flask==3.1.3\n"


def fixing(app, result):
    """يستبدل تجربة Docker بنتيجة جاهزة، ويحسب كم مرة انطلبت."""
    service, calls = app.state.security_service, []

    def propose(release_id, project_dir):
        calls.append(release_id)
        if isinstance(result, Exception):
            raise result
        rec = service.get(release_id)
        rec.fixes["f1"] = FixProposal(fingerprints=["F-1"], commit=rec.commit, proven=result, diff=DIFF if result else "")
        service.store.save(rec)
        return "f1", rec.fixes["f1"]

    service.propose_fix = propose
    return calls


def test_a_blocking_scan_gets_a_fix_proposal_by_itself_once(app):
    calls = fixing(app, True)
    push(app)
    decide(app)
    assert calls == [KEY] and "فيه إصلاح مقترح" in app.state.gh.comments[-1][0] and "flask==3.1.3" not in app.state.gh.comments[-1][0]
    push(app)
    assert calls == [KEY]


def test_a_clean_scan_needs_no_fix(app):
    calls = fixing(app, True)
    app.state.security_service.trivy = FakeTool("trivy")
    push(app)
    decide(app)
    assert calls == []


def test_a_fix_that_could_not_be_tried_is_explained_and_tried_again_later(app):
    fixing(app, SandboxUnavailable("Docker غير متوفر"))
    push(app)
    decide(app)
    push(app)
    events = [(e.kind, e.detail) for e in app.state.security_service.get(KEY).history if e.kind == "fix_not_available"]
    assert events == [("fix_not_available", "Docker غير متوفر")]  # نفس السبب ما يتكرر في السجل
    assert app.state.security_service.get(KEY).decision.result == "fail"  # نتيجة الفحص ما تتأثر
    calls = fixing(app, True)
    push(app)
    assert calls == [KEY]


def test_a_decision_made_while_the_fix_is_tried_is_kept(app):
    from backend.security import service as module
    push(app)
    security = app.state.security_service
    security.sandbox, security.rules_dir = object(), Path(".")
    security.trivy = FakeTool("trivy", [finding("F-1", "high", "high", tool="trivy").model_copy(update={"package": "flask"})])

    def slow(*_args, **_kw):
        security.reject(KEY, "noor", "مكتبات قديمة")
        return FixProposal(fingerprints=["F-1"], commit=SHA, proven=True, diff=DIFF)

    original, module.propose_and_prove = module.propose_and_prove, slow
    try:
        decide(app)
    finally:
        module.propose_and_prove = original
    rec = security.get(KEY)
    assert rec.rejected_commit == SHA and len(rec.fixes) == 1
