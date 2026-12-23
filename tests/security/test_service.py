# اختبارات خدمة الأمن والـ API (بأدوات مزيّفة، بدون Trivy وSemgrep وDocker).
from dataclasses import dataclass, field
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.security.policy import Policy
from backend.security.scanners import ToolError
from backend.security.service import QAStatus, SecurityError, SecurityService
from backend.security.store import SecurityStore
from backend.shared.settings import Settings
from tests.security.helpers import finding

C1, C2 = "a" * 40, "b" * 40


@dataclass
class FakeResult:
    findings: list
    versions: dict = field(default_factory=dict)
    components: set = field(default_factory=set)
    raw: str = "{}"


class FakeTool:
    def __init__(self, name, findings=(), error=None):
        self.name, self.findings, self.error = name, list(findings), error

    def scan(self, target):
        if self.error:
            raise ToolError(self.name, self.error)
        return FakeResult(self.findings, {self.name: "1"}, {"flask==0.12.2"} if self.name == "trivy" else set())


def service(tmp_path, trivy=None, semgrep=None, **kw):
    return SecurityService(SecurityStore(tmp_path / "s"), Policy(block_on=["high"]),
                           trivy=trivy or FakeTool("trivy"), semgrep=semgrep or FakeTool("semgrep"), **kw)


HIGH = finding("F-1", "high", "high", tool="semgrep")
MED = finding("F-2", "high", "medium", tool="semgrep")


def test_scan_stores_findings_reports_and_decides(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [HIGH]))
    out = s.scan("r1", C1, tmp_path)
    assert (out.findings, out.blocking, out.decision) == (1, 1, "fail")
    rec = s.get("r1")
    assert rec.scanned_commit == C1 and set(rec.reports) == {"trivy", "semgrep"} and rec.components == ["flask==0.12.2"]


def test_tool_that_did_not_run_gives_no_decision_and_is_named(tmp_path):
    s = service(tmp_path, trivy=FakeTool("trivy", error="غير مثبّت"))
    out = s.scan("r1", C1, tmp_path)
    assert out.decision is None and out.tools_not_run == ["trivy"]
    g = s.gate("r1", C1, QAStatus(scanned_commit=C1, passed=True, approved_commit=C1))
    assert g.state.value == "rejected" and g.reasons == ["trivy ما اشتغل"]


def test_exception_for_medium_unblocks_and_is_logged(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [MED]))
    s.scan("r1", C1, tmp_path)
    s.request_exception("r1", "F-2", "محمد")
    out = s.grant_exception("r1", "F-2", "ما يوصله مستخدم", "سارة")
    rec = s.get("r1")
    assert out.decision == "pass" and rec.history[-1].kind == "exception"
    assert rec.exception_requests["F-2"].status == "approved" and rec.exception_requests["F-2"].decided_by == "سارة"


def test_security_cannot_grant_an_exception_nobody_requested(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [MED]))
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.grant_exception("r1", "F-2", "x", "سارة")


def test_exception_request_only_for_levels_the_policy_accepts(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [HIGH]))
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.request_exception("r1", "F-1", "محمد")


def test_exception_request_can_be_rejected_and_asked_again(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [MED]))
    s.scan("r1", C1, tmp_path)
    s.request_exception("r1", "F-2", "محمد")
    with pytest.raises(SecurityError):
        s.request_exception("r1", "F-2", "محمد")  # طلب قائم
    s.reject_exception_request("r1", "F-2", "سارة")
    assert s.get("r1").exception_requests["F-2"].status == "rejected"
    with pytest.raises(SecurityError):
        s.grant_exception("r1", "F-2", "", "سارة")  # الطلب انرفض
    s.request_exception("r1", "F-2", "محمد")  # يقدر يطلب من جديد
    assert s.get("r1").exception_requests["F-2"].status == "pending"


def test_exception_for_unknown_finding_is_refused(tmp_path):
    s = service(tmp_path)
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.grant_exception("r1", "F-404", "x", "y")


def test_new_commit_voids_approvals_and_exceptions(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [MED]))
    s.scan("r1", C1, tmp_path)
    s.request_exception("r1", "F-2", "محمد")
    s.grant_exception("r1", "F-2", "مبرر", "سارة")
    s.approve("r1", "سارة")
    out = s.scan("r1", C2, tmp_path)
    rec = s.get("r1")
    assert out.decision == "fail" and rec.exceptions == {} and rec.exception_requests == {} and rec.approved_commit == ""
    assert any(e.kind == "new_commit" for e in rec.history)


def test_cannot_approve_while_a_vulnerability_blocks(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [HIGH]))
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.approve("r1", "سارة")


def test_reject_needs_a_reason(tmp_path):
    s = service(tmp_path)
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.reject("r1", "سارة", "  ")


