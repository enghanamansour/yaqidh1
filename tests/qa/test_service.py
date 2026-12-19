# اختبارات خدمة الجودة: الدالتين اللي تنتظرها مرحلة المطوّر، وربطها بمُصلح محمد ومحرّك الإصلاح المشترك.
from contextlib import contextmanager
from pathlib import Path

import pytest

from backend.app import create_app
from backend.developer import CheckStatus, Submission
from backend.developer.fix import LineFixRule, RuleBasedFixProposer
from backend.developer.github import GitHubError
from backend.developer.routes import DeveloperStatus, review_submission
from backend.qa import QaService, QaSettings, load_qa_settings
from backend.qa.checks import Check, QaScan, QaToolError, to_findings
from backend.qa.checks.runner import CheckResult
from backend.shared.settings import Settings

SUB = Submission("demo/maktabati", "a4c91e8", 7)
BAD = '    app.run(host="127.0.0.1", port=5000, debug=True)'
GOOD = '    app.run(host="127.0.0.1", port=5000, debug=False)'
LEAK = Check("errors_do_not_leak_internals", lambda *a: None, "رسائل الخطأ ما تكشف أسرار النظام", "R-04",
             "demo_app/app.py", "debug=True")


def source_tree(line=BAD):
    """مشروع صغير بنفس مسار التطبيق التجريبي."""
    return {"demo_app/app.py": f"# تطبيق تجريبي\nimport os\n\nif __name__ == '__main__':\n{line}\n"}


def fetcher(files, calls=None):
    def fetch(repo, sha, dest):
        if calls is not None:
            calls.append((repo, sha))
        for name, text in files.items():
            (dest / name).parent.mkdir(parents=True, exist_ok=True)
            # Like a GitHub tarball: UTF-8 with LF endings, also on Windows.
            # مثل أرشيف GitHub: UTF-8 ونهايات LF، حتى على ويندوز.
            (dest / name).write_bytes(text.encode("utf-8"))
    return fetch


class FakeServer:
    """بدل تشغيل التطبيق: يسجّل المجلد اللي انطلب منه."""

    seen: list = []

    def __init__(self, module, cwd, startup_timeout):
        self.cwd = cwd
        FakeServer.seen.append((module, Path(cwd)))

    def __enter__(self):
        return "http://app"

    def __exit__(self, *exc):
        return False


class FakeRunner:
    """بدل المتصفح: الفحص يفشل لو debug=True موجود في الكود اللي انفحص فعلاً."""

    def __init__(self, checks):
        self.checks, self.retries = list(checks), []

    def scan(self, url, project_dir, retries, selectors=None, only=None):
        self.retries.append(retries)
        text = (Path(project_dir) / "demo_app/app.py").read_text(encoding="utf-8")
        failed = "debug=True" in text
        result = CheckResult(LEAK, not failed, 1, "صفحة الخطأ تكشف Traceback" if failed else "")
        return QaScan(findings=to_findings([result], project_dir), flaky=[], versions={})


def service(files=None, **kw):
    FakeServer.seen = []
    return QaService(fetcher(files or source_tree()), app_module="demo_app.app", checks=[LEAK],
                     server=FakeServer, runner=FakeRunner, **kw)


def patch(old=BAD, new=GOOD):
    before = source_tree(old)["demo_app/app.py"].splitlines(keepends=True)
    after = source_tree(new)["demo_app/app.py"].splitlines(keepends=True)
    from difflib import unified_diff
    return "".join(unified_diff(before, after, "a/demo_app/app.py", "b/demo_app/app.py"))


# --- check_revision ---

def test_a_failing_revision_reports_the_shared_finding_with_its_source_line():
    run = service().check_revision(SUB)
    assert run.status is CheckStatus.FAILED
    (f,) = run.findings
    assert f.name == "errors_do_not_leak_internals" and (f.file, f.line) == ("demo_app/app.py", 5)
    assert f.raw_report["actual"] == "صفحة الخطأ تكشف Traceback"


def test_a_clean_revision_passes_without_findings():
    run = service(source_tree(GOOD)).check_revision(SUB)
    assert run.status is CheckStatus.PASSED and run.findings == ()


def test_the_revision_check_fetches_that_exact_commit_and_uses_retries():
    calls = []
    qa = QaService(fetcher(source_tree(), calls), app_module="demo_app.app", checks=[LEAK], server=FakeServer,
                   runner=FakeRunner)
    qa.check_revision(SUB)
    assert calls == [("demo/maktabati", "a4c91e8")] and qa._runner.retries == [2]


def test_flaky_checks_are_listed_but_do_not_fail_the_revision():
    qa = service(source_tree(GOOD))
    qa._runner.scan = lambda url, d, r, **kw: QaScan(findings=[], flaky=["home_page_loads_fast"], versions={})
    run = qa.check_revision(SUB)
    assert run.status is CheckStatus.PASSED and run.details == ("فحص متذبذب (نجح بعد إعادة): home_page_loads_fast",)


