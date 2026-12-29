# إصلاح أكثر من مشكلة في تعديل واحد. الاقتراح ما يثبت إلا لو نجحت كل الفحوصات، فلازم يغطي كل المشاكل مع بعض.
# نستبدل النص المعروف فقط، ولو ما لقيناه بالضبط مرة وحدة ما نخمّن.
from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from difflib import unified_diff
from pathlib import Path

from backend.shared.fix import CannotPropose
from backend.shared.fix.engine import Proposer
from backend.shared.models import Finding


@dataclass(frozen=True)
class Change:
    file: str  # مسار الملف داخل المشروع
    before: str
    after: str


@dataclass(frozen=True)
class BlockFixRule:
    """كل حل في options قائمة تعديلات، ونستخدم أول حل تنطبق كل تعديلاته."""
    explanation: str
    options: Sequence[Sequence[Change]]


@dataclass
class BlockFixProposer:
    rules: Mapping[str, BlockFixRule]  # المفتاح هو name في Finding
    fallback: Proposer
    _explanations: dict[str, str] = field(default_factory=dict)

    def explain_fix(self, diff: str) -> str:
        if diff in self._explanations:
            return self._explanations[diff]
        explain = getattr(self.fallback, "explain_fix", None)
        return explain(diff) if callable(explain) else ""

    def propose(self, findings: list[Finding], project_dir: Path, previous_failures: list[str]) -> str:
        if not any(f.name in self.rules for f in findings):
            return self.fallback.propose(findings, project_dir, previous_failures)
        if previous_failures:
            raise CannotPropose("جرّبنا الإصلاح المعروف وما نجح")
        root = Path(project_dir).resolve()
        files: dict[str, tuple[str, str]] = {}  # الملف -> (قبل، بعد)
        for finding in findings:
            rule = self.rules.get(finding.name)
            fixed = next((f for option in rule.options if (f := _apply(root, files, option))), None) if rule else None
            if fixed is None:
                raise CannotPropose(f"ما فيه إصلاح معروف لمشكلة {finding.name}")
            files = fixed
        diff = "".join(_diff(path, *files[path]) for path in sorted(files))
        self._explanations[diff] = "\n".join(dict.fromkeys(self.rules[f.name].explanation for f in findings))
        return diff


def _apply(root: Path, files: dict[str, tuple[str, str]], changes: Sequence[Change]) -> dict[str, tuple[str, str]] | None:
    """يطبّق التعديلات على نسخة في الذاكرة. يرجّع None لو أي نص ما انلقى مرة وحدة بالضبط."""
    files = dict(files)
    for change in changes:
        if change.file not in files:
            path = (root / change.file).resolve()
            if root not in path.parents or not path.is_file():
                return None
            try:
                source = path.read_bytes().decode("utf-8")
            except (OSError, UnicodeDecodeError):
                return None
            files[change.file] = source, source
        source, current = files[change.file]
        newline = "\r\n" if "\r\n" in source else "\n"  # نحافظ على نهايات أسطر المشروع، وإلا التعديل ما ينطبق
        before, after = (text.replace("\n", newline) for text in (change.before, change.after))
        if current.count(before) != 1:
            return None
        files[change.file] = source, current.replace(before, after)
    return files


def _diff(path: str, before: str, after: str) -> str:
    old, new = (text.splitlines(keepends=True) for text in (before, after))
    return "".join(line if line.endswith("\n") else line + "\n\\ No newline at end of file\n"
                   for line in unified_diff(old, new, f"a/{path}", f"b/{path}"))
