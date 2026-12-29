# اختبارات مقترحي الإصلاح (المكتبات والكود) والإثبات.
import json
import subprocess
from contextlib import contextmanager
from pathlib import Path

import pytest

from backend.security.fix import Before, CodeProposer, LibraryProposer, make_prove, redact
from backend.security.scanners.fingerprint import fingerprint
from backend.shared.fix import BadProposal, CannotPropose, Sandbox, SandboxUnavailable, apply_diff, propose_and_prove
from backend.security.verifier import check_diff
from tests.security.helpers import finding


def lib(fixed, installed="0.12.2", name="flask", fp="F-1"):
    return finding(fp, tool="trivy", name="CVE-1", file="requirements.txt", line=None, package=name,
                   installed_version=installed, fixed_version=fixed)


def project(tmp_path, text="flask==0.12.2\nclick==8.0  # cli\nrequests>=2\n"):
    (tmp_path / "requirements.txt").write_text(text, encoding="utf-8")
    return tmp_path


# --- المكتبات ---

def test_library_upgrade_picks_the_lowest_fixed_version_and_keeps_other_lines(tmp_path):
    diff = LibraryProposer().propose([lib("0.12.3, 1.0.1")], project(tmp_path), [])
    apply_diff(tmp_path, diff)
    assert (tmp_path / "requirements.txt").read_text() == "flask==0.12.3\nclick==8.0  # cli\nrequests>=2\n"


def test_several_findings_of_one_package_use_the_highest_needed_version(tmp_path):
    diff = LibraryProposer().propose([lib("0.12.3", fp="F-1"), lib("1.0.1, 2.0.0", fp="F-2")], project(tmp_path), [])
    assert "+flask==1.0.1" in diff


def test_a_branch_fix_below_the_installed_version_is_not_used(tmp_path):
    diff = LibraryProposer().propose([lib("0.11.1, 1.0.0")], project(tmp_path), [])
    assert "+flask==1.0.0" in diff


def test_no_fixed_version_cannot_be_proposed(tmp_path):
    with pytest.raises(CannotPropose):
        LibraryProposer().propose([lib("")], project(tmp_path), [])


def test_package_not_pinned_with_double_equals_cannot_be_proposed(tmp_path):
    with pytest.raises(CannotPropose):
        LibraryProposer().propose([lib("3.0", installed="2.0", name="requests")], project(tmp_path), [])


def test_library_diff_passes_the_forbidden_change_check(tmp_path):
    assert check_diff(LibraryProposer().propose([lib("0.12.3")], project(tmp_path), [])) == []


# --- الكود ---

SRC = "import db\n\n\ndef find(name):\n    return db.execute('SELECT * FROM t WHERE n=' + name)\n\n\nPASSWORD = 'hunter2'\n"
OLD = "db.execute('SELECT * FROM t WHERE n=' + name)"
NEW = "db.execute('SELECT * FROM t WHERE n=?', (name,))"


def code_finding():
    return finding("F-9", file="app.py", line=5, name="python.sqli", cwe="CWE-89", description="SQL injection")


def edits(*pairs):
    return json.dumps({"edits": [{"old": o, "new": n} for o, n in pairs]})


def src_project(tmp_path):
    (tmp_path / "app.py").write_text(SRC, encoding="utf-8")
    return tmp_path


def test_secrets_are_hidden_before_anything_is_sent():
    out = redact(SRC + "api_key = \"sk-123\"\nDB_TOKEN: abc\n")
    assert "hunter2" not in out and "sk-123" not in out and "abc" not in out and "***REDACTED***" in out
    assert "db.execute" in out


def test_code_fix_builds_a_diff_from_the_models_edits(tmp_path):
    seen = {}

    def complete(system, user):
        seen["user"] = user
        return edits((OLD, NEW))

    diff = CodeProposer(complete).propose([code_finding()], src_project(tmp_path), [])
    assert "hunter2" not in seen["user"] and "line 5: python.sqli" in seen["user"]
    apply_diff(tmp_path, diff)
    assert NEW in (tmp_path / "app.py").read_text() and "hunter2" in (tmp_path / "app.py").read_text()


def test_previous_failures_are_sent_back_to_the_model(tmp_path):
    seen = {}
    CodeProposer(lambda s, u: seen.setdefault("u", u) and edits((OLD, NEW))).propose(
        [code_finding()], src_project(tmp_path), ["الثغرة باقية"])
    assert "الثغرة باقية" in seen["u"]


def test_reply_in_a_code_fence_is_accepted(tmp_path):
    reply = "```json\n" + edits((OLD, NEW)) + "\n```"
    assert NEW in CodeProposer(lambda s, u: reply).propose([code_finding()], src_project(tmp_path), [])


