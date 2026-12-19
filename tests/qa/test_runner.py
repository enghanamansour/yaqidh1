# اختبارات مشغّل فحوصات QA: الإعادة والتذبذب، وتحويل الفشل إلى Finding المشترك، ومكان الخطأ المتوقع.
# نُقلت من يقظ الأصلي (tests/tools/qa/test_playwright_tool.py) وتعدّلت على الشكل المشترك.
from contextlib import contextmanager
from pathlib import Path

import pytest

from backend.developer import UNKNOWN_FILE
from backend.qa.checks import CHECKS, AppServer, Check, PlaywrightRunner, QaToolError, run_check, to_findings
from backend.shared.models import Finding

ROOT = Path(__file__).resolve().parents[2]


class Pages:
    """يعطي صفحة وهمية جديدة في كل محاولة ويعدّها."""

    def __init__(self):
        self.opened = 0
        self.pages = []

    @contextmanager
    def __call__(self):
        self.opened += 1
        page = object()
        self.pages.append(page)
        yield page


def failing(times, error=AssertionError("expected X, got Y"), name="some_check", **kw):
    """فحص يفشل أول `times` مرات وينجح بعدها."""
    calls = {"n": 0}

    def fn(page, base_url, project_dir):
        calls["n"] += 1
        if calls["n"] <= times:
            raise error

    return Check(name, fn, "وصف المتطلب", **kw)


def run(check, tmp_path, retries=2):
    return run_check(check, Pages(), "http://x", tmp_path, retries)


# --- الإعادة ---

def test_passing_check_runs_once(tmp_path):
    pages = Pages()
    r = run_check(failing(0), pages, "http://x", tmp_path)
    assert (r.passed, r.attempts, r.flaky) == (True, 1, False) and pages.opened == 1


def test_check_that_passes_on_a_retry_is_flaky_not_a_failure(tmp_path):
    r = run(failing(2), tmp_path)
    assert (r.passed, r.attempts, r.flaky) == (True, 3, True)
    assert to_findings([r], tmp_path) == []


def test_check_that_fails_every_time_fails_after_two_retries(tmp_path):
    pages = Pages()
    r = run_check(failing(99), pages, "http://x", tmp_path)
    assert (r.passed, r.attempts) == (False, 3) and pages.opened == 3
    assert r.detail == "expected X, got Y"


def test_every_attempt_gets_a_fresh_page(tmp_path):
    pages = Pages()
    run_check(failing(99), pages, "http://x", tmp_path)
    assert len({id(p) for p in pages.pages}) == 3


def test_non_assertion_errors_count_as_failures_with_their_type(tmp_path):
    r = run(failing(99, TimeoutError("waited too long")), tmp_path)
    assert not r.passed and r.detail == "TimeoutError: waited too long"


def test_without_retries_a_check_that_would_pass_later_still_fails(tmp_path):
    # This is the strict mode of the isolated fix trial.
    # هذا وضع تجربة الإصلاح: النجاح في الإعادة ما ينحسب.
    r = run(failing(1), tmp_path, retries=0)
    assert (r.passed, r.attempts) == (False, 1)


def test_the_check_gets_the_project_dir_of_the_revision(tmp_path):
    seen = []
    check = Check("c", lambda page, url, project_dir: seen.append(project_dir), "د")
    run(check, tmp_path)
    assert seen == [tmp_path]


# --- Finding المشترك ---

def test_failed_check_becomes_one_high_shared_finding(tmp_path):
    (f,) = to_findings([run(failing(99), tmp_path)], tmp_path)
    assert isinstance(f, Finding) and f.tool == "playwright" and f.severity == "high"
    assert f.name == "some_check" and f.file == UNKNOWN_FILE and f.line is None
    assert f.raw_report == {"expected": "وصف المتطلب", "actual": "expected X, got Y", "kind": "app"}
    assert f.fingerprint.startswith("F-")


def test_fingerprint_ignores_the_error_message_and_the_number_of_attempts(tmp_path):
    a = to_findings([run(failing(99, AssertionError("one")), tmp_path)], tmp_path)[0]
    b = to_findings([run(failing(99, AssertionError("two")), tmp_path, retries=0)], tmp_path)[0]
    assert a.fingerprint == b.fingerprint


