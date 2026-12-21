# اقتراح إصلاح للمطوّر: قواعد إصلاح سطر واحد (كتبها محمد)، تشتغل داخل محرّك الإصلاح المشترك (backend/shared/fix).
# المحرّك يتولى المحاولات (حتى ٣) والتجربة في النسخة المعزولة، وهذا الملف يبني الـ diff فقط.

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from difflib import unified_diff
from pathlib import Path, PurePosixPath

from backend.shared.fix import CannotPropose
from backend.shared.models import Finding


# Describe a known single-line correction for a specific check.
# سجّل قاعدة فقط إذا كان السطر المتوقع والتعديل الصحيح معروفين لهذا الفحص.
@dataclass(frozen=True)
class LineFixRule:
    original: str
    replacement: str
    explanation: str


# Exact QA rule IDs and source lines only. Unknown findings need manual review.
# نطابق معرّف الفحص والسطر الأصلي معًا، ونترك الحالات غير المعروفة للمراجعة اليدوية.
DEFAULT_RULES = {
    "blank": LineFixRule("    if not title:", "    if not title.strip():",
                         "تجاهل الفراغات عند التحقق من عنوان الكتاب قبل الحفظ."),
    "blank-title-js": LineFixRule("  if (!input.length) return false;",
                                  "  if (!input.trim().length) return false;",
                                  "ارفض العنوان المكوّن من مسافات قبل إضافة الكتاب."),
    "required-title": LineFixRule("    required = False", "    required = True",
                                  "اجعل إدخال العنوان إلزاميًا قبل حفظ النموذج."),
}


# Build a patch from a matching rule and the project folder at the exact revision.
# مجلد المشروع يكون على نفس معرّف النسخة، وتُمرّر قواعد الفريق هنا (المفتاح هو check_id أي name في Finding).
@dataclass
class RuleBasedFixProposer:
    rules: Mapping[str, LineFixRule]
    _tried: set[str] = field(default_factory=set)  # تعديلات جرّبناها وفشلت في هذه الجولة
    _explanations: dict[str, str] = field(default_factory=dict)  # diff -> شرحه

    def explain_fix(self, diff: str) -> str:
        """المحرّك يطلبه بعد ما يثبت الإصلاح، ويعطيه للمطوّر مع الـ diff."""
        return self._explanations.get(diff, "")

    # Return the first applicable draft while preserving all findings in the report.
    # غياب القاعدة أو اختلاف السطر يبقي المشكلة في التقرير بدون تعديل تخميني.
    def propose(self, findings: list[Finding], project_dir: Path, previous_failures: list[str]) -> str:
        if not previous_failures:
            self._tried.clear()  # جولة جديدة
        root = Path(project_dir).resolve()
        for finding in findings:
            path, number = finding.file, finding.line
            rule = self.rules.get(finding.name)
            if rule is None or number is None:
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

            target = (root / path).resolve()
            if root not in target.parents or not target.is_file():
                continue
            source = target.read_text(encoding="utf-8")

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
            if patch not in self._tried:
                self._tried.add(patch)
                self._explanations[patch] = rule.explanation
                return patch

        raise CannotPropose("ما فيه قاعدة إصلاح تنطبق على هذي المشكلة")


# Optional provider contract. No network client or credentials are created here.
# عقد اختياري لمولّد الاقتراحات ولا ننشئ هنا أي اتصال أو مفاتيح خارجية.
@dataclass
class GeneratedFixProposer:
    generate: "Callable[[list[Finding], Path, list[str]], tuple[str, str]]"
    _explanations: dict[str, str] = field(default_factory=dict)

    def propose(self, findings, project_dir, previous_failures):
        # Return a draft only. The shared policy and isolated QA must both pass.
        # نعيد مسودة فقط ويجب أن تجتاز السياسة وفحص الجودة المعزول.
        try:
            patch, reason = self.generate(findings, Path(project_dir), list(previous_failures))
        except Exception as exc:
            raise CannotPropose("تعذّر توليد اقتراح") from exc
        if (not isinstance(patch, str) or not patch.startswith("--- ") or len(patch)>100000
                or not isinstance(reason, str) or not reason.strip() or len(reason)>2000):
            raise CannotPropose("لم يُرجع المولّد تعديلًا صالحًا مع شرح")
        self._explanations[patch] = reason
        return patch

    def explain_fix(self, diff):
        return self._explanations.get(diff, "")