@pytest.mark.parametrize("reply", ["not json", edits(("لا يوجد", "x")), edits(("db", "x"))])
def test_a_bad_reply_is_a_bad_proposal_not_a_crash(tmp_path, reply):
    with pytest.raises(BadProposal):
        CodeProposer(lambda s, u: reply).propose([code_finding()], src_project(tmp_path), [])


def test_secret_or_library_findings_are_not_sent_to_the_model(tmp_path):
    with pytest.raises(CannotPropose):
        CodeProposer(lambda s, u: "").propose([lib("1.0")], src_project(tmp_path), [])


# --- الإثبات (بسَنْدبوكس مزيّف، بدون Docker) ---

class FakeSandbox(Sandbox):
    def __init__(self, trivy, semgrep, tests_rc=0, docker_ok=True):
        super().__init__()
        self.trivy, self.semgrep, self.tests_rc, self.docker_ok, self.ran = trivy, semgrep, tests_rc, docker_ok, []

    def check_available(self):
        if not self.docker_ok:
            raise SandboxUnavailable("Docker غير متوفر")

    def run(self, workdir, command, **kw):
        from backend.shared.fix.sandbox import CommandResult
        self.ran.append(command[0] if command[0] != "python" else "pytest")
        if command[:2] == ["trivy", "version"]:
            return CommandResult(0, json.dumps({"Version": "0.1", "VulnerabilityDB": {"UpdatedAt": "t1"}}), "")
        if command[0] == "trivy":
            return CommandResult(0, json.dumps(self.trivy), "")
        if command[0] == "semgrep":
            return CommandResult(0, json.dumps(self.semgrep(workdir)), "")
        if command[0] == "pip":
            return CommandResult(0, "", "")
        return CommandResult(self.tests_rc, "FAILED test_x", "")


def trivy_data(version):
    return {"Results": [{"Target": "requirements.txt", "Packages": [{"Name": "flask", "Version": version}],
            "Vulnerabilities": [{"VulnerabilityID": "CVE-1", "PkgName": "flask", "InstalledVersion": version,
                                 "FixedVersion": "0.12.3", "Severity": "HIGH"}] if version == "0.12.2" else []}]}


def semgrep_none(workdir):
    return {"results": [], "errors": []}


def old_lib():
    fp = fingerprint("trivy", "CVE-1", "requirements.txt", "flask==0.12.2")
    return finding(fp, tool="trivy", name="CVE-1", file="requirements.txt", line=None, package="flask",
                   installed_version="0.12.2", fixed_version="0.12.3")


def prove_with(sb, tmp_path):
    f = old_lib()
    before = Before([f], {"trivy-db": "t1"}, {"flask==0.12.2"})
    return make_prove(sb, before, {f.fingerprint}, "c1", tmp_path / "rules")


def test_a_real_library_fix_is_proven_end_to_end_with_the_engine(tmp_path):
    proj = project(tmp_path / "p") if (tmp_path / "p").mkdir() is None else None
    sb = FakeSandbox(trivy_data("0.12.3"), semgrep_none)
    r = propose_and_prove([old_lib()], proj, commit="c1", proposer=LibraryProposer(),
                          prove=prove_with(sb, tmp_path), check_diff=lambda d: [f.detail for f in check_diff(d)])
    assert r.proven and "+flask==0.12.3" in r.diff
    assert (proj / "requirements.txt").read_text().startswith("flask==0.12.2")  # الأصل ما تغيّر


def test_a_fix_that_leaves_the_vulnerability_fails_with_the_reason(tmp_path):
    proj = project(tmp_path / "p") if (tmp_path / "p").mkdir() is None else None
    sb = FakeSandbox(trivy_data("0.12.2"), semgrep_none)
    failures = prove_with(sb, tmp_path)(proj, "")
    assert failures and "ما انقفلت" in failures[0]


def test_failing_project_tests_fail_the_proof(tmp_path):
    proj = project(tmp_path / "p") if (tmp_path / "p").mkdir() is None else None
    (proj / "tests").mkdir()
    sb = FakeSandbox(trivy_data("0.12.3"), semgrep_none, tests_rc=1)
    failures = prove_with(sb, tmp_path)(proj, "")
    assert failures and "اختبارات المشروع فشلت" in failures[0]
    assert sb.ran.index("trivy") < sb.ran.index("pip")  # الفحص قبل تثبيت المكتبات


def test_unavailable_docker_stops_with_a_clear_message(tmp_path):
    proj = project(tmp_path / "p") if (tmp_path / "p").mkdir() is None else None
    sb = FakeSandbox(trivy_data("0.12.3"), semgrep_none, docker_ok=False)
    with pytest.raises(SandboxUnavailable):
        prove_with(sb, tmp_path)(proj, "")


