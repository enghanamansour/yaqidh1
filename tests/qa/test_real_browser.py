# فحص حقيقي: متصفح Chromium على التطبيق التجريبي نفسه. ينتخطى لو Playwright أو المتصفح غير مثبّت.
# يتأكد إن الفحوصات تلقى الخلل المزروع بالضبط، وإن تجربة الإصلاح المعزولة تشوف الكود بعد التعديل.
import shutil
from difflib import unified_diff
from pathlib import Path

import pytest

from backend.developer import CheckStatus, Submission
from backend.developer.fix import RuleBasedFixProposer
from backend.developer.fix.blocks import BlockFixProposer
from backend.developer.routes import DeveloperStatus, review_submission
from backend.qa import QaService
from backend.qa.fix.maktabti import RULES
from backend.qa.store import HealOverride, HealRegistry

ROOT = Path(__file__).resolve().parents[2]
SUB = Submission("demo/maktabati", "a4c91e8", 7)
PLANTED = {"errors_do_not_leak_internals", "search_resists_sql_injection", "session_expires_after_inactivity"}


def _browser_available() -> bool:
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            p.chromium.launch().close()
        return True
    except Exception:  # noqa: BLE001 - أي سبب (مو مثبّت، أو المتصفح ناقص) = نتخطى
        return False


pytestmark = pytest.mark.skipif(not _browser_available(), reason="Playwright أو Chromium غير مثبّت")


def fetch(repo, sha, dest, change=None):
    """نسخة مثل أرشيف GitHub: نهايات أسطر LF، حتى لو git على ويندوز حفظها CRLF (core.autocrlf).
    change: (ملف، قبل، بعد) لمحاكاة تعديل المطوّر."""
    target = Path(dest) / "demo_app"
    shutil.copytree(ROOT / "demo_app", target, ignore=shutil.ignore_patterns("__pycache__", "*.db", "tests"))
    for path in target.rglob("*"):
        if path.suffix in {".py", ".html", ".svg", ".css", ".txt"}:
            path.write_bytes(path.read_bytes().replace(b"\r\n", b"\n"))
    if change:
        name, before, after = change
        path = Path(dest) / name
        text = path.read_text(encoding="utf-8")
        assert before in text
        path.write_text(text.replace(before, after), encoding="utf-8", newline="\n")


@pytest.fixture(scope="module")
def qa():
    return QaService(fetch, app_module="demo_app.app")


def test_real_scan_finds_exactly_the_planted_defects(qa):
    run = qa.check_revision(SUB)
    assert run.status is CheckStatus.FAILED
    assert {f.name for f in run.findings} == PLANTED
    assert all(f.tool == "playwright" and f.severity == "high" and f.file == "demo_app/app.py" and f.line
               for f in run.findings)
    assert {f.raw_report["kind"] for f in run.findings} == {"app"}  # الخلل المزروع كله في التطبيق
    assert not any("متذبذب" in d for d in run.details)


