# إصلاح المكتبات: كود عادي (بدون ذكاء اصطناعي) يرفع المكتبة لأقل نسخة تغطي كل ثغراتها.
from __future__ import annotations

import difflib
import re
from pathlib import Path

from packaging.version import InvalidVersion, Version

from backend.shared.fix import CannotPropose
from backend.shared.models import Finding


def _norm(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _fixed_for(finding: Finding) -> Version:
    """أقل نسخة مصلّحة أعلى من الحالية. Trivy قد يعطي عدة فروع مثل "1.0.1, 2.0.0"."""
    try:
        installed = Version(finding.installed_version)
        candidates = sorted(Version(v.strip()) for v in finding.fixed_version.split(",") if v.strip())
    except InvalidVersion as e:
        raise CannotPropose(f"نسخة غير مفهومة لـ {finding.package}") from e
    above = [c for c in candidates if c > installed]
    if not above:
        raise CannotPropose(f"ما فيه نسخة مصلّحة لـ {finding.package} {finding.installed_version}")
    return above[0]


def _candidates(finding: Finding) -> list[Version]:
    try:
        return [Version(v.strip()) for v in finding.fixed_version.split(",") if v.strip()]
    except InvalidVersion:
        return []


class LibraryProposer:
    """يرفع المكتبة لأقل نسخة تغطي ثغراتها. لو الإثبات فشل (مثلاً التطبيق انكسر بالنسخة الجديدة) يجرّب
    النسخة المصلّحة التي بعدها، من بين النسخ اللي تذكرها كل ثغرات المكتبة (حتى الـ low)."""

    def __init__(self) -> None:
        self.extra_findings: list[Finding] = []  # كل ثغرات المكتبات (تعبّيها الخدمة)، عشان نعرف النسخ الأعلى المتاحة
        self._last: dict[tuple[str, str], Version] = {}
        self._explanations: dict[str, str] = {}

    def _ladder(self, key: tuple[str, str], need: Version) -> list[Version]:
        file, pkg = key
        versions = {need}
        for f in [*self.extra_findings]:
            if f.file == file and _norm(f.package) == pkg:
                versions.update(c for c in _candidates(f) if c >= need)
        return sorted(versions)

    def explain_fix(self, diff: str) -> str:
        return self._explanations.get(diff, "")

    def propose(self, findings: list[Finding], project_dir: Path, previous_failures: list[str]) -> str:
        libs = [f for f in findings if f.tool == "trivy" and f.package and f.installed_version]
        if not libs:
            raise CannotPropose("ما فيه مكتبات في هذي الثغرات")
        # لكل ملف ولكل مكتبة: أعلى نسخة مطلوبة بين ثغراتها، فتغطيها كلها.
        targets: dict[tuple[str, str], Version] = {}
        for f in libs:
            key = (f.file, _norm(f.package))
            need = _fixed_for(f)
            targets[key] = max(targets.get(key, need), need)
        if not previous_failures:
            self._last = {}
        else:
            # محاولة ثانية: النسخة اللي بعد اللي جرّبناها، إن وُجدت. ما فيه أعلى = نوقف ونقول.
            moved = False
            for key, need in list(targets.items()):
                higher = [v for v in self._ladder(key, need) if v > self._last.get(key, need)]
                if higher:
                    targets[key], moved = higher[0], True
                else:
                    targets[key] = self._last.get(key, need)
            if not moved:
                raise CannotPropose("ما فيه نسخة أعلى نجرّبها بعد فشل الإثبات")
        self._last = dict(targets)

        diffs = []
        for file in sorted({f for f, _ in targets}):
            path = Path(project_dir) / file
            try:
                old = path.read_bytes().decode("utf-8")  # بنهايات الأسطر الأصلية، وإلا التعديل ما ينطبق
            except OSError as e:
                raise CannotPropose(f"ما قدرنا نقرأ {file}") from e
            lines = old.splitlines(keepends=True)
            for (f, pkg), version in targets.items():
                if f != file:
                    continue
                pattern = re.compile(rf"^(\s*)([A-Za-z0-9_.\-]+)(\[[^\]]*\])?\s*==\s*[^\s;#]+(.*)$")
                for i, line in enumerate(lines):
                    m = pattern.match(line.rstrip("\n"))
                    if m and _norm(m.group(2)) == pkg:
                        newline = "\n" if line.endswith("\n") else ""
                        lines[i] = f"{m.group(1)}{m.group(2)}{m.group(3) or ''}=={version}{m.group(4)}{newline}"
                        break
                else:
                    raise CannotPropose(f"{pkg} في {file} مو مثبّتة بـ == فما نقدر نرفعها تلقائياً")
            diffs.append("".join(difflib.unified_diff(old.splitlines(keepends=True), lines,
                                                      fromfile=f"a/{file}", tofile=f"b/{file}")))
        diff = "".join(diffs)
        self._explanations[diff] = "رفع المكتبات لنسخ مصلّحة: " + "، ".join(
            f"{pkg} {version}" for (_, pkg), version in sorted(targets.items()))
        return diff
