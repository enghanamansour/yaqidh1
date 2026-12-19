# محرك السياسة: كود عادي يقرر يمر أو يتوقف. ما يستدعي ذكاء اصطناعي أبداً.
from __future__ import annotations

from collections.abc import Mapping
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.shared.models import Finding, Severity


class PolicyError(Exception):
    """ملف السياسة ناقص أو غلط. ما نتجاهله أبداً، لأن سياسة معطوبة ما تعني "يمر"."""


class ExceptionRules(BaseModel):
    model_config = ConfigDict(extra="forbid")

    require_justification: bool = True
    require_human_approval: bool = True
    # المستويات الأصلية اللي تقبل استثناء. فاضية = أي مستوى.
    allowed_for: list[str] = Field(default_factory=lambda: ["medium"])


class Policy(BaseModel):
    # مفاتيح غير معروفة ترفض، وblock_on ما له قيمة افتراضية، فالخطأ الإملائي يفشل بصوت عالي
    # بدل ما يتحول بصمت إلى "لا شي يوقف".
    model_config = ConfigDict(extra="forbid")

    block_on: list[Severity]
    exceptions: ExceptionRules = Field(default_factory=ExceptionRules)


class ExceptionRecord(BaseModel):
    """استثناء لثغرة: ليش تبقى، ومين وافق. السياسة هي اللي تحكم هل يكفي."""

    fingerprint: str
    justification: str = ""
    approved_by: str = ""


class Decision(BaseModel):
    """القرار. السياسة هي اللي تنتجه فقط."""

    result: Literal["pass", "fail"]
    blocking: list[str] = Field(default_factory=list)  # بصمات الثغرات اللي أوقفت
    reasons: list[str] = Field(default_factory=list)


def load_policy(path: Path) -> Policy:
    path = Path(path)
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    except OSError as e:
        raise PolicyError(f"ما قدرنا نقرأ ملف السياسة {path}: {e}") from e
    except yaml.YAMLError as e:
        raise PolicyError(f"ملف السياسة {path} مو YAML صحيح: {e}") from e
    if not isinstance(raw, dict):
        raise PolicyError(f"ملف السياسة {path} لازم يحتوي قاموس")
    try:
        return Policy.model_validate(raw)
    except ValidationError as e:
        raise PolicyError(f"ملف السياسة {path} فيه خطأ: {e}") from e


def _exception_problem(finding: Finding, record: ExceptionRecord | None, policy: Policy) -> str | None:
    """None لو الاستثناء صحيح. غير كذا نص يشرح ليش ما يكفي."""
    rules = policy.exceptions
    if record is None:
        return ""  # ما فيه استثناء أصلاً
    if rules.allowed_for and finding.original_severity not in rules.allowed_for:
        return f"{finding.fingerprint}: الاستثناء ما ينفع لمستوى {finding.original_severity or 'غير معروف'}"
    if rules.require_justification and not record.justification.strip():
        return f"{finding.fingerprint}: الاستثناء بدون مبرر"
    if rules.require_human_approval and not record.approved_by.strip():
        return f"{finding.fingerprint}: الاستثناء بدون موافقة شخص"
    return None


def evaluate(
    findings: list[Finding],
    policy: Policy,
    exceptions: Mapping[str, ExceptionRecord] | None = None,
) -> Decision:
    """ثغرة تحسب موقِفة إذا مستواها ضمن block_on وما عندها استثناء صحيح."""
    exceptions = exceptions or {}
    blocking: list[str] = []
    notes: list[str] = []
    for finding in findings:
        if finding.severity not in policy.block_on:
            continue
        problem = _exception_problem(finding, exceptions.get(finding.fingerprint), policy)
        if problem is None:
            continue  # استثناء صحيح
        blocking.append(finding.fingerprint)
        if problem:
            notes.append(problem)
    blocking.sort()
    if not blocking:
        return Decision(result="pass", reasons=["ما فيه ثغرة تمنع الإطلاق"])
    return Decision(result="fail", blocking=blocking, reasons=[f"{len(blocking)} ثغرة تمنع الإطلاق", *sorted(notes)])
