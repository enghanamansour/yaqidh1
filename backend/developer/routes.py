# مسارات مرحلة المطوّر: الروابط اللي تكلمها الواجهة.
# سير العمل كتبه محمد، وانتقلت حلقة المحاولات والإثبات إلى محرّك الإصلاح المشترك (backend/shared/fix).

from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Protocol

from backend.security.verifier import check_diff
from backend.shared.fix import propose_and_prove
from backend.shared.fix.engine import Proposer
from backend.shared.models import FixProposal

from . import CheckRun, CheckStatus, Submission
from .explain import explain_check


# Limit each review of a PR revision to three isolated fix trials.
# كل جولة فحص تسمح بثلاث تجارب إصلاح إجمالًا، شاملة التجربة الأولى.
MAX_FIX_ATTEMPTS = 3


# List the outcomes that drive the developer workflow.
# جاهزية الاقتراح للمطوّر تختلف عن جاهزية نسخة طلب الدمج لمراجعة الجودة.
class DeveloperStatus(Enum):
    READY_FOR_QA_REVIEW = "ready_for_qa_review"
    NEEDS_FIX = "needs_fix"
    FIX_READY_FOR_DEVELOPER = "fix_ready_for_developer"
    CHECK_ERROR = "check_error"


# Keep the original check and the patch verification in one report.
# قارن نتيجة الفحص الأصلي بنتيجة التجربة لمعرفة أثر الاقتراح.
@dataclass(frozen=True)
class DeveloperReport:
    submission: Submission
    status: DeveloperStatus
    original_check: CheckRun
    # الإصلاح المثبت فقط (FixProposal المشترك: diff وشرح وعدد المحاولات). فاضي لو ما ثبت إصلاح.
    proposal: FixProposal | None = None
    verification: CheckRun | None = None

    # Expose the completed trial count without exposing draft history.
    # الواجهة تعرض عدد التجارب، والمسودات الفاشلة تبقى داخل مرحلة المطوّر.
    fix_attempts: int = 0


# Define the two check operations needed by the developer stage.
# مكوّن الجودة يوفر فحص النسخة الأصلية وفحص نسخة الإصلاح المعزولة.
class QaChecks(Protocol):

    # Run the QA checks against the submitted revision.
    # إذا تغيّر الكود في طلب الدمج، افحص معرّف النسخة الجديدة.
    def check_revision(self, submission: Submission) -> CheckRun:
        """Check the exact submitted revision and report execution errors."""
        ...

    # Verify the draft patch (unified diff) in a disposable copy of the submitted revision.
    # نتيجة هذه التجربة تخص الاقتراح، ونسخة طلب الدمج تبقى بيد المطوّر.
    def check_isolated_patch(self, submission: Submission, diff: str) -> CheckRun:
        """Test the diff in a disposable copy of the exact submitted revision."""
        ...


class _TrialError(Exception):
    """فحص تجربة الإصلاح تعطّل (مو فشل اقتراح): نوقف الجولة ونعرض حالة الخطأ."""


