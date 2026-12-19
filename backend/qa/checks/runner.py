# المشغّل: يشغّل فحوصات QA في متصفح حقيقي (Playwright)، ويحوّل الفحص الفاشل إلى Finding المشترك.
# نُقل من يقظ الأصلي (src/tools/qa/playwright_tool.py) بنفس القواعد:
#   الفحص الفاشل ينعاد (مرتين افتراضياً). نجح بعد إعادة = متذبذب: ينسجل بس ما يصير مشكلة. فشل كل مرة = مشكلة high.
#   البصمة من اسم الفحص ومكانه، مو من رسالة الخطأ، فنفس المشكلة تاخذ نفس البصمة بين الفحوصات.
from __future__ import annotations

import urllib.error
import urllib.request
from collections.abc import Callable, Collection, Mapping, Sequence
from contextlib import AbstractContextManager
from dataclasses import dataclass, field
from pathlib import Path

from backend.developer import problem
from backend.shared.models import Finding

from .app_server import QaToolError
from .check import Check
from .classify import UNCLEAR, classify

RETRIES = 2
TOOL = "playwright"


@dataclass
class CheckResult:
    check: Check
    passed: bool
    attempts: int
    detail: str = ""
    kind: str = ""  # تصنيف الفشل (classify.py): app أو test أو unclear. فاضي لو نجح
    evidence: dict = field(default_factory=dict)

    @property
    def flaky(self) -> bool:
        return self.passed and self.attempts > 1


@dataclass
class QaScan:
    findings: list[Finding]
    flaky: list[str]
    versions: dict[str, str]
    checked: list[str] = field(default_factory=list)


def _message(error: BaseException) -> str:
    text = " ".join(str(error).split())
    if isinstance(error, AssertionError) and text:
        return text[:500]
    return f"{type(error).__name__}: {text}"[:500]


def run_check(check: Check, new_page: Callable[[], AbstractContextManager], base_url: str, project_dir: Path,
              retries: int = RETRIES) -> CheckResult:
    """new_page() يعطي صفحة جديدة في كل محاولة، فالإعادة ما ترث حالة المحاولة الفاشلة."""
    detail, last = "", None
    for attempt in range(1, retries + 2):
        try:
            with new_page() as page:
                check.fn(page, base_url, project_dir)
            return CheckResult(check, True, attempt)
        except Exception as e:  # noqa: BLE001 - أي خطأ داخل الفحص (شرط، مهلة، انهيار) يُحسب فشل
            detail, last = _message(e), e
    # The last attempt decides, like the detail shown to the developer.
    # التصنيف من آخر محاولة، مثل الرسالة اللي تنعرض.
    kind, evidence = classify(last)
    return CheckResult(check, False, retries + 1, detail, kind, evidence)


def to_findings(results: Sequence[CheckResult], project_dir: Path) -> list[Finding]:
    """كل فحص فشل في كل المحاولات يصير Finding واحد (high) بالشكل المشترك."""
    findings = []
    for r in results:
        if r.passed:
            continue
        file, line = r.check.locate(project_dir)
        finding = problem(
            f"ما تحقق المتطلب: {r.check.description}", file_path=file, line_number=line, check_id=r.check.name,
            expected=r.check.description, actual=r.detail or "الفحص فشل بدون رسالة", tool=TOOL, severity="high")
        # The classification travels in raw_report: Finding is shared and has no field for it, and the fingerprint stays the same.
        # التصنيف يروح في raw_report: Finding مشترك وما فيه حقل له، والبصمة ما تتغيّر بسببه.
        raw = {**finding.raw_report, "kind": r.kind or UNCLEAR, **r.evidence}
        findings.append(finding.model_copy(update={"raw_report": raw}))
    return sorted(findings, key=lambda f: (f.name, f.fingerprint))


class PlaywrightRunner:
    name = TOOL

    def __init__(self, checks: Sequence[Check]):
        names = [c.name for c in checks]
        if not checks:
            raise ValueError("ما فيه فحوصات")
        if len(set(names)) != len(names):
            raise ValueError("فحصين بنفس الاسم")
        self.checks = list(checks)

    @staticmethod
    def _preflight(base_url: str) -> None:
        """لو التطبيق ما يرد، كل الفحوصات بتفشل لسبب غلط. نوقف بدل كذا."""
        try:
            urllib.request.urlopen(base_url, timeout=10).close()  # noqa: S310 - عنوان التطبيق المحلي
        except urllib.error.HTTPError:
            pass  # السيرفر رد، وهذا كل اللي نحتاجه هنا
        except (urllib.error.URLError, OSError) as e:
            raise QaToolError(f"التطبيق اللي ينفحص ما يرد على {base_url}: {e}") from e

    def scan(self, base_url: str, project_dir: Path, retries: int = RETRIES, *,
             selectors: Mapping[str, str] | None = None, only: Collection[str] | None = None) -> QaScan:
        """selectors: محدِّد قديم -> جديد، لتجربة إصلاح اختبار بدون تعديل ملف. only: أسماء الفحوصات اللي تنشغّل."""
        checks = [c for c in self.checks if only is None or c.name in only]
        if not checks:
            raise ValueError("ما فيه فحوصات بهذي الأسماء")
        self._preflight(base_url)
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as e:
            raise QaToolError("Playwright غير مثبّت (pip install playwright ثم playwright install chromium)") from e
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch()
                try:
                    from importlib.metadata import version

                    versions = {"playwright": version("playwright"), "chromium": browser.version}

                    def new_page():
                        return _Page(browser, selectors)

                    results = [run_check(c, new_page, base_url, Path(project_dir), retries) for c in checks]
                finally:
                    browser.close()
        except QaToolError:
            raise
        except Exception as e:  # noqa: BLE001 - المتصفح نفسه ما اشتغل: خطأ تشغيل، مو نتيجة فحص
            raise QaToolError(f"Playwright ما قدر يشتغل: {type(e).__name__}") from e
        return QaScan(
            findings=to_findings(results, Path(project_dir)),
            flaky=sorted(r.check.name for r in results if r.flaky),
            versions=versions,
            checked=sorted(r.check.name for r in results),
        )


class _Page(AbstractContextManager):
    """سياق متصفح جديد وصفحة جديدة، ويتسكّرون بعدها."""

    def __init__(self, browser, selectors: Mapping[str, str] | None = None):
        self._context = browser.new_context()
        self._selectors = dict(selectors or {})

    def __enter__(self):
        self._context.set_default_timeout(10_000)
        page = self._context.new_page()
        return Healed(page, self._selectors) if self._selectors else page

    def __exit__(self, *exc):
        self._context.close()
        return False


class Healed:
    """الصفحة نفسها، بس page.locator يبدّل المحدِّد القديم بالجديد. كل شي ثاني يمر للصفحة كما هو."""

    def __init__(self, page, selectors: Mapping[str, str]):
        self._page, self._selectors = page, dict(selectors)

    def locator(self, selector, *args, **kwargs):
        return self._page.locator(self._selectors.get(selector, selector), *args, **kwargs)

    def __getattr__(self, name):
        return getattr(self._page, name)