def test_different_checks_get_different_fingerprints(tmp_path):
    fps = {to_findings([run(failing(99, name=n), tmp_path)], tmp_path)[0].fingerprint for n in ("a", "b")}
    assert len(fps) == 2


def test_finding_points_at_the_source_line_when_the_anchor_is_found(tmp_path):
    (tmp_path / "app.py").write_text("x = 1\napp.run(debug=True)\n", encoding="utf-8")
    (f,) = to_findings([run(failing(99, source="app.py", anchor="debug=True"), tmp_path)], tmp_path)
    assert (f.file, f.line) == ("app.py", 2)


def test_missing_anchor_keeps_the_file_and_leaves_the_line_empty(tmp_path):
    (tmp_path / "app.py").write_text("x = 1\n", encoding="utf-8")
    assert failing(0, source="app.py", anchor="debug=True").locate(tmp_path) == ("app.py", None)


@pytest.mark.parametrize("source", ["../outside.py", "missing.py", "/etc/passwd"])
def test_locate_never_points_outside_the_project_or_to_missing_files(tmp_path, source):
    (tmp_path.parent / "outside.py").write_text("debug=True\n", encoding="utf-8")
    assert failing(0, source=source, anchor="debug=True").locate(tmp_path) == (None, None)


# --- المشغّل ---

def test_runner_rejects_empty_or_duplicate_checks():
    with pytest.raises(ValueError):
        PlaywrightRunner([])
    with pytest.raises(ValueError):
        PlaywrightRunner([failing(0), failing(0)])


def test_unreachable_app_is_an_error_not_a_pile_of_findings(tmp_path):
    with pytest.raises(QaToolError, match="ما يرد"):
        PlaywrightRunner(CHECKS).scan("http://127.0.0.1:1", tmp_path)


def test_app_that_does_not_start_is_an_error(tmp_path):
    (tmp_path / "broken.py").write_text("raise SystemExit('boom')\n", encoding="utf-8")
    with pytest.raises(QaToolError, match="ما اشتغل"):
        with AppServer("broken", cwd=tmp_path, startup_timeout=5):
            pass


def test_the_app_under_test_does_not_receive_yaqidh_secrets(tmp_path, monkeypatch):
    monkeypatch.setenv("GITHUB_TOKEN", "secret-token")
    monkeypatch.setenv("LLM_API_KEY", "secret-key")
    (tmp_path / "envdump.py").write_text(
        "import os, http.server\n"
        "leak = any(k in os.environ for k in ('GITHUB_TOKEN', 'LLM_API_KEY'))\n"
        "class H(http.server.BaseHTTPRequestHandler):\n"
        "    def do_GET(self):\n"
        "        self.send_response(500 if leak else 200); self.end_headers()\n"
        "    def log_message(self, *a): pass\n"
        "http.server.HTTPServer(('127.0.0.1', int(os.environ['PORT'])), H).serve_forever()\n", encoding="utf-8")
    import urllib.error
    import urllib.request
    with AppServer("envdump", cwd=tmp_path, startup_timeout=15) as url:
        try:
            status = urllib.request.urlopen(url, timeout=5).status
        except urllib.error.HTTPError as e:
            status = e.code
    assert status == 200


# --- فحوصات مكتبتي ---

def test_maktabti_has_fourteen_checks_one_per_requirement():
    assert len(CHECKS) == 14
    assert len({c.name for c in CHECKS}) == 14
    assert sorted(c.requirement for c in CHECKS) == [f"R-{i:02d}" for i in range(1, 15)]
    assert all(c.description for c in CHECKS)


def test_every_declared_source_and_anchor_exists_in_the_demo_app():
    # Catches a check that drifted from the app: a wrong anchor would silently drop the line number.
    # لو تغيّر التطبيق وصار المرجع غلط، رقم السطر بيختفي بصمت. هذا الاختبار ينبّه.
    for c in CHECKS:
        file, line = c.locate(ROOT)
        assert file == c.source, c.name
        if c.anchor:
            assert line is not None, c.name
