# الثغرة أو المشكلة (Finding): الشكل الموحّد اللي تستخدمه المراحل الثلاث.
# فيه ١٤ حقل للنظام، ومعها تقرير الأداة الكامل كما طلع منها، إلا قيم الأسرار فتُحذف قبل الحفظ.
from __future__ import annotations

import copy
import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

# مستويان فقط: high يوقف الإطلاق، low يمرّ. القاعدة اللي تحوّل مستوى الأداة إلى هذين في السياسة.
Severity = Literal["high", "low"]


def clean_raw_report(tool: str, raw: dict[str, Any]) -> dict[str, Any]:
    """نسخة من تقرير الأداة بدون أي قيمة سر. التقرير الأصلي ما ينلمس.

    Trivy: الثغرة السرية فيها Match وCode، وفيهما نص السر (حتى لو مموّه). نحذفهما.
    Semgrep: lines وmetavars فيهما أسطر الكود وقيم المتغيرات المطابقة، وقد يكون فيها سر. نحذفهما.
    """
    cleaned = copy.deepcopy(raw)
    if tool == "trivy" and "RuleID" in cleaned:
        cleaned.pop("Match", None)
        cleaned.pop("Code", None)
    elif tool == "semgrep" and isinstance(cleaned.get("extra"), dict):
        cleaned["extra"].pop("lines", None)
        cleaned["extra"].pop("metavars", None)
    return cleaned


def clean_tool_output(tool: str, text: str) -> str:
    """نفس التنظيف لكن على تقرير الأداة الكامل (نص JSON) قبل ما نحفظه. لو ما قدرنا نقرأه ما نحفظه أبداً."""
    try:
        data = json.loads(text)
    except ValueError:
        return ""
    if tool == "trivy":
        for result in data.get("Results") or []:
            result["Secrets"] = [clean_raw_report("trivy", s) for s in result.get("Secrets") or []]
            if not result["Secrets"]:
                result.pop("Secrets")
    elif tool == "semgrep":
        data["results"] = [clean_raw_report("semgrep", r) for r in data.get("results") or []]
    return json.dumps(data, ensure_ascii=False)


class Finding(BaseModel):
    """ثغرة (من الأمن) أو مشكلة (من الجودة). نفس الشكل في المراحل الثلاث."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    tool: str = Field(min_length=1)  # trivy أو semgrep أو playwright
    name: str = Field(min_length=1)  # اسم الثغرة أو القاعدة، مثل CVE-2018-1000656
    file: str = Field(min_length=1)  # مسار الملف داخل المشروع
    line: int | None = Field(default=None, ge=1)  # فارغ لمكتبات لا تُنسب لسطر
    severity: Severity  # high أو low فقط
    original_severity: str = ""  # مستوى الأداة الأصلي بحروف صغيرة، مثل critical أو warning
    description: str = ""
    package: str = ""  # للمكتبات فقط
    installed_version: str = ""
    fixed_version: str = ""
    fingerprint: str = Field(min_length=1)  # بصمة ثابتة، بدون رقم السطر
    cwe: str = ""
    link: str = ""
    tool_confidence: str = ""  # مدى تأكد الأداة، إن ذكرته
    # تقرير الأداة لهذه الثغرة كما طلع منها، لعرضه كاملاً للمطوّر. قيم الأسرار تُحذف تلقائياً.
    raw_report: dict[str, Any] = Field(default_factory=dict)

    @field_validator("original_severity")
    @classmethod
    def _lower(cls, value: str) -> str:
        return value.strip().lower()

    @model_validator(mode="after")
    def _strip_secrets(self) -> Finding:
        cleaned = clean_raw_report(self.tool, self.raw_report)
        if cleaned != self.raw_report:
            # الكائن مجمّد، فنكتب عبر __dict__ مرة واحدة هنا فقط.
            object.__setattr__(self, "raw_report", cleaned)
        return self