def test_source_that_cannot_be_fetched_is_a_check_error():
    def broken(repo, sha, dest):
        raise GitHubError("GITHUB_TOKEN غير مضبوط")
    run = QaService(broken, app_module="m", checks=[LEAK], server=FakeServer, runner=FakeRunner).check_revision(SUB)
    assert run.status is CheckStatus.ERROR and run.details == ("GITHUB_TOKEN غير مضبوط",)


def test_an_app_that_does_not_start_is_a_check_error_not_a_finding():
    class NoStart(FakeServer):
        def __enter__(self):
            raise QaToolError("التطبيق ما اشتغل")
    run = QaService(fetcher(source_tree()), app_module="m", checks=[LEAK], server=NoStart,
                    runner=FakeRunner).check_revision(SUB)
    assert run.status is CheckStatus.ERROR and run.findings == ()


def test_the_temporary_copy_is_removed_after_the_check():
    qa = service()
    qa.check_revision(SUB)
    (_, work), = FakeServer.seen
    assert not work.exists()


# --- check_isolated_patch ---

def test_the_patch_is_checked_strictly_on_the_patched_copy():
    qa = service()
    run = qa.check_isolated_patch(SUB, patch())
    assert run.status is CheckStatus.PASSED and qa._runner.retries == [0]


def test_a_patch_that_changes_an_arabic_line_applies_on_lf_source():
    # Regression: sending the diff as text on Windows broke CRLF and Arabic, so no fix ever applied.
    # كان الـ diff ينرسل نص، وعلى ويندوز تخترب نهايات الأسطر والعربي فما ينطبق أي إصلاح.
    from difflib import unified_diff
    before = source_tree()["demo_app/app.py"]
    after = source_tree(GOOD)["demo_app/app.py"].replace("# تطبيق تجريبي", "# تطبيق تجريبي مصلّح")
    diff = "".join(unified_diff(before.splitlines(keepends=True), after.splitlines(keepends=True),
                                "a/demo_app/app.py", "b/demo_app/app.py"))
    assert "+# تطبيق تجريبي مصلّح" in diff
    assert service().check_isolated_patch(SUB, diff).status is CheckStatus.PASSED


def test_a_patch_that_does_not_apply_is_a_failed_trial_so_the_engine_can_retry():
    qa = service()
    run = qa.check_isolated_patch(SUB, patch(old="    nothing like this", new=GOOD))
    assert run.status is CheckStatus.FAILED and run.details and qa._runner.retries == []


def test_an_empty_patch_is_never_checked():
    qa = service()
    assert qa.check_isolated_patch(SUB, "  ").status is CheckStatus.FAILED and FakeServer.seen == []


# --- السلسلة كاملة: فحص QA ثم مُصلح محمد ثم إثبات QA ---

def test_qa_finding_flows_to_the_developer_fixer_and_is_proven_by_qa(tmp_path):
    fetch = fetcher(source_tree())
    fetch("demo/maktabati", "a4c91e8", tmp_path)  # مجلد المشروع اللي تعطيه مرحلة المطوّر للمُصلح
    qa = QaService(fetch, app_module="demo_app.app", checks=[LEAK], server=FakeServer, runner=FakeRunner)
    fixer = RuleBasedFixProposer({"errors_do_not_leak_internals": LineFixRule(BAD, GOOD, "أطفئ وضع debug.")})
    report = review_submission(SUB, qa, fixer, tmp_path)
    assert report.status is DeveloperStatus.FIX_READY_FOR_DEVELOPER and report.fix_attempts == 1
    assert report.proposal.proven and "debug=False" in report.proposal.diff
    assert report.proposal.explanation == "أطفئ وضع debug."


def test_without_a_matching_rule_the_finding_stays_for_the_developer(tmp_path):
    qa = service()
    report = review_submission(SUB, qa, RuleBasedFixProposer({}), tmp_path)
    assert report.status is DeveloperStatus.NEEDS_FIX and report.fix_attempts == 0
    assert report.original_check.findings[0].name == "errors_do_not_leak_internals"


# --- الإعدادات والربط ---

def test_qa_is_not_connected_unless_the_app_module_is_set(tmp_path):
    assert load_qa_settings(None, {}) == QaSettings()
    app = create_app(Settings(), tmp_path, QaSettings())
    assert app.state.developer_service.qa is None


def test_qa_connects_to_the_developer_stage_when_configured(tmp_path):
    settings = load_qa_settings(None, {"QA_APP_MODULE": "demo_app.app", "QA_STARTUP_TIMEOUT": "20"})
    assert settings == QaSettings("demo_app.app", 20)
    app = create_app(Settings(), tmp_path, settings)
    assert isinstance(app.state.developer_service.qa, QaService)


@pytest.mark.parametrize("env", [{"QA_APP_MODULE": "demo_app.app; rm -rf /"}, {"QA_APP_MODULE": "-m x"},
                                 {"QA_STARTUP_TIMEOUT": "0"}, {"QA_STARTUP_TIMEOUT": "9999"}])
def test_bad_qa_settings_are_refused(env):
    with pytest.raises(ValueError):
        load_qa_settings(None, env)
