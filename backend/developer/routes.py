# مسارات مرحلة المطوّر: الروابط اللي تكلمها الواجهة.

from dataclasses import dataclass
from enum import Enum
from typing import Protocol

from . import CheckRun, CheckStatus, Submission
from .explain import explain_check
from .fix import FixProposal, FixProposer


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
    proposal: FixProposal | None = None
    verification: CheckRun | None = None


# Define the two check operations needed by the developer stage.
# مكوّن الجودة يوفر فحص النسخة الأصلية وفحص نسخة الإصلاح المعزولة.
class QaChecks(Protocol):

    # Run the QA checks against the submitted revision.
    # إذا تغيّر الكود في طلب الدمج، افحص معرّف النسخة الجديدة.
    def check_revision(self, submission: Submission) -> CheckRun:
        """Check the exact submitted revision and report execution errors."""
        ...

    # Verify the draft patch in a disposable copy of the submitted revision.
    # نتيجة هذه التجربة تخص الاقتراح، ونسخة طلب الدمج تبقى بيد المطوّر.
    def check_isolated_patch(
        self, submission: Submission, proposal: FixProposal
    ) -> CheckRun:
        """Test the patch in a disposable copy of the exact submitted revision."""
        ...


# Build the developer report from the initial check and any fix trial.
# هنا راجع ترتيب الفحص والاقتراح إذا طلعت حالة التقرير غلط.
def review_submission(
    submission: Submission, qa: QaChecks, fixer: FixProposer
) -> DeveloperReport:
    """Report findings and any proposed fix for the developer to review."""

    # Start by checking the submitted code.
    # هذا الفحص هو اللي يحدد هل النسخة الحالية جاهزة لمراجعة الجودة.
    original_check = qa.check_revision(submission)

    # Mark a passing submitted revision as ready for human QA review.
    # هذه الحالة تعني أن النسخة جاهزة للمراجعة البشرية قبل قرار الدمج.
    if original_check.status is CheckStatus.PASSED:
        return DeveloperReport(
            submission, DeveloperStatus.READY_FOR_QA_REVIEW, original_check
        )

    # Stop the workflow when the initial check cannot finish.
    # راجع تفاصيل تشغيل أداة الجودة لمعرفة سبب تعطل الفحص.
    if original_check.status is CheckStatus.ERROR:
        return DeveloperReport(
            submission, DeveloperStatus.CHECK_ERROR, original_check
        )

    # Request a suggestion using the findings from the initial check.
    # اقتراح الإصلاح يعتمد على نتائج الفحص الخاصة بنفس نسخة الكود.
    proposal = fixer.propose(submission, original_check)

    # Return the findings when no fix can be suggested.
    # المطوّر يظل يقدر يشوف وصف المشكلة وموقعها حتى لو ما توفر حل مقترح.
    if proposal is None:
        return DeveloperReport(submission, DeveloperStatus.NEEDS_FIX, original_check)

    # Check the proposed change in isolation before reporting its result.
    # إذا فشلت التجربة، راجع نتيجة التحقق لمعرفة وش المشكلة اللي بقيت.
    verification = qa.check_isolated_patch(submission, proposal)

    # Translate the isolated check result into a developer workflow status.
    # نجاح التجربة يرجّع الاقتراح للمطوّر، وفشلها يبقي الحالة تحتاج إصلاحًا.
    status = {
        CheckStatus.PASSED: DeveloperStatus.FIX_READY_FOR_DEVELOPER,
        CheckStatus.FAILED: DeveloperStatus.NEEDS_FIX,
        CheckStatus.ERROR: DeveloperStatus.CHECK_ERROR,
    }[verification.status]

    return DeveloperReport(submission, status, original_check, proposal, verification)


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

    # Show the patch as a draft for the developer to review.
    # التعديل يظهر في التقرير كنص حتى يقدر المطوّر يراجعه قبل تطبيقه.
    if report.proposal is not None:
        lines.extend([
            f"الحل المقترح: {report.proposal.explanation}",
            f"التعديل المقترح:\n{report.proposal.patch}",
        ])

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
    submission: Submission, qa: QaChecks, fixer: FixProposer
) -> tuple[DeveloperReport, str]:
    report = review_submission(submission, qa, fixer)
    return report, format_developer_report(report)


# Integration example: call this from the authenticated PR event handler.
# نقطة الربط: مرّر معرّف النسخة من الحدث، ومشغّل الجودة الذي يوفر نسخة اختبار معزولة.
# report, text = run_developer_review(submission, qa_runner, draft_fixer)
#
# Integration example: save the report and hand off only the current passing revision.
# نقطة الربط: اربط سجل الأدلة وتعليق GitHub، ثم سلّم النسخة الحالية عند جاهزيتها للجودة البشرية.
