# اقتراح إصلاح للمطوّر يوضح التغيير المقترح وكيف يعالج المشكلة.

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from difflib import unified_diff
from pathlib import PurePosixPath
from typing import Protocol

from .. import CheckRun, CheckStatus, Submission


# Keep the developer-facing explanation with the proposed patch.
# المطوّر يراجع سبب التغيير من الشرح، والفاحص يستخدم التعديل المقترح في النسخة المعزولة.
@dataclass(frozen=True)
class FixProposal:
    """Suggested change and its explanation for the developer's report."""

    explanation: str
    patch: str


# Keep failed drafts and their feedback for the next generation attempt.
# هذا السجل داخلي ويعطي مولّد الاقتراح نتيجة التجربة السابقة.
@dataclass(frozen=True)
class FailedFixAttempt:
    proposal: FixProposal
    verification: CheckRun


# Define the interface for requesting a fix suggestion.
# مكوّن الاقتراح يستلم نتيجة الفحص الفاشل والنسخة المرتبطة بها.
class FixProposer(Protocol):

    # Return the draft fix or indicate that no suggestion is available.
    # إذا رجعت الدالة None، يظل وصف المشكلة وموقعها متاحين في التقرير.
    def propose(
        self, submission: Submission, failed_check: CheckRun,
        previous_attempts: tuple[FailedFixAttempt, ...] = (),
    ) -> FixProposal | None:
        """Draft a patch for review while leaving the submitted revision untouched."""
        ...


# Adapt a supplied draft generator to the developer workflow.
# نقطة الربط: مرّر مولّد الفريق هنا عند توفره. يرجع مسودة نصية للعرض على المطوّر.
@dataclass(frozen=True)
class DraftFixProposer:
    generate: Callable[[Submission, CheckRun], FixProposal | None]

    # Accept an optional revision callback for generators that can use trial feedback.
    # نقطة الربط: مرّر دالة تراجع نتيجة المحاولة السابقة وتجهز تعديلًا مختلفًا.
    revise: Callable[
        [Submission, CheckRun, tuple[FailedFixAttempt, ...]], FixProposal | None
    ] | None = None

    # Require both a readable explanation and a patch before requesting a trial.
    # إذا رجع المولّد نتيجة ناقصة، يظل تقرير المشكلة متاحًا بدون تجربة اقتراح ناقص.
    def propose(
        self, submission: Submission, failed_check: CheckRun,
        previous_attempts: tuple[FailedFixAttempt, ...] = (),
    ) -> FixProposal | None:
        # Use the original check and prior trials to revise the draft.
        # إذا المولّد ما يدعم المراجعة، تنتهي المحاولات بعد فشل مسودته.
        if previous_attempts:
            if self.revise is None:
                return None
            proposal = self.revise(submission, failed_check, previous_attempts)
        else:
            proposal = self.generate(submission, failed_check)
        if (
            proposal is None
            or not proposal.explanation.strip()
            or not proposal.patch.strip()
        ):
            return None

        return proposal


# Describe a known single-line correction for a specific check.
# سجّل قاعدة فقط إذا كان السطر المتوقع والتعديل الصحيح معروفين لهذا الفحص.
@dataclass(frozen=True)
class LineFixRule:
    original: str
    replacement: str
    explanation: str


# Build a patch from a matching rule and an exact-revision source reader.
# نقطة الربط: قارئ الكود يرجع محتوى الملف من نفس معرّف النسخة وتُمرّر قواعد الفريق هنا.
@dataclass(frozen=True)
class RuleBasedFixProposer:
    read_source: Callable[[Submission, str], str | None]
    rules: Mapping[str, LineFixRule]

    # Return the first applicable draft while preserving all findings in the report.
    # غياب القاعدة أو اختلاف السطر يبقي المشكلة في التقرير بدون تعديل تخميني.
    def propose(
        self, submission: Submission, failed_check: CheckRun,
        previous_attempts: tuple[FailedFixAttempt, ...] = (),
    ) -> FixProposal | None:
        if failed_check.status is not CheckStatus.FAILED:
            return None

        # Skip drafts already tested and look for another applicable rule.
        # القواعد المحلية تختار اقتراحًا مختلفًا من المشاكل المرصودة إذا توفر.
        tried_patches = {attempt.proposal.patch for attempt in previous_attempts}
        for finding in failed_check.findings:
            path, number = finding.file_path, finding.line_number
            rule = self.rules.get(finding.check_id) if finding.check_id else None
            if rule is None or path is None or number is None:
                continue

            # Accept repository-relative paths that can be represented in a diff header.
            # المسار القادم من نتيجة الفحص لازم يشير إلى ملف داخل المستودع.
            file = PurePosixPath(path)
            if (
                not file.parts
                or file.is_absolute()
                or ".." in file.parts
                or any(char.isspace() or char in '\\:"' for char in path)
            ):
                continue

            source = self.read_source(submission, path)
            if source is None:
                continue

            # Verify the original line before constructing the patch in memory.
            # تطابق السطر يمنع اقتراح تعديل مبني على موقع قديم أو محتوى مختلف.
            original = source.splitlines(keepends=True)
            if not 1 <= number <= len(original):
                continue

            line = original[number - 1]
            if (
                line.rstrip("\r\n") != rule.original
                or rule.original == rule.replacement
                or not rule.explanation.strip()
                or len(rule.replacement.splitlines()) > 1
                or "\n" in rule.replacement
                or "\r" in rule.replacement
            ):
                continue

            updated = original.copy()
            updated[number - 1] = rule.replacement + line[len(rule.original):]
            updated_lines = "".join(updated).splitlines(keepends=True)
            diff = unified_diff(original, updated_lines, f"a/{path}", f"b/{path}")
            patch = "".join(
                part if part.endswith("\n") else part + "\n\\ No newline at end of file\n"
                for part in diff
            )
            if patch not in tried_patches:
                return FixProposal(rule.explanation, patch)

        return None
