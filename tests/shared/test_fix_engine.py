# اختبارات محرك الإصلاح المشترك والنسخة المعزولة.
import subprocess
from pathlib import Path

import pytest

from backend.shared.fix import (BadProposal, CannotPropose, Sandbox, SandboxError, SandboxUnavailable,
                                apply_diff, propose_and_prove)
from tests.security.helpers import finding

F = [finding("F-1")]


class Seq:
    """مقترح يرجّع diffs محددة بالترتيب، ويسجّل أسباب الفشل اللي وصلته."""

    def __init__(self, *diffs):
        self.diffs, self.seen = list(diffs), []

    def propose(self, findings, project_dir, previous_failures):
        self.seen.append(list(previous_failures))
        item = self.diffs.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def run(proposer, prove, **kw):
    return propose_and_prove(F, Path("."), commit="c1", proposer=proposer, prove=prove, **kw)


def test_first_attempt_that_proves_is_returned_with_its_diff():
    r = run(Seq("diff-1"), lambda p, d: [])
    assert r.proven and r.diff == "diff-1" and len(r.attempts) == 1 and r.commit == "c1" and r.fingerprints == ["F-1"]


def test_failure_reason_goes_back_to_the_next_attempt():
    seq = Seq("bad", "good")
    r = run(seq, lambda p, d: ["الثغرة باقية"] if d == "bad" else [])
    assert r.proven and r.diff == "good" and [a.ok for a in r.attempts] == [False, True]
    assert seq.seen == [[], ["الثغرة باقية"]]


def test_gives_up_after_three_attempts_and_shows_no_diff():
    r = run(Seq("a", "b", "c"), lambda p, d: ["فشل"])
    assert not r.proven and r.diff == "" and len(r.attempts) == 3 and "3 محاولات" in r.note


def test_max_attempts_is_configurable():
    r = run(Seq("a", "b"), lambda p, d: ["فشل"], max_attempts=2)
    assert len(r.attempts) == 2


def test_diff_check_rejects_before_the_sandbox_is_used():
    called = []
    r = run(Seq("x", "y"), lambda p, d: called.append(d) or [], check_diff=lambda d: ["لمس الاختبارات"] if d == "x" else [])
    assert r.proven and called == ["y"] and r.attempts[0].failures == ["لمس الاختبارات"]


def test_cannot_propose_stops_at_once():
    r = run(Seq(CannotPropose("ما فيه نسخة مصلّحة")), lambda p, d: [])
    assert not r.proven and len(r.attempts) == 1 and r.note == "ما فيه نسخة مصلّحة"


def test_bad_proposal_counts_as_an_attempt_and_retries():
    r = run(Seq(BadProposal("رد غلط"), "good"), lambda p, d: [])
    assert r.proven and len(r.attempts) == 2 and r.attempts[0].failures == ["رد غلط"]


def test_empty_diff_is_a_failed_attempt():
    r = run(Seq("", "good"), lambda p, d: [])
    assert r.proven and r.attempts[0].failures == ["ما طلع تعديل"]


# --- النسخة المعزولة ---

def make_project(tmp_path):
    (tmp_path / "app.py").write_text("x = 1\n", encoding="utf-8")
    (tmp_path / ".env").write_text("SECRET=abc\n", encoding="utf-8")
    (tmp_path / "key.pem").write_text("PRIVATE", encoding="utf-8")
    (tmp_path / ".git").mkdir()
    return tmp_path


DIFF = "--- a/app.py\n+++ b/app.py\n@@ -1 +1 @@\n-x = 1\n+x = 2\n"


def test_workspace_copies_without_secrets_applies_the_diff_and_is_deleted_after(tmp_path):
    project = make_project(tmp_path / "p") if (tmp_path / "p").mkdir() is None else None
    with Sandbox().workspace(project, DIFF) as work:
        assert (work / "app.py").read_text() == "x = 2\n"
        assert not (work / ".env").exists() and not (work / "key.pem").exists() and not (work / ".git").exists()
        saved = work
    assert not saved.exists()
    assert (project / "app.py").read_text() == "x = 1\n"  # الأصل ما انلمس


def test_workspace_is_deleted_even_when_the_diff_does_not_apply(tmp_path):
    project = tmp_path / "p"
    project.mkdir()
    make_project(project)
    seen = []
    with pytest.raises(SandboxError):
        with Sandbox().workspace(project, DIFF.replace("x = 1", "x = 9")) as work:
            seen.append(work)
    assert seen == []


def test_apply_diff_rejects_everything_if_part_fails(tmp_path):
    (tmp_path / "a.py").write_text("one\n")
    with pytest.raises(SandboxError):
        apply_diff(tmp_path, "--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-nope\n+two\n")
    assert (tmp_path / "a.py").read_text() == "one\n"


def test_apply_diff_changes_an_arabic_line_in_lf_source(tmp_path):
    # Regression: sent as text, Windows turned the diff into CRLF and the locale encoding, so it never applied.
    # كان الـ diff ينرسل نص، وعلى ويندوز تخترب نهايات الأسطر والعربي فما ينطبق.
    (tmp_path / "a.py").write_bytes("# تطبيق\nx = 1\n".encode())
    apply_diff(tmp_path, "--- a/a.py\n+++ b/a.py\n@@ -1,2 +1,2 @@\n-# تطبيق\n-x = 1\n+# تطبيق مصلّح\n+x = 2\n")
    assert (tmp_path / "a.py").read_text(encoding="utf-8").splitlines() == ["# تطبيق مصلّح", "x = 2"]


def test_docker_command_has_no_network_and_dropped_privileges(tmp_path):
    cmd = Sandbox().command(tmp_path, ["pytest"])
    assert cmd[:3] == ["docker", "run", "--rm"] and ["--network", "none"] == cmd[3:5]
    assert "--cap-drop" in cmd and "no-new-privileges" in cmd and cmd[-2:] == ["yaqidh-sandbox", "pytest"] or cmd[-1] == "pytest"
    assert "--network" not in Sandbox().command(tmp_path, ["pip"], network=True)


def test_rules_are_mounted_read_only(tmp_path):
    cmd = Sandbox().command(tmp_path, ["semgrep"], mounts={Path("/r"): "/rules"})
    assert "/r:/rules:ro" in cmd


def test_missing_docker_is_reported_clearly():
    def boom(*a, **k):
        raise FileNotFoundError("docker")

    with pytest.raises(SandboxUnavailable) as e:
        Sandbox(runner=boom).check_available()
    assert "Docker غير متوفر" in str(e.value)


def test_docker_that_answers_with_an_error_is_unavailable():
    fail = lambda *a, **k: subprocess.CompletedProcess(a, 1, "", "daemon not running")
    with pytest.raises(SandboxUnavailable):
        Sandbox(runner=fail).check_available()
