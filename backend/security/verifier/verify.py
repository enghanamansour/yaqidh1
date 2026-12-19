# المحقّق: كود عادي يقرر هل الثغرة انقفلت، بمقارنة الفحص القديم بإعادة الفحص عن طريق البصمة.
# نفس المدخلات تعطي نفس النتيجة. وما يستدعي ذكاء اصطناعي أبداً.
from __future__ import annotations

import re
from enum import Enum

from pydantic import BaseModel, Field

from backend.shared.models import Finding


class FailureReason(str, Enum):
    STILL_PRESENT = "still_present"  # الثغرة باقية
    NEW_FROM_FIX = "new_from_fix"  # ظهرت ثغرة جديدة بسبب الإصلاح
    TOOL_DID_NOT_RUN = "tool_did_not_run"  # أداة ما اشتغلت
    FORBIDDEN_CHANGE = "forbidden_change"  # الإصلاح لمس شي ممنوع


class Failure(BaseModel):
    reason: FailureReason
    detail: str  # يرجع لمحرّك الإصلاح في المحاولة التالية، ويُعرض للمطوّر
    fingerprint: str = ""
    tool: str = ""


class Verification(BaseModel):
    commit: str  # الـ commit اللي انفحص. أي commit جديد يلغي هذه النتيجة
    ok: bool
    closed: list[str] = Field(default_factory=list)
    still_present: list[str] = Field(default_factory=list)
    new: list[str] = Field(default_factory=list)  # جديدة بمستوى high: تفشّل الإصلاح
    new_low: list[str] = Field(default_factory=list)  # جديدة بمستوى low: تمرّ وتنسجّل بس
    new_from_db_update: list[str] = Field(default_factory=list)  # جديدة لأن قاعدة Trivy صارت أحدث، مو بسبب الإصلاح
    failures: list[Failure] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


def verify(
    previous: list[Finding],
    current: list[Finding],
    *,
    commit: str,
    tools_run: set[str],
    required_tools: set[str] = frozenset({"trivy", "semgrep"}),
    previous_versions: dict[str, str] | None = None,
    current_versions: dict[str, str] | None = None,
    components_before: set[str] | None = None,
    targets: set[str] | None = None,
) -> Verification:
    """previous: ثغرات الفحص السابق. current: ثغرات إعادة الفحص.

    tools_run: الأدوات اللي اشتغلت فعلاً في إعادة الفحص. لو أداة مطلوبة ما اشتغلت، ما نقدر نحكم،
    فنرجّع فشل باسمها ولا نعتبرها "نظيفة" أبداً.
    components_before: كل مكتبة شافها الفحص السابق، لنفرّق ثغرة جاءت من تحديث قاعدة Trivy.
    targets: بصمات الثغرات اللي الإصلاح يستهدفها. غيرها لو بقيت ما تعتبر فشل (None = كلها مستهدفة).
    """
    previous_versions = previous_versions or {}
    current_versions = current_versions or {}

    missing = sorted(required_tools - tools_run)
    if missing:
        return Verification(
            commit=commit, ok=False,
            failures=[Failure(reason=FailureReason.TOOL_DID_NOT_RUN, tool=t, detail=f"{t} ما اشتغل في إعادة الفحص") for t in missing],
        )
    for label, items in (("السابق", previous), ("إعادة الفحص", current)):
        if len({f.fingerprint for f in items}) != len(items):
            raise ValueError(f"بصمات مكررة في فحص {label}")
    old_rules, new_rules = previous_versions.get("semgrep-rules"), current_versions.get("semgrep-rules")
    if old_rules and new_rules and old_rules != new_rules:
        return Verification(
            commit=commit, ok=False,
            failures=[Failure(reason=FailureReason.TOOL_DID_NOT_RUN, tool="semgrep",
                              detail=f"قواعد semgrep تغيّرت ({old_rules} إلى {new_rules})، إعادة الفحص ما تثبت الإغلاق")],
        )

    now = {f.fingerprint: f for f in current}
    before = {f.fingerprint: f for f in previous}
    result = Verification(commit=commit, ok=True)

    for fp, f in sorted(before.items()):
        if fp in now:
            result.still_present.append(fp)
            if targets is None or fp in targets:
                result.failures.append(Failure(
                    reason=FailureReason.STILL_PRESENT, fingerprint=fp,
                    detail=f"{f.name} في {f.file} ما انقفلت"))
        else:
            result.closed.append(fp)

    db_changed = ("trivy-db" in previous_versions and "trivy-db" in current_versions
                  and previous_versions["trivy-db"] != current_versions["trivy-db"])
    if db_changed and components_before is None:
        result.warnings.append("قاعدة trivy تغيّرت وما نعرف المكتبات السابقة، فالثغرات الجديدة ما انفصلت")
    if db_changed and result.closed:
        result.warnings.append("قاعدة trivy تغيّرت، بعض الإغلاقات قد تكون من القاعدة وليس من الإصلاح")

    for fp, f in sorted(now.items()):
        if fp in before:
            continue
        # نفس المكتبة ونفس النسخة كما كانت، لكن القاعدة أحدث: الكود ما تغيّر والقاعدة تعلّمت أكثر.
        from_db = (db_changed and f.tool == "trivy" and bool(f.package)
                   and components_before is not None
                   and f"{f.package}=={f.installed_version}" in components_before)
        if from_db:
            result.new_from_db_update.append(fp)
            continue
        if f.severity == "low":
            # قرارنا: الثغرة الجديدة low ما تفشّل الإصلاح (low ما توقف الإطلاق أصلاً)، لكن نسجّلها.
            result.new_low.append(fp)
            result.warnings.append(f"ظهرت ثغرة جديدة low: {f.name} في {f.file}")
            continue
        result.new.append(fp)
        result.failures.append(Failure(
            reason=FailureReason.NEW_FROM_FIX, fingerprint=fp,
            detail=f"ظهرت ثغرة جديدة {f.name} في {f.file} بعد الإصلاح"))

    result.ok = not result.failures
    return result