def test_full_happy_path_reaches_ready_and_a_new_commit_closes_it(tmp_path):
    s = service(tmp_path)
    qa = QAStatus(scanned_commit=C1, passed=True, approved_commit=C1)
    s.scan("r1", C1, tmp_path)
    assert s.gate("r1", C1, qa).waiting_on == "security"
    s.approve("r1", "سارة")
    assert s.gate("r1", C1, qa).state.value == "ready"
    assert s.gate("r1", C2, qa).state.value == "scanning"  # commit جديد: الفحوصات والموافقات القديمة ما تكفي


def test_developer_cannot_approve_an_unproven_fix(tmp_path):
    from backend.shared.models import FixProposal
    s = service(tmp_path, semgrep=FakeTool("semgrep", [HIGH]))
    s.scan("r1", C1, tmp_path)
    rec = s.get("r1")
    rec.fixes["x"] = FixProposal(fingerprints=["F-1"], commit=C1, proven=False)
    s.store.save(rec)
    with pytest.raises(SecurityError):
        s.developer_decision("r1", "x", "approved", "هنا")


def test_proven_fix_waits_for_the_developer_in_the_gate(tmp_path):
    from backend.shared.models import FixProposal
    s = service(tmp_path)
    s.scan("r1", C1, tmp_path)
    rec = s.get("r1")
    rec.fixes["x"] = FixProposal(fingerprints=["F-1"], commit=C1, proven=True, diff="d")
    s.store.save(rec)
    qa = QAStatus(scanned_commit=C1, passed=True, approved_commit=C1)
    assert s.gate("r1", C1, qa).waiting_on == "developer"
    s.developer_decision("r1", "x", "rejected", "هنا")
    assert s.gate("r1", C1, qa).waiting_on == "security"


def test_fix_without_a_sandbox_is_refused_clearly(tmp_path):
    s = service(tmp_path, semgrep=FakeTool("semgrep", [HIGH]))
    s.scan("r1", C1, tmp_path)
    with pytest.raises(SecurityError):
        s.propose_fix("r1", tmp_path)


def test_release_id_is_validated(tmp_path):
    with pytest.raises(ValueError):
        SecurityStore(tmp_path).get("../etc/passwd")


# --- الـ API ---

@pytest.fixture
def client(tmp_path):
    app = create_app(Settings(api_token="tok", users="sara:security:ts,hana:developer:td",
                              policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml")), tmp_path)
    app.state.security_service.trivy = FakeTool("trivy")
    app.state.security_service.semgrep = FakeTool("semgrep", [HIGH])
    return TestClient(app)


AUTH = {"Authorization": "Bearer tok"}


def test_api_refuses_without_the_token_and_when_no_token_is_configured(tmp_path):
    app = create_app(Settings(api_token="", policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml")), tmp_path)
    c = TestClient(app)
    assert c.get("/security/r1", headers=AUTH).status_code == 401
    ok = TestClient(create_app(Settings(api_token="tok", policy_path=str(Path(__file__).parents[2] / "config" / "policy.yaml")), tmp_path))
    assert ok.get("/security/r1").status_code == 401
    assert ok.get("/security/r1", headers={"Authorization": "Bearer wrong"}).status_code == 401


def test_api_flow_scan_record_exception_and_gate(client, tmp_path):
    r = client.post("/security/r1/scan", headers=AUTH, json={"commit": C1, "project_dir": str(tmp_path)})
    assert r.status_code == 200 and r.json()["decision"] == "fail"
    rec = client.get("/security/r1", headers=AUTH).json()
    assert rec["findings"][0]["fingerprint"] == "F-1" and "semgrep" in rec["reports"]
    g = client.post("/security/r1/gate", headers=AUTH, json={"head_commit": C1, "qa": {"scanned_commit": C1, "passed": True, "approved_commit": C1}})
    assert g.json()["state"] == "rejected"
    sec, dev = {"Authorization": "Bearer ts"}, {"Authorization": "Bearer td"}
    assert client.post("/security/r1/approve", headers=sec).status_code == 409  # فيه ثغرة موقِفة
    assert client.post("/security/r1/approve", headers=dev).status_code == 403  # المطوّر ما يوافق أمنياً
    assert client.post("/security/r1/approve", headers=AUTH).status_code == 403  # ولا النظام نفسه
    assert client.post("/security/r1/exceptions", headers=dev, json={"fingerprint": "F-1", "justification": "x"}).status_code == 403
    assert client.post("/security/r1/exception-requests", headers=sec, json={"fingerprint": "F-1"}).status_code == 403  # الأمن ما يطلب
    assert client.post("/security/r1/exception-requests", headers=dev, json={"fingerprint": "F-1"}).status_code == 409  # high ما يقبل


def test_api_bad_release_id_is_a_clean_error(client):
    assert client.get("/security/..%2Fx", headers=AUTH).status_code in (400, 404)
