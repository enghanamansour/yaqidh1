# الفحص الواحد: توقّع عن سلوك التطبيق مكتوب كدالة. يرمي AssertionError (أو أي خطأ) لو التوقع ما تحقق.
# نُقل من يقظ الأصلي (src/tools/qa/checks.py)، وزدنا عليه مكان الخطأ المتوقع في كود التطبيق عشان المُصلح يعرف وين يشتغل.
from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Check:
    # Stable ID: becomes Finding.name, and fix rules are keyed on it.
    # المعرّف الثابت: يصير name في Finding، وعليه تنربط قواعد الإصلاح. لا تغيّرينه بعد ما ينربط بقاعدة.
    name: str
    # fn(page, base_url, project_dir). project_dir is the exact revision under test, never Yaqidh's own copy.
    # الفحص يقرأ من project_dir (النسخة اللي تنفحص)، عشان تجربة الإصلاح المعزولة تقرأ الكود بعد التعديل.
    fn: Callable
    description: str  # المتطلب بالعربي كما يقرأه المطوّر والمراجع
    requirement: str = ""  # رقم المتطلب، مثل R-01
    # Where the defect most likely lives in the app under test, relative to the project root.
    # الملف اللي غالباً فيه الخطأ لو فشل الفحص. فاضي = ما نعرف، والمطوّر يشوف "لم يحدده الفاحص".
    source: str = ""
    # Text that marks the line inside `source`. No match leaves the line empty instead of guessing.
    # نص يدل على السطر داخل الملف. لو ما لقيناه نترك رقم السطر فاضي بدل ما نخمّن.
    anchor: str = ""

    def locate(self, project_dir: Path) -> tuple[str | None, int | None]:
        """مكان الخطأ المتوقع: (الملف، رقم السطر). الملف يرجع فقط لو موجود داخل المشروع."""
        if not self.source:
            return None, None
        root = Path(project_dir).resolve()
        path = (root / self.source).resolve()
        # Never point outside the project, whatever the check declares.
        # ما نرجّع مسار خارج المشروع مهما كان المكتوب في الفحص.
        if root not in path.parents or not path.is_file():
            return None, None
        if not self.anchor:
            return self.source, None
        try:
            lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            return self.source, None
        for number, line in enumerate(lines, start=1):
            if self.anchor in line:
                return self.source, number
        return self.source, None
