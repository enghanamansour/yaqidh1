# إصلاح الاختبار المكسور: لما عنصر يتغيّر اسمه والتطبيق شغال، نلقى اسمه الجديد ونقترح تعديل المحدِّد في الفحص بس.
# القواعد (بالكود، بدون LLM):
#   البديل لازم يكون عنصر من نفس النوع وفيه نفس المحتوى، وواحد بالضبط. أكثر من واحد = ما نخمّن.
#   التعديل يغيّر نص المحدِّد فقط. الشرط (assert) والقيم المتوقعة ما تنلمس.
#   الإثبات مزدوج (في service.py): ينجح على النسخة الحالية، ويفشل لو حذفنا العنصر الجديد من التطبيق عمداً.
#   الناتج اقتراح ينتظر موافقة مراجع QA، وما ينطبق تلقائياً.
from __future__ import annotations

import inspect
import re
import shutil
from collections.abc import Iterable, Mapping
from difflib import unified_diff
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]  # جذر مشروع يقظ (ملفات الفحوصات هنا، مو في مشروع المطوّر)

# The only selector shape we heal: [attr=value] with an optional tag, where attr names the element.
# الشكل الوحيد اللي نصلحه: [خاصية=قيمة] مع نوع العنصر اختياري، والخاصية تعرّف العنصر (data-testid أو name أو id).
_SELECTOR = re.compile(r"^(?P<tag>[a-z][a-z0-9]*)?\[(?P<attr>data-testid|name|id)=(?P<q>[\"']?)(?P<value>[A-Za-z0-9_-]+)(?P=q)\]$")
_VALUE = re.compile(r"^[A-Za-z0-9_-]{1,80}$")
# Files of the app under test where the element is declared; the mutation proof edits only these.
# ملفات التطبيق اللي ينكتب فيها العنصر. تجربة "نكسر السلوك عمداً" تعدّل هذي بس.
APP_FILES = ("*.html", "*.htm", "*.jinja", "*.jinja2", "*.py", "*.js", "*.jsx", "*.ts", "*.tsx", "*.vue")
MUTATED = "yaqidh-removed"

# Elements of the same kind that show the expected content, by their own text or by their label (for inputs).
# عناصر من نفس النوع تعرض المحتوى المتوقع، بنصها أو بعنوانها (label) لحقول الإدخال.
CANDIDATES_JS = """([tag, attr, content]) => {
  const values = [];
  for (const el of document.querySelectorAll(`${tag}[${attr}]`)) {
    const labels = el.labels ? Array.from(el.labels).map(l => l.innerText) : [];
    if ((el.innerText || '').includes(content) || labels.some(t => t.includes(content))) values.push(el.getAttribute(attr));
  }
  return Array.from(new Set(values));
}"""


def parse(selector: str) -> tuple[str, str, str] | None:
    """(نوع العنصر، الخاصية، القيمة) أو None لو شكل المحدِّد ما نصلحه."""
    m = _SELECTOR.match(selector or "")
    return (m["tag"] or "", m["attr"], m["value"]) if m else None


def replace_value(selector: str, value: str) -> str | None:
    """نفس المحدِّد بقيمة جديدة. None لو الشكل ما نصلحه أو القيمة غير صالحة."""
    parts = parse(selector)
    if not parts or not _VALUE.match(value or "") or value == parts[2]:
        return None
    tag, attr, _ = parts
    return f"{tag}[{attr}={value}]"


def candidates(page, selector: str, content: str) -> list[str]:
    """قيم بديلة للمحدِّد من الصفحة الحالية. فاضية لو ما نقدر نصلح هذا الشكل أو ما نعرف المحتوى."""
    parts = parse(selector)
    if not parts or not content:
        return []
    tag, attr, old = parts
    try:
        found = page.evaluate(CANDIDATES_JS, [tag, attr, content])
    except Exception:  # noqa: BLE001 - الصفحة ما تنقرأ: ما فيه بديل، وما نخمّن
        return []
    if not isinstance(found, list):
        return []
    return sorted({v for v in found if isinstance(v, str) and _VALUE.match(v) and v != old})


def mutate(project_dir: Path, selector: str) -> int:
    """يحذف العنصر الجديد من نسخة التطبيق (يغيّر قيمة خاصيته). يرجّع عدد التغييرات: صفر = ما قدرنا نكسره."""
    parts = parse(selector)
    if not parts:
        return 0
    _, attr, value = parts
    pattern = re.compile(rf"""({re.escape(attr)}\s*=\s*)(["']){re.escape(value)}\2""")
    changed = 0
    root = Path(project_dir)
    for glob in APP_FILES:
        for path in root.rglob(glob):
            if not path.is_file():
                continue
            text = path.read_bytes().decode("utf-8", "replace")
            new, n = pattern.subn(lambda m: f"{m[1]}{m[2]}{MUTATED}{m[2]}", text)
            if n:
                path.write_bytes(new.encode("utf-8"))
                changed += n
    return changed


def copy_project(src: Path, dest: Path) -> Path:
    shutil.copytree(src, dest, ignore=shutil.ignore_patterns("__pycache__", ".git", "*.db"))
    return dest


def heal_diff(check_functions: Iterable, mapping: Mapping[str, str]) -> str:
    """diff على ملفات الفحوصات في يقظ: يبدّل نص المحدِّد القديم بالجديد، وما يغيّر أي شي ثاني.

    نتأكد بعد البناء إن كل سطر تغيّر هو نفس السطر القديم مع تبديل المحدِّد فقط.
    """
    files = sorted({Path(inspect.getsourcefile(fn)).resolve() for fn in check_functions})
    parts = []
    for path in files:
        before = path.read_bytes().decode("utf-8").replace("\r\n", "\n")
        after = before
        for old, new in mapping.items():
            for q in ('"', "'"):
                after = after.replace(f"{q}{old}{q}", f"{q}{new}{q}")
        if after == before:
            continue
        old_lines, new_lines = before.splitlines(keepends=True), after.splitlines(keepends=True)
        for a, b in zip(old_lines, new_lines):
            if a != b and _swap(a, mapping) != b:
                raise ValueError("التعديل غيّر أكثر من المحدِّد")
        rel = path.relative_to(ROOT).as_posix() if ROOT in path.parents else path.name
        parts.append("".join(unified_diff(old_lines, new_lines, f"a/{rel}", f"b/{rel}")))
    return "".join(parts)


def _swap(line: str, mapping: Mapping[str, str]) -> str:
    for old, new in mapping.items():
        for q in ('"', "'"):
            line = line.replace(f"{q}{old}{q}", f"{q}{new}{q}")
    return line
