# اختبارات مرحلة المطوّر بعد توحيدها مع Finding المشترك ومحرّك الإصلاح المشترك.
from pathlib import Path

import pytest

from backend.developer import CheckRun, CheckStatus, Submission, problem
from backend.developer.explain import explain_finding
from backend.developer.fix import LineFixRule, RuleBasedFixProposer
from backend.developer.routes import DeveloperStatus, format_developer_report, review_submission
from backend.shared.models import Finding

SUB = Submission("demo/maktabati", "a4c91e8", 128)
BAD = "    if input.length === 0:"
GOOD = "    if input.trim().length === 0:"
RULE = LineFixRule(BAD, GOOD, "نظّف العنوان قبل التحقق من طوله.")


def project(tmp_path, line=BAD):
    (tmp_path / "app").mkdir()
    (tmp_path / "app" / "books.py").write_text(f"def add(input):\n{line}\n        raise ValueError\n")
    return tmp_path


def failing_check(file_path="app/books.py", line_number=2):
    return CheckRun(CheckStatus.FAILED, findings=(problem(
        "العنوان من مسافات يُقبل", file_path=file_path, line_number=line_number, check_id="blank-title",
        expected="رفض العنوان", actual="نجح الحفظ"),))


class FakeQa:
    def __init__(self, original, trial=lambda diff: CheckRun(CheckStatus.PASSED)):
        self.original, self.trial, self.trials = original, trial, 0

    def check_revision(self, submission):
        return self.original

    def check_isolated_patch(self, submission, diff):
        self.trials += 1
        return self.trial(diff)


def test_a_qa_problem_is_the_shared_finding_with_expected_and_actual_kept():
    f = problem("وصف", file_path="a.py", line_number=3, check_id="x", expected="E", actual="A")
    assert isinstance(f, Finding) and f.name == "x" and f.file == "a.py" and f.line == 3
    assert f.raw_report == {"expected": "E", "actual": "A"} and f.fingerprint
    text = explain_finding(f)
    assert "السطر 3" in text and "السلوك المتوقع: E" in text and "السلوك اللي ظهر في الفحص: A" in text
    assert "لم يحدده الفاحص" in explain_finding(problem("بدون ملف"))


def test_a_passing_check_is_ready_for_qa_and_no_fix_is_tried(tmp_path):
    qa = FakeQa(CheckRun(CheckStatus.PASSED))
    r = review_submission(SUB, qa, RuleBasedFixProposer({}), project(tmp_path))
    assert r.status is DeveloperStatus.READY_FOR_QA_REVIEW and qa.trials == 0


def test_a_broken_check_is_reported_as_an_error(tmp_path):
    r = review_submission(SUB, FakeQa(CheckRun(CheckStatus.ERROR, details=("timeout",))), RuleBasedFixProposer({}), project(tmp_path))
    assert r.status is DeveloperStatus.CHECK_ERROR and r.proposal is None


def test_proven_fix_is_shown_with_the_shared_proposal_and_its_explanation(tmp_path):
    qa = FakeQa(failing_check(), trial=lambda diff: CheckRun(CheckStatus.PASSED if GOOD in diff else CheckStatus.FAILED))
    r = review_submission(SUB, qa, RuleBasedFixProposer({"blank-title": RULE}), project(tmp_path))
    assert r.status is DeveloperStatus.FIX_READY_FOR_DEVELOPER and r.fix_attempts == 1
    assert r.proposal.proven and r.proposal.commit == "a4c91e8" and GOOD in r.proposal.diff
    assert r.proposal.explanation == RULE.explanation
    text = format_developer_report(r)
    assert RULE.explanation in text and GOOD in text and "اجتاز الفحص" in text


def test_the_project_files_are_never_touched_by_the_proposal(tmp_path):
    root = project(tmp_path)
    before = (root / "app" / "books.py").read_text()
    review_submission(SUB, FakeQa(failing_check()), RuleBasedFixProposer({"blank-title": RULE}), root)
    assert (root / "app" / "books.py").read_text() == before


def test_failed_trial_and_no_other_rule_means_needs_fix_without_a_diff(tmp_path):
    qa = FakeQa(failing_check(), trial=lambda diff: CheckRun(CheckStatus.FAILED, details=("ما زالت المشكلة",)))
    r = review_submission(SUB, qa, RuleBasedFixProposer({"blank-title": RULE}), project(tmp_path))
    assert r.status is DeveloperStatus.NEEDS_FIX and r.proposal is None and r.fix_attempts == 1
    assert "لم يتوفر اقتراح اجتاز الفحص المعزول" in format_developer_report(r)


def test_trial_that_crashes_is_a_check_error_not_a_failed_fix(tmp_path):
    qa = FakeQa(failing_check(), trial=lambda diff: CheckRun(CheckStatus.ERROR))
    r = review_submission(SUB, qa, RuleBasedFixProposer({"blank-title": RULE}), project(tmp_path))
    assert r.status is DeveloperStatus.CHECK_ERROR and r.proposal is None and r.fix_attempts == 1


def test_no_rule_for_the_problem_means_no_trial(tmp_path):
    qa = FakeQa(failing_check())
    r = review_submission(SUB, qa, RuleBasedFixProposer({}), project(tmp_path))
    assert r.status is DeveloperStatus.NEEDS_FIX and qa.trials == 0 and r.verification is None


def test_stale_line_or_paths_outside_the_project_get_no_fix(tmp_path):
    root = project(tmp_path, line="    something else")
    proposer = RuleBasedFixProposer({"blank-title": RULE})
    for check in (failing_check(), failing_check("../secrets.py"), failing_check("/etc/passwd"), failing_check(line_number=99)):
        assert review_submission(SUB, FakeQa(check), proposer, root).status is DeveloperStatus.NEEDS_FIX


def test_fix_that_edits_tests_is_refused_by_the_shared_rules(tmp_path):
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests" / "test_books.py").write_text(BAD + "\n")
    qa = FakeQa(failing_check("tests/test_books.py", 1))
    r = review_submission(SUB, qa, RuleBasedFixProposer({"blank-title": RULE}), tmp_path)
    assert r.status is DeveloperStatus.NEEDS_FIX and qa.trials == 0


class Endless:
    """مقترِح يعطي تعديل جديد كل مرة، لنختبر حد المحاولات."""

    def __init__(self):
        self.n = 0

    def propose(self, findings, project_dir, previous_failures):
        self.n += 1
        return f"--- a/app/books.py\n+++ b/app/books.py\n@@ -1 +1 @@\n-x\n+y{self.n}\n"


def test_at_most_three_trials_per_review(tmp_path):
    qa = FakeQa(failing_check(), trial=lambda diff: CheckRun(CheckStatus.FAILED))
    r = review_submission(SUB, qa, Endless(), project(tmp_path))
    assert qa.trials == 3 and r.fix_attempts == 3 and r.status is DeveloperStatus.NEEDS_FIX