# --- الإصلاح يعدّل كود المشروع فقط ---

_TEST_FILE = re.compile(r"(^|/)(tests?|__tests__)/|(^|/)test_[^/]*\.py$|_test\.py$|(^|/)conftest\.py$|\.(test|spec)\.[jt]sx?$")
_SCANNER_CONFIG = re.compile(
    r"(^|/)(semgrep-rules|\.semgrep)(/|$)|(^|/)\.semgrepignore$|(^|/)\.trivyignore(\.yaml)?$|(^|/)trivy\.ya?ml$|(^|/)config/policy\.yaml$|\.rego$")
_SUPPRESSION = re.compile(r"nosemgrep|nosec|#\s*noqa|trivy:ignore|pragma:\s*no\s*cover", re.IGNORECASE)


def check_diff(diff: str) -> list[Failure]:
    """يفحص diff الإصلاح (صيغة unified). الذكاء الاصطناعي يعدّل كود المشروع فقط، مو الاختبارات
    ولا قواعد الأدوات ولا تعليقات التجاهل. أي مخالفة ترفض الإصلاح."""
    failures: list[Failure] = []
    current = ""
    for line in diff.splitlines():
        if line.startswith("+++ "):
            path = line[4:].strip()
            current = path[2:] if path.startswith("b/") else path
            if current == "/dev/null":
                continue
            if _TEST_FILE.search(current):
                failures.append(Failure(reason=FailureReason.FORBIDDEN_CHANGE, detail=f"الإصلاح لمس ملف اختبارات: {current}"))
            elif _SCANNER_CONFIG.search(current):
                failures.append(Failure(reason=FailureReason.FORBIDDEN_CHANGE, detail=f"الإصلاح لمس إعدادات أداة فحص: {current}"))
        elif line.startswith("--- ") and line[4:].strip() not in {"/dev/null"}:
            path = line[4:].strip()
            path = path[2:] if path.startswith("a/") else path
            if _TEST_FILE.search(path) or _SCANNER_CONFIG.search(path):
                # حذف أو إعادة تسمية ملف ممنوع: يظهر هنا لأن +++ قد يكون /dev/null
                if not any(f.detail.endswith(path) for f in failures):
                    failures.append(Failure(reason=FailureReason.FORBIDDEN_CHANGE, detail=f"الإصلاح لمس ملف ممنوع: {path}"))
        elif line.startswith("+") and _SUPPRESSION.search(line):
            failures.append(Failure(reason=FailureReason.FORBIDDEN_CHANGE,
                                    detail=f"الإصلاح أضاف تعليق تجاهل للأداة في {current or 'ملف'}"))
    return failures