# Build the developer report from the initial check and any fix trial.
# هنا راجع ترتيب الفحص والاقتراح إذا طلعت حالة التقرير غلط.
def review_submission(
    submission: Submission, qa: QaChecks, fixer: Proposer, project_dir: Path,
    *, max_attempts: int = MAX_FIX_ATTEMPTS,
) -> DeveloperReport:
    """Report findings and any proposed fix for the developer to review.

    project_dir: مجلد المشروع على نفس معرّف النسخة (submission.revision).
    """

    # Start by checking the submitted code.
    # هذا الفحص هو اللي يحدد هل النسخة الحالية جاهزة لمراجعة الجودة.
    original_check = qa.check_revision(submission)

    # Mark a passing submitted revision as ready for human QA review.
    # هذه الحالة تعني أن النسخة جاهزة للمراجعة البشرية قبل قرار الدمج.
    # Contradictory results must not enter the human QA queue.
    # نتيجة نجاح مع وجود مشاكل لا تسمح بالتسليم للجودة.
    if original_check.status is CheckStatus.PASSED and original_check.findings:
        return DeveloperReport(submission, DeveloperStatus.CHECK_ERROR, original_check)
    if original_check.status is CheckStatus.PASSED:
        return DeveloperReport(submission, DeveloperStatus.READY_FOR_QA_REVIEW, original_check)

    # Stop the workflow when the initial check cannot finish.
    # راجع تفاصيل تشغيل أداة الجودة لمعرفة سبب تعطل الفحص.
    if original_check.status is CheckStatus.ERROR:
        return DeveloperReport(submission, DeveloperStatus.CHECK_ERROR, original_check)

    # الحلقة (اقتراح، تجربة معزولة، إعادة مع سبب الفشل، حد المحاولات) يتولاها محرّك الإصلاح المشترك.
    trials = 0
    last_run: CheckRun | None = None

    def prove(_project_dir: Path, diff: str) -> list[str]:
        nonlocal trials, last_run
        trials += 1
        last_run = qa.check_isolated_patch(submission, diff)
        if last_run.status is CheckStatus.PASSED and not last_run.findings:
            return []
        if last_run.status is CheckStatus.ERROR:
            raise _TrialError
        return list(explain_check(last_run)) or ["فحص تجربة الإصلاح فشل"]

    try:
        proposal = propose_and_prove(
            list(original_check.findings), Path(project_dir), commit=submission.revision, proposer=fixer,
            prove=prove, check_diff=lambda d: [f.detail for f in check_diff(d)], max_attempts=min(MAX_FIX_ATTEMPTS, max_attempts))
    except _TrialError:
        # عند تعطل الأداة يرجع التقرير بحالة الخطأ، وتبقى تفاصيل المسودة داخل التجربة.
        return DeveloperReport(submission, DeveloperStatus.CHECK_ERROR, original_check,
                               verification=CheckRun(CheckStatus.ERROR), fix_attempts=trials)

    # Publish a patch only after its isolated trial passes.
    # نجاح التجربة يجهّز الاقتراح للمطوّر، وتُفحص نسخة الطلب مجددًا بعد رفع التعديل.
    if proposal.proven:
        # Never return rejected drafts nested in a successful proposal.
        # لا نمرر مسودات فاشلة ضمن سجل الاقتراح الناجح.
        proposal = proposal.model_copy(update={"attempts": []})
        return DeveloperReport(submission, DeveloperStatus.FIX_READY_FOR_DEVELOPER, original_check,
                               proposal=proposal, verification=last_run, fix_attempts=trials)

    # Keep the original findings visible when no trial proves a fix.
    # إذا ما نجح اقتراح، يظل وصف المشكلة وموقعها متاحين للمطوّر.
    return DeveloperReport(submission, DeveloperStatus.NEEDS_FIX, original_check,
                           verification=CheckRun(CheckStatus.FAILED) if trials else None, fix_attempts=trials)


# Convert a completed developer report into text for the PR or dashboard.
# نقطة الربط: استخدم الناتج بعد التحقق من أن معرّف النسخة يطابق النسخة الحالية للطلب.
def format_developer_report(report: DeveloperReport) -> str:
    state = {
        DeveloperStatus.READY_FOR_QA_REVIEW: "جاهز لمراجعة الجودة البشرية",
        DeveloperStatus.NEEDS_FIX: "يحتاج إصلاحًا",
        DeveloperStatus.FIX_READY_FOR_DEVELOPER: "اقتراح جاهز لمراجعة المطوّر",
        DeveloperStatus.CHECK_ERROR: "تعذّر إكمال الفحص",
    }[report.status]
    lines = [f"نسخة الكود: {report.submission.revision}", f"الحالة: {state}"]
    lines.extend(explain_check(report.original_check))

    # Show the tested patch only after a successful isolated check.
    # يظهر فرق الكود للمطوّر بعد نجاح التجربة، ويبقى تطبيقه على الطلب بيده.
    if report.proposal is not None and report.proposal.proven:
        if report.proposal.explanation:
            lines.append(f"الحل المقترح: {report.proposal.explanation}")
        lines.append(f"التعديل المقترح:\n{report.proposal.diff}")
    elif report.status is DeveloperStatus.NEEDS_FIX:
        lines.append("لم يتوفر اقتراح اجتاز الفحص المعزول.")

    # Show how many isolated trials actually ran.
    # إذا ما توفر اقتراح قابل للتجربة، يبقى العدد صفرًا.
    if report.fix_attempts:
        lines.append(f"عدد تجارب الإصلاح: {report.fix_attempts}")

    # Report the isolated trial separately from the original check.
    # نتيجة التجربة توضح للمطوّر هل الاقتراح اجتاز الفحص على النسخة المعزولة.
    if report.verification is not None:
        trial = {
            CheckStatus.PASSED: "اجتاز الفحص",
            CheckStatus.FAILED: "ظهرت مشكلات أثناء الفحص",
            CheckStatus.ERROR: "تعذّر تشغيل الفحص",
        }[report.verification.status]
        lines.append(f"تجربة الاقتراح في النسخة المعزولة: {trial}")
        lines.extend(explain_check(report.verification))

    return "\n\n".join(lines)


# Run the developer workflow and return its structured and readable reports.
# التقارير تطلع من نفس الفحص، عشان حالة النسخة والنص المعروض للمطوّر يتطابقون.
def run_developer_review(
    submission: Submission, qa: QaChecks, fixer: Proposer, project_dir: Path
) -> tuple[DeveloperReport, str]:
    report = review_submission(submission, qa, fixer, project_dir)
    return report, format_developer_report(report)