def test_real_renamed_element_is_a_broken_test_not_an_app_defect():
    # The developer renamed the card's test id: the app still works, the checks that rely on it are broken.
    # المطوّر غيّر اسم البطاقة: التطبيق شغال، والفحوصات اللي تعتمد عليها هي اللي انكسرت.
    change = ("demo_app/templates/_card.html", 'data-testid="book-card"', 'data-testid="book-item"')
    qa = QaService(lambda r, s, d: fetch(r, s, d, change), app_module="demo_app.app")
    run = qa.check_revision(SUB)
    kinds = {f.name: f.raw_report["kind"] for f in run.findings}
    assert kinds == {"search_finds_books_by_title_and_author": "test", "search_resists_sql_injection": "test",
                     "errors_do_not_leak_internals": "app", "session_expires_after_inactivity": "app"}
    # The broken tests get one proven heal: the new name, found on the page, changed only in the checks file.
    # الاختبارين المكسورين ياخذون إصلاح واحد مثبت: الاسم الجديد من الصفحة، والتعديل في ملف الفحوصات على المحدِّد بس.
    heals = {f.name: f.raw_report.get("heal") for f in run.findings}
    for name in ("search_finds_books_by_title_and_author", "search_resists_sql_injection"):
        assert heals[name]["proven"] and heals[name]["selectors"] == {
            "[data-testid=book-card]": "[data-testid=book-item]"}
    diff = heals["search_finds_books_by_title_and_author"]["diff"]
    assert diff.startswith("--- a/backend/qa/checks/maktabti.py")
    changed = [line for line in diff.splitlines() if line[:1] in "+-" and line[:3] not in ("---", "+++")]
    assert changed and all("book-card" in line or "book-item" in line for line in changed)
    assert heals["errors_do_not_leak_internals"] is None  # خطأ تطبيق: ما نلمس اختباره
    # After the heal, search passes and the SQL injection check finds the planted vulnerability again.
    # بعد الإصلاح البحث ينجح، وفحص حقن SQL يرجع يلقى الثغرة المزروعة.
    assert heals["search_finds_books_by_title_and_author"]["after"] == "ينجح"
    assert heals["search_resists_sql_injection"]["after"].startswith("يكشف خطأ في التطبيق")


def test_real_isolated_trial_sees_the_patched_code(qa):
    app = (ROOT / "demo_app" / "app.py").read_bytes().decode("utf-8").replace("\r\n", "\n").splitlines(keepends=True)
    # Line 1 is an Arabic comment that also mentions debug=True, so the patch also covers Arabic text.
    # السطر الأول تعليق عربي فيه نفس الكلمة، فالتعديل يغطي العربي بعد.
    fixed = [line.replace("debug=True", "debug=False") for line in app]
    diff = "".join(unified_diff(app, fixed, "a/demo_app/app.py", "b/demo_app/app.py"))
    run = qa.check_isolated_patch(SUB, diff)
    assert run.status is CheckStatus.FAILED  # باقي خللين ما انصلحوا
    assert {f.name for f in run.findings} == PLANTED - {"errors_do_not_leak_internals"}


def test_real_recheck_with_the_approved_heal_sees_only_the_app_defects(tmp_path):
    # After the reviewer approves the heal, the renamed card no longer breaks any check: only the planted defects stay.
    # بعد ما يعتمد المراجع الإصلاح، تغيير اسم البطاقة ما يكسر أي فحص، ويبقى الخلل المزروع بس.
    heals = HealRegistry(tmp_path / "heals.json")
    heals.add([HealOverride(old="[data-testid=book-card]", new="[data-testid=book-item]", by="sara", at="t",
                            repository=SUB.repository, pull_request=SUB.pull_request, commit=SUB.revision, diff="")])
    change = ("demo_app/templates/_card.html", 'data-testid="book-card"', 'data-testid="book-item"')
    qa = QaService(lambda r, s, d: fetch(r, s, d, change), app_module="demo_app.app", heals=heals)
    run = qa.check_revision(SUB, heal=False)
    assert {f.name for f in run.findings} == PLANTED
    assert {f.raw_report["kind"] for f in run.findings} == {"app"}


def test_real_store_problems_get_one_proven_fix(tmp_path):
    # The four problems of the first real pull request, fixed together and proven by every check.
    # المشاكل الأربع في أول طلب حقيقي: تعديل واحد يصلحها، وكل الفحوصات تنجح بعده.
    change = ("demo_app/app.py", "DO UPDATE SET quantity = quantity + 1", "DO NOTHING")
    qa = QaService(lambda r, s, d: fetch(r, s, d, change), app_module="demo_app.app")
    fetch(SUB.repository, SUB.revision, tmp_path, change)
    report = review_submission(SUB, qa, BlockFixProposer(RULES, RuleBasedFixProposer({})), tmp_path)
    assert {f.name for f in report.original_check.findings} == PLANTED | {"cart_add_and_quantity_work"}
    assert report.status is DeveloperStatus.FIX_READY_FOR_DEVELOPER and report.fix_attempts == 1
