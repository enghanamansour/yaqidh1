# اختبارات البوابة.
from backend.security.gate import GateInput, GateState, check_gate

C = "c" * 40


def ready(**kw):
    base = dict(commit=C, head_commit=C, qa_scanned_commit=C, qa_passed=True, qa_approved_commit=C,
                security_scanned_commit=C, security_passed=True, security_approved_commit=C)
    base.update(kw)
    return GateInput(**base)


def test_everything_in_place_is_ready():
    r = check_gate(ready())
    assert r.state == GateState.READY and r.reasons == ["جاهز للإطلاق"]


def test_old_commit_is_rejected():
    assert check_gate(ready(head_commit="d" * 40)).state == GateState.REJECTED


def test_tool_that_did_not_run_is_rejected_by_name():
    r = check_gate(ready(tools_not_run=["semgrep"]))
    assert r.state == GateState.REJECTED and r.reasons == ["semgrep ما اشتغل"]


def test_scan_of_another_commit_means_still_scanning():
    assert check_gate(ready(security_scanned_commit="d" * 40)).state == GateState.SCANNING
    assert check_gate(ready(qa_scanned_commit="")).state == GateState.SCANNING


def test_failed_qa_or_blocking_vulnerability_is_rejected():
    assert check_gate(ready(qa_passed=False)).state == GateState.REJECTED
    assert check_gate(ready(security_passed=False)).state == GateState.REJECTED
    assert check_gate(ready(security_passed=None)).state == GateState.REJECTED


def test_waiting_names_who():
    r = check_gate(ready(fix_awaiting_developer=True))
    assert (r.state, r.waiting_on) == (GateState.WAITING, "developer")
    r = check_gate(ready(qa_approved_commit=""))
    assert (r.state, r.waiting_on) == (GateState.WAITING, "qa")
    r = check_gate(ready(security_approved_commit=""))
    assert (r.state, r.waiting_on) == (GateState.WAITING, "security")


def test_approval_for_an_older_commit_does_not_count():
    assert check_gate(ready(security_approved_commit="d" * 40)).waiting_on == "security"
    assert check_gate(ready(qa_approved_commit="d" * 40)).waiting_on == "qa"


def test_the_fix_commit_needs_its_own_qa_and_security_scans():
    fix = "f" * 40
    stale = ready(commit=fix, head_commit=fix)  # الفحوصات القديمة لـ commit غيره
    assert check_gate(stale).state == GateState.SCANNING
    # موافقة QA تنتقل للـ commit الجديد من جهة QA إذا فحصها نجح (هذا قرارهم، مو قرار البوابة).
    both = ready(commit=fix, head_commit=fix, qa_scanned_commit=fix, security_scanned_commit=fix, qa_approved_commit=fix)
    assert check_gate(both).waiting_on == "security"  # موافقة الأمن القديمة ما تكفي


def test_security_reviewer_rejection_is_rejected_with_the_reason():
    r = check_gate(ready(security_approved_commit="", security_rejected_commit=C, security_reject_reason="السبب"))
    assert r.state == GateState.REJECTED and r.reasons == ["السبب"]
