# محرك الإصلاح المشترك: يقترح، ويجرّب في نسخة معزولة، ويعيد المحاولة، ويسلّم الـ diff إذا ثبت.
# الأمن والجودة والمطوّر كلهم يستخدمونه. الفرق بين المراحل في "كيف نتحقق": يمرّ لـ prove من كل مرحلة.
from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from backend.shared.models import Attempt, Finding, FixProposal

DEFAULT_ATTEMPTS = 3


class CannotPropose(Exception):
    """ما نقدر نقترح إصلاح لهذي الثغرة (مثلاً ما فيه نسخة مصلّحة). نوقف ونشرح فقط."""


class BadProposal(Exception):
    """الاقتراح نفسه مرفوض (رد غلط أو تعديل ما ينطبق). تُحسب محاولة فاشلة ونعيد مع السبب."""


class Proposer(Protocol):
    def propose(self, findings: list[Finding], project_dir: Path, previous_failures: list[str]) -> str:
        """يرجّع diff بصيغة unified. previous_failures: أسباب فشل المحاولات السابقة."""


# prove: يجرّب الـ diff في نسخة معزولة ويرجّع قائمة أسباب الفشل. فاضية = نجح.
Prove = Callable[[Path, str], list[str]]
# check_diff: فحص الـ diff قبل التجربة (مثلاً: ما لمس الاختبارات). يرجّع أسباب الرفض.
CheckDiff = Callable[[str], list[str]]


def propose_and_prove(
    findings: list[Finding],
    project_dir: Path,
    *,
    commit: str,
    proposer: Proposer,
    prove: Prove,
    check_diff: CheckDiff = lambda diff: [],
    max_attempts: int = DEFAULT_ATTEMPTS,
) -> FixProposal:
    """المحاولة الفاشلة تُعاد مع سبب الفشل، لين ينجح أو تنتهي المحاولات (الافتراضي 3).

    إذا ما ثبت إصلاح: proven=False وبدون diff، والمطوّر يشوف الشرح فقط.
    """
    fingerprints = [f.fingerprint for f in findings]
    attempts: list[Attempt] = []
    failures: list[str] = []
    for number in range(1, max_attempts + 1):
        try:
            diff = proposer.propose(findings, Path(project_dir), list(failures))
        except CannotPropose as e:
            attempts.append(Attempt(number=number, ok=False, failures=[str(e)]))
            return FixProposal(fingerprints=fingerprints, commit=commit, proven=False, attempts=attempts, note=str(e))
        except BadProposal as e:
            failures = [str(e)]
            attempts.append(Attempt(number=number, ok=False, failures=failures))
            continue
        if not diff.strip():
            failures = ["ما طلع تعديل"]
            attempts.append(Attempt(number=number, ok=False, failures=failures))
            continue
        failures = check_diff(diff)
        if not failures:
            failures = prove(Path(project_dir), diff)
        if not failures:
            attempts.append(Attempt(number=number, ok=True, diff=diff))
            # المقترِح اللي يعرف يشرح إصلاحه (explain_fix) يعطي المطوّر الشرح مع الـ diff.
            explain = getattr(proposer, "explain_fix", None)
            return FixProposal(fingerprints=fingerprints, commit=commit, proven=True, diff=diff, attempts=attempts,
                               explanation=explain(diff) if callable(explain) else "")
        attempts.append(Attempt(number=number, ok=False, diff=diff, failures=failures))
    return FixProposal(
        fingerprints=fingerprints, commit=commit, proven=False, attempts=attempts,
        note=f"ما ثبت إصلاح بعد {max_attempts} محاولات: {'; '.join(failures)}",
    )