def test_semgrep_paths_inside_the_container_are_mapped_back(tmp_path):
    proj = tmp_path / "p"
    proj.mkdir()
    (proj / "app.py").write_text("a = 1\nq = 'x' + name\n", encoding="utf-8")

    def semgrep(work):
        return {"results": [{"check_id": "r.python.sqli", "path": "/work/app.py", "start": {"line": 2}, "end": {"line": 2},
                             "extra": {"severity": "ERROR", "message": "m", "metadata": {}}}], "errors": []}

    fp = fingerprint("semgrep", "python.sqli", "app.py", "q = 'x' + name")
    old = finding(fp, file="app.py", line=2, name="python.sqli")
    sb = FakeSandbox({"Results": []}, semgrep)
    failures = make_prove(sb, Before([old], {}, set()), {fp}, "c1", tmp_path / "rules")(proj, "")
    assert failures and "ما انقفلت" in failures[0]  # نفس البصمة، فعرفناها: الأسطر انقرأت صح


def test_redact_hides_known_secret_formats_whatever_the_variable_name():
    from backend.security.fix.code import redact
    text = 'AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE"\nx = {"k": "ghp_abcdefghijklmnopqrstuvwx"}\nname = "ok"'
    out = redact(text)
    assert "AKIA" not in out and "ghp_" not in out and 'name = "ok"' in out


def test_redact_hides_private_key_blocks_and_trivy_flagged_lines():
    from backend.security.fix.code import redact
    text = "a = 1\n-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----\nb = 'hidden'\nc = 3"
    out = redact(text, {5}).split("\n")
    assert "MIIabc" not in "\n".join(out) and out[4] == "***REDACTED***" and out[5] == "c = 3"


def test_provider_failure_becomes_a_clear_stop_not_a_crash(tmp_path):
    import urllib.error
    import pytest
    from backend.security.fix.code import CodeProposer
    from backend.shared.fix import CannotPropose
    from tests.security.helpers import finding
    (tmp_path / "app.py").write_text("x = 1\n")

    def down(system, user):
        raise urllib.error.HTTPError("u", 403, "Forbidden", {}, None)

    with pytest.raises(CannotPropose, match="403"):
        CodeProposer(down).propose([finding(file="app.py", line=1)], tmp_path, [])


def test_library_proposer_steps_up_to_a_higher_fixed_version_after_a_failure(tmp_path):
    from backend.security.fix import LibraryProposer
    from tests.security.helpers import finding
    (tmp_path / "requirements.txt").write_text("flask==0.12.2\n")
    old = finding("F-1", tool="trivy", file="requirements.txt", package="flask", installed_version="0.12.2", fixed_version="2.3.2, 2.2.5")
    low = finding("F-2", severity="low", tool="trivy", file="requirements.txt", package="flask", installed_version="0.12.2", fixed_version="3.1.3")
    p = LibraryProposer()
    p.extra_findings = [old, low]
    assert "+flask==2.2.5" in p.propose([old], tmp_path, [])
    assert "+flask==2.3.2" in p.propose([old], tmp_path, ["اختبارات فشلت"])
    assert "+flask==3.1.3" in p.propose([old], tmp_path, ["اختبارات فشلت"])


def test_library_proposer_stops_when_there_is_no_higher_version(tmp_path):
    import pytest
    from backend.security.fix import LibraryProposer
    from backend.shared.fix import CannotPropose
    from tests.security.helpers import finding
    (tmp_path / "requirements.txt").write_text("requests==2.19.0\n")
    f = finding("F-1", tool="trivy", file="requirements.txt", package="requests", installed_version="2.19.0", fixed_version="2.20.0")
    p = LibraryProposer()
    p.extra_findings = [f]
    p.propose([f], tmp_path, [])
    with pytest.raises(CannotPropose):
        p.propose([f], tmp_path, ["فشل"])


def test_library_fix_keeps_windows_line_endings_and_explains_itself(tmp_path):
    from backend.shared.fix import apply_diff
    (tmp_path / "requirements.txt").write_bytes(b"flask==0.12.2\r\nclick==8.0\r\n")
    proposer = LibraryProposer()
    diff = proposer.propose([old_lib()], tmp_path, [])
    apply_diff(tmp_path, diff)
    assert (tmp_path / "requirements.txt").read_bytes() == b"flask==0.12.3\r\nclick==8.0\r\n"
    assert "flask 0.12.3" in proposer.explain_fix(diff)


def test_tests_of_an_app_in_a_subfolder_are_part_of_the_proof(tmp_path):
    from backend.security.fix.prove import tested_apps
    (tmp_path / "docs").mkdir()
    (tmp_path / "shop" / "tests").mkdir(parents=True)
    assert tested_apps(tmp_path) == [tmp_path / "shop"]
    (tmp_path / "tests").mkdir()
    assert tested_apps(tmp_path) == [tmp_path]
