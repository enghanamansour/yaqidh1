# اختبارات مراجعة QA: الموافقة والرفض على commit محدد، وحالة QA للبوابة، وقرارات إصلاح الاختبارات.
import threading
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.developer import CheckRun, CheckStatus, Submission, problem
from backend.developer.github import GitHubError
from backend.developer.store import DeveloperRecord, record_key
from backend.qa import QaSettings
from backend.qa.review import MAX_RECHECKS, STALE_RECHECK, QaReviewError
from backend.security.gate import GateState
from backend.security.gate.gate import GateInput, check_gate
from backend.shared.models import QAStatus
from backend.shared.settings import Settings

REPO, PR, REV = "demo/maktabati", 7, "a4c91e8"
URL = f"/qa/reports/{REPO}/{PR}"
QA = {"Authorization": "Bearer t-qa"}
DEV = {"Authorization": "Bearer t-dev"}
SEC = {"Authorization": "Bearer t-sec"}
SYS = {"Authorization": "Bearer t-sys"}
CARD, NEW = "[data-testid=book-card]", "[data-testid=book-item]"


class FakeGitHub:
    def __init__(self, head=REV):
        self.head = head

    def head_sha(self, repo, pull_request):
        if isinstance(self.head, Exception):
            raise self.head
        return self.head


