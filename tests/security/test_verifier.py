# اختبارات المحقّق.
from backend.security.verifier import FailureReason, check_diff, verify
from tests.security.helpers import finding

BOTH = {"trivy", "semgrep"}


def run(prev, cur, tools=BOTH, **kw):
    return verify(prev, cur, commit="abc12345", tools_run=tools, **kw)


def test_gone_finding_is_closed_and_ok():
    r = run([finding("F-1")], [])
    assert r.ok and r.closed == ["F-1"] and r.commit == "abc12345"


def test_finding_still_there_fails_with_a_reason():
    r = run([finding("F-1")], [finding("F-1")])
    assert not r.ok and r.failures[0].reason == FailureReason.STILL_PRESENT and r.failures[0].fingerprint == "F-1"


def test_new_finding_caused_by_the_fix_fails_even_if_the_original_closed():
    r = run([finding("F-1")], [finding("F-2")])
    assert r.closed == ["F-1"] and r.new == ["F-2"]
    assert not r.ok and r.failures[0].reason == FailureReason.NEW_FROM_FIX


def test_new_low_finding_from_the_fix_passes_but_is_recorded():
    r = run([finding("F-1")], [finding("F-2", severity="low")])
    assert r.ok and r.closed == ["F-1"] and r.new == [] and r.new_low == ["F-2"] and r.warnings


def test_new_high_finding_still_fails_next_to_a_new_low_one():
    r = run([finding("F-1")], [finding("F-2", severity="low"), finding("F-3")])
    assert not r.ok and r.new == ["F-3"] and r.new_low == ["F-2"]


def test_tool_that_did_not_run_is_named_and_never_counts_as_clean():
    r = run([finding("F-1")], [], tools={"trivy"})
    assert not r.ok and r.closed == []
    assert [(f.reason, f.tool) for f in r.failures] == [(FailureReason.TOOL_DID_NOT_RUN, "semgrep")]
    assert "semgrep" in r.failures[0].detail


def test_no_tool_at_all_names_both():
    r = run([], [], tools=set())
    assert {f.tool for f in r.failures} == BOTH


def test_new_trivy_finding_from_a_newer_db_is_tagged_and_does_not_fail():
    new = finding("F-9", tool="trivy", package="flask", installed_version="0.12.2")
    r = run([], [new], previous_versions={"trivy-db": "2026-01-01"}, current_versions={"trivy-db": "2026-02-01"},
            components_before={"flask==0.12.2"})
    assert r.ok and r.new_from_db_update == ["F-9"] and r.new == []


def test_new_trivy_finding_with_a_changed_package_is_a_failure_even_if_db_changed():
    new = finding("F-9", tool="trivy", package="flask", installed_version="9.9")
    r = run([], [new], previous_versions={"trivy-db": "1"}, current_versions={"trivy-db": "2"},
            components_before={"flask==0.12.2"})
    assert not r.ok and r.new == ["F-9"]


def test_changed_semgrep_rules_cannot_prove_closure():
    r = run([finding("F-1")], [], previous_versions={"semgrep-rules": "a"}, current_versions={"semgrep-rules": "b"})
    assert not r.ok and r.closed == []


def test_duplicate_fingerprints_are_refused():
    import pytest
    with pytest.raises(ValueError):
        run([finding("F-1"), finding("F-1")], [])


DIFF_OK = """--- a/app.py
+++ b/app.py
@@ -1 +1 @@
-q = 'x' + name
+q = db.execute('x', (name,))
"""


def test_a_normal_project_diff_is_accepted():
    assert check_diff(DIFF_OK) == []


def test_diff_touching_tests_or_scanner_config_is_refused():
    for path in ["tests/test_app.py", "src/test_login.py", "conftest.py", "config/semgrep-rules/x.yaml",
                 ".trivyignore", "config/policy.yaml"]:
        d = f"--- a/{path}\n+++ b/{path}\n@@ -1 +1 @@\n-a\n+b\n"
        failures = check_diff(d)
        assert failures and failures[0].reason == FailureReason.FORBIDDEN_CHANGE, path


def test_diff_adding_a_suppression_comment_is_refused():
    d = "--- a/app.py\n+++ b/app.py\n@@ -1 +1 @@\n-q = a + b\n+q = a + b  # nosemgrep\n"
    assert check_diff(d)[0].reason == FailureReason.FORBIDDEN_CHANGE


def test_deleting_a_test_file_is_refused():
    d = "--- a/tests/test_a.py\n+++ /dev/null\n@@ -1 +0,0 @@\n-x\n"
    assert check_diff(d)