@pytest.fixture()
def app(tmp_path):
    settings = Settings(api_token="t-sys", users="sara:qa:t-qa,ali:developer:t-dev,noor:security:t-sec",
                        policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml"))
    app = create_app(settings, tmp_path, QaSettings())
    app.state.qa_review.github = FakeGitHub()
    return app


@pytest.fixture()
def client(app):
    return TestClient(app)


def healed_finding(name, commit=REV):
    f = problem(f"ما تحقق المتطلب: {name}", file_path="demo_app/app.py", check_id=name)
    heal = {"selectors": {CARD: NEW}, "diff": "--- a/x\n+++ b/x\n", "commit": commit, "proven": True, "after": "ينجح"}
    return f.model_copy(update={"raw_report": {**f.raw_report, "kind": "test", "heal": heal}})


def seed(app, status="ready_for_qa_review", revision=REV, findings=()):
    store = app.state.developer_service.store
    store.save(DeveloperRecord(release_id=record_key(REPO, PR), repository=REPO, pull_request=PR,
                               revision=revision, status=status, findings=list(findings)))


def decide(client, decision="approved", revision=REV, reason="", headers=QA):
    return client.post(f"{URL}/decision", json={"revision": revision, "decision": decision, "reason": reason},
                       headers=headers)


def qa_status(client):
    return QAStatus.model_validate(client.get(f"/qa/status/{REPO}/{PR}", headers=DEV).json())


def gate(status: QAStatus, commit=REV):
    return check_gate(GateInput(commit=commit, head_commit=commit, qa_scanned_commit=status.scanned_commit,
                                qa_passed=status.passed, qa_approved_commit=status.approved_commit))


# --- حالة QA للبوابة ---

def test_no_scan_means_an_empty_status_and_the_gate_waits_for_the_scan(client):
    assert qa_status(client) == QAStatus()
    assert gate(qa_status(client)).state is GateState.SCANNING


@pytest.mark.parametrize("dev_status", ["running", "check_error", "error", "qa_not_connected"])
def test_a_revision_without_a_finished_qa_scan_is_not_scanned(app, client, dev_status):
    seed(app, dev_status)
    assert qa_status(client) == QAStatus()


def test_a_passing_scan_waits_for_the_qa_reviewer_then_the_gate_moves_to_security(app, client):
    seed(app)
    assert qa_status(client) == QAStatus(scanned_commit=REV, passed=True)
    assert gate(qa_status(client)).waiting_on == "qa"
    assert decide(client).status_code == 200
    assert qa_status(client) == QAStatus(scanned_commit=REV, passed=True, approved_commit=REV)
    result = gate(qa_status(client))
    assert result.state is GateState.SCANNING and "الأمن" in result.reasons[0]  # QA خلص، دور الأمن


def test_a_failing_scan_is_rejected_by_the_gate_and_cannot_be_approved(app, client):
    seed(app, "needs_fix")
    assert qa_status(client) == QAStatus(scanned_commit=REV, passed=False)
    assert gate(qa_status(client)).state is GateState.REJECTED
    r = decide(client)
    assert r.status_code == 409 and "ما نجح" in r.json()["detail"]


def test_a_rejection_needs_a_reason_and_fails_qa_for_that_revision(app, client):
    seed(app)
    assert decide(client, "rejected").status_code == 409
    assert decide(client, "rejected", reason="زر الدفع مكانه غلط").status_code == 200
    assert qa_status(client).passed is False and gate(qa_status(client)).state is GateState.REJECTED


def test_one_decision_per_revision(app, client):
    seed(app)
    assert decide(client).status_code == 200
    assert decide(client, "rejected", reason="غيرت رأيي").status_code == 409


def test_a_new_commit_drops_the_old_approval(app, client):
    seed(app)
    decide(client)
    seed(app, revision="b7d21f0")
    app.state.qa_review.github.head = "b7d21f0"
    assert qa_status(client) == QAStatus(scanned_commit="b7d21f0", passed=True)
    assert gate(qa_status(client), "b7d21f0").waiting_on == "qa"


@pytest.mark.parametrize("head", ["ffffffff", GitHubError("down")])
def test_a_decision_needs_the_shown_revision_to_still_be_the_pr_head(app, client, head):
    seed(app)
    assert decide(client, revision="0000000").status_code == 409
    app.state.qa_review.github.head = head
    assert decide(client).status_code == 409
    assert qa_status(client).approved_commit == ""


@pytest.mark.parametrize("headers, code", [(DEV, 403), (SEC, 403), (SYS, 403), ({}, 401)])
def test_only_a_qa_reviewer_decides(app, client, headers, code):
    seed(app)
    assert decide(client, headers=headers).status_code == code


def test_the_report_is_for_qa_security_and_the_system_not_developers(app, client):
    seed(app, "needs_fix", findings=[healed_finding("search_finds")])
    assert client.get(URL, headers=DEV).status_code == 403
    body = client.get(URL, headers=QA).json()
    assert body["revision"] == REV and body["findings"][0]["kind"] == "test"
    assert client.get(URL, headers=SEC).status_code == 200


def test_the_name_logged_is_the_reviewer_from_the_token(app, client):
    seed(app)
    decide(client)
    assert client.get(URL, headers=QA).json()["decision"]["by"] == "sara"


def test_the_queue_lists_scanned_requests_with_their_qa_state(app, client):
    seed(app, "needs_fix", findings=[healed_finding("search_finds")])
    store = app.state.developer_service.store
    store.save(DeveloperRecord(release_id=record_key(REPO, 8), repository=REPO, pull_request=8, revision="b1",
                               status="scanning"))
    assert client.get("/qa/reports", headers=DEV).status_code == 403
    [row] = client.get("/qa/reports", headers=QA).json()
    assert (row["pull_request"], row["revision"], row["heals"], row["findings"]) == (PR, REV, 1, 1)
    assert row["qa"]["passed"] is False and row["decision"] == "" and row["kinds"] == {"test": 1}
    assert client.get(URL, headers=QA).json()["findings"][0]["expected"] == ""


# --- إصلاح الاختبارات ---

def heal_decision(client, fingerprint, decision="approved", revision=REV, headers=QA):
    return client.post(f"{URL}/heals/decision", headers=headers,
                       json={"revision": revision, "fingerprint": fingerprint, "decision": decision})


def test_one_heal_shared_by_two_findings_is_shown_once_and_approved_once(app, client):
    a, b = healed_finding("search_finds"), healed_finding("search_resists_sql_injection")
    seed(app, "needs_fix", findings=[a, b])
    (heal,) = client.get(URL, headers=QA).json()["heals"]
    assert heal["selectors"] == {CARD: NEW} and heal["checks"] == sorted([a.name, b.name])
    assert heal_decision(client, heal["fingerprint"]).status_code == 200
    assert client.get(URL, headers=QA).json()["heals"] == []
    approved = client.get("/qa/heals", headers=QA).json()
    assert approved[CARD]["new"] == NEW and approved[CARD]["by"] == "sara" and approved[CARD]["commit"] == REV
    assert app.state.qa_review.heals.selectors() == {CARD: NEW}
    assert heal_decision(client, b.fingerprint).status_code == 409  # نفس الإصلاح انقرر عليه


def test_a_rejected_heal_changes_nothing(app, client):
    f = healed_finding("search_finds")
    seed(app, "needs_fix", findings=[f])
    assert heal_decision(client, f.fingerprint, "rejected").status_code == 200
    assert app.state.qa_review.heals.selectors() == {} and client.get(URL, headers=QA).json()["heals"] == []


def test_a_heal_from_an_older_commit_or_unproven_is_never_offered(app, client):
    old = healed_finding("search_finds", commit="0000000")
    unproven = problem("x", check_id="y").model_copy(update={"raw_report": {"kind": "test", "heal_note": "لا"}})
    seed(app, "needs_fix", findings=[old, unproven])
    assert client.get(URL, headers=QA).json()["heals"] == []
    assert heal_decision(client, old.fingerprint).status_code == 409


def test_only_a_qa_reviewer_approves_a_heal_and_it_can_be_revoked(app, client):
    f = healed_finding("search_finds")
    seed(app, "needs_fix", findings=[f])
    assert heal_decision(client, f.fingerprint, headers=DEV).status_code == 403
    assert heal_decision(client, f.fingerprint).status_code == 200
    assert client.post("/qa/heals/revoke", json={"selector": CARD}, headers=SEC).status_code == 403
    assert client.post("/qa/heals/revoke", json={"selector": CARD}, headers=QA).status_code == 200
    assert app.state.qa_review.heals.selectors() == {}
    assert client.post("/qa/heals/revoke", json={"selector": CARD}, headers=QA).status_code == 404


def test_bad_repository_names_are_refused(client):
    assert client.get("/qa/status/../x/7", headers=DEV).status_code in (400, 404)
    assert client.get("/qa/status/a/b/0", headers=DEV).status_code == 400


# --- إعادة الفحص بعد اعتماد إصلاح اختبار ---

class FakeQa:
    """بدل خدمة الفحص: يرجّع نتيجة جاهزة، أو يرمي الخطأ."""

    def __init__(self, result):
        self.result, self.calls = result, []

    def check_revision(self, submission, *, heal=True):
        self.calls.append((submission, heal))
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def approved_heal(app, client, result=CheckRun(CheckStatus.PASSED)):
    f = healed_finding("search_finds")
    seed(app, "needs_fix", findings=[f])
    app.state.qa_review.qa = FakeQa(result)
    assert heal_decision(client, f.fingerprint).status_code == 200


def recheck(client, revision=REV, headers=QA):
    return client.post(f"{URL}/recheck", json={"revision": revision}, headers=headers)


def test_a_passing_recheck_after_an_approved_heal_lets_the_reviewer_approve(app, client):
    approved_heal(app, client)
    assert qa_status(client).passed is False
    r = recheck(client)
    assert r.status_code == 202 and r.json()["status"] == "running"
    assert app.state.qa_review.qa.calls == [(Submission(REPO, REV, PR), False)]
    assert client.get(URL, headers=QA).json()["recheck"]["status"] == "passed"
    assert qa_status(client) == QAStatus(scanned_commit=REV, passed=True)
    assert decide(client).status_code == 200
    assert gate(qa_status(client)).state is GateState.SCANNING  # QA خلص، دور الأمن


def test_a_failing_recheck_keeps_qa_failed_and_shows_what_still_fails(app, client):
    left = problem("ما تحقق المتطلب: الجلسة", check_id="session_expires_after_inactivity")
    approved_heal(app, client, CheckRun(CheckStatus.FAILED, findings=(left,)))
    recheck(client)
    body = client.get(URL, headers=QA).json()
    assert body["recheck"]["status"] == "failed"
    assert [f["name"] for f in body["recheck"]["findings"]] == ["session_expires_after_inactivity"]
    assert qa_status(client).passed is False and decide(client).status_code == 409


@pytest.mark.parametrize("result", [CheckRun(CheckStatus.ERROR, details=("التطبيق ما اشتغل",)), RuntimeError("boom")])
def test_a_recheck_that_cannot_run_changes_nothing(app, client, result):
    approved_heal(app, client, result)
    recheck(client)
    assert client.get(URL, headers=QA).json()["recheck"]["status"] == "error"
    assert qa_status(client).passed is False


def test_a_recheck_whose_pr_moved_meanwhile_is_not_counted(app, client):
    approved_heal(app, client)

    class MovesDuringScan(FakeQa):
        def check_revision(self, submission, *, heal=True):
            app.state.qa_review.github.head = "b7d21f0"
            return super().check_revision(submission, heal=heal)
    app.state.qa_review.qa = MovesDuringScan(CheckRun(CheckStatus.PASSED))
    recheck(client)
    assert client.get(URL, headers=QA).json()["recheck"]["status"] == "error"
    assert qa_status(client).passed is False


def test_a_recheck_needs_an_approved_heal_on_this_revision(app, client):
    seed(app, "needs_fix", findings=[healed_finding("search_finds")])
    app.state.qa_review.qa = FakeQa(CheckRun(CheckStatus.PASSED))
    r = recheck(client)
    assert r.status_code == 409 and "اعتماد إصلاح اختبار" in r.json()["detail"]


def test_a_recheck_needs_qa_to_be_connected(app, client):
    approved_heal(app, client)
    app.state.qa_review.qa = None
    assert recheck(client).status_code == 409


def test_only_a_qa_reviewer_starts_a_recheck_on_the_current_revision(app, client):
    approved_heal(app, client)
    assert recheck(client, headers=DEV).status_code == 403
    assert recheck(client, revision="0000000").status_code == 409
    assert app.state.qa_review.qa.calls == []


def test_one_running_recheck_at_a_time_unless_it_was_cut_off(app, client):
    approved_heal(app, client)
    review = app.state.qa_review
    review.start_recheck(REPO, PR, REV, "sara")
    with pytest.raises(QaReviewError, match="شغالة"):
        review.start_recheck(REPO, PR, REV, "sara")
    rec = review.store.get(record_key(REPO, PR))
    rec.rechecks[-1].at = (datetime.now(UTC) - STALE_RECHECK - timedelta(minutes=1)).isoformat(timespec="seconds")
    review.store.save(rec)
    assert review.start_recheck(REPO, PR, REV, "sara").status == "running"


def test_a_recheck_of_an_old_commit_does_not_count_for_the_new_one(app, client):
    approved_heal(app, client)
    recheck(client)
    seed(app, "needs_fix", revision="b7d21f0")
    assert qa_status(client) == QAStatus(scanned_commit="b7d21f0", passed=False)


def test_revoking_the_heal_drops_the_recheck_that_used_it(app, client):
    approved_heal(app, client)
    recheck(client)
    assert qa_status(client).passed is True
    assert client.post("/qa/heals/revoke", json={"selector": CARD}, headers=QA).status_code == 200
    assert qa_status(client).passed is False and decide(client).status_code == 409


def test_a_recheck_needs_the_heal_to_still_be_approved(app, client):
    approved_heal(app, client)
    client.post("/qa/heals/revoke", json={"selector": CARD}, headers=QA)
    r = recheck(client)
    assert r.status_code == 409 and "انلغى" in r.json()["detail"]


def test_heals_that_change_during_the_recheck_make_it_an_error(app, client):
    approved_heal(app, client)

    class RevokedDuringScan(FakeQa):
        def check_revision(self, submission, *, heal=True):
            app.state.qa_review.heals.remove(CARD)
            return super().check_revision(submission, heal=heal)
    app.state.qa_review.qa = RevokedDuringScan(CheckRun(CheckStatus.PASSED))
    recheck(client)
    assert client.get(URL, headers=QA).json()["recheck"]["status"] == "error"


def test_rechecks_are_limited_per_revision(app, client):
    approved_heal(app, client, CheckRun(CheckStatus.FAILED))
    for _ in range(MAX_RECHECKS):
        assert recheck(client).status_code == 202
    r = recheck(client)
    assert r.status_code == 409 and "حد إعادة الفحص" in r.json()["detail"]


def test_a_damaged_heals_file_is_a_clear_server_error_and_never_counts_a_recheck(app, client):
    approved_heal(app, client)
    recheck(client)
    app.state.qa_review.heals.path.write_text("{not json", encoding="utf-8")
    assert client.get("/qa/heals", headers=QA).status_code == 503
    assert client.post("/qa/heals/revoke", json={"selector": CARD}, headers=QA).status_code == 503
    assert decide(client).status_code == 503
    assert qa_status(client).passed is False  # الحالة تنقرأ، بس إعادة الفحص ما تنحسب
    assert client.get(URL, headers=QA).status_code == 200


def test_two_reviewers_deciding_at_the_same_moment_record_one_decision(app):
    seed(app)
    review = app.state.qa_review
    slow = FakeGitHub()
    slow.head_sha = lambda repo, pr: (time.sleep(0.05), REV)[1]  # يوسّع نافذة السباق
    review.github = slow
    results = []

    def attempt(decision, reason):
        try:
            review.decide(REPO, PR, REV, decision, "sara", reason)
            results.append("ok")
        except QaReviewError:
            results.append("refused")
    threads = [threading.Thread(target=attempt, args=a) for a in [("approved", ""), ("rejected", "سبب")] * 3]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == ["ok"] + ["refused"] * 5
    assert len(review.store.get(record_key(REPO, PR)).decisions) == 1
