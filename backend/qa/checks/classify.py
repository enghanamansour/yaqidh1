# تصنيف الفشل: هل الخطأ في التطبيق، أو الاختبار نفسه انكسر (العنصر تغيّر اسمه أو مكانه)، أو غير واضح.
# القاعدة بالكود وثابتة، ما فيها تخمين ولا LLM:
#   العنصر اللي يحتاجه الفحص اختفى، والمحتوى اللي المفروض يكون فيه ظاهر في الصفحة = اختبار مكسور (التطبيق شغال والمحدِّد قديم).
#   العنصر اختفى والمحتوى اختفى معه = خطأ في التطبيق.
#   شرط الفحص (assert) فشل = خطأ في التطبيق.
#   غير كذا (انهيار الفحص، مهلة تحميل، خطأ متصفح) = غير واضح، يروح لمراجعة يدوية.
from __future__ import annotations

from urllib.parse import urlsplit

from backend.qa.fix.heal import candidates

APP, TEST, UNCLEAR = "app", "test", "unclear"
LABELS = {
    APP: "خطأ في التطبيق",
    TEST: "اختبار مكسور: العنصر تغيّر والمحتوى موجود",
    UNCLEAR: "غير واضح، يحتاج مراجعة يدوية",
}
NEED_TIMEOUT_MS = 5000


class MissingElement(Exception):
    """العنصر اللي يعتمد عليه الفحص ما انلقى. content_seen: هل المحتوى المتوقع ظاهر في الصفحة (None = ما نعرف)."""

    def __init__(self, selector: str, content: str, content_seen: bool | None, path: str,
                 candidates: list[str] | None = None):
        self.selector, self.content, self.content_seen, self.path = selector, content, content_seen, path
        self.candidates = list(candidates or [])  # أسماء بديلة للعنصر لقيناها في الصفحة (لإصلاح الاختبار)
        super().__init__(f"العنصر {selector} ما انلقى في {path}")


def _path(url: str) -> str:
    """المسار بدون عنوان السيرفر (المنفذ يتغيّر كل مرة)."""
    parts = urlsplit(url or "")
    return parts.path + (f"?{parts.query}" if parts.query else "") or "/"


def _seen(page, content: str) -> bool | None:
    if not content:
        return None
    try:
        return content in page.locator("body").inner_text(timeout=2000)
    except Exception:  # noqa: BLE001 - ما قدرنا نقرأ الصفحة: ما نعرف، وما نخمّن
        return None


def need(page, selector: str, content: str = "", timeout: int = NEED_TIMEOUT_MS):
    """يرجّع أول عنصر يطابق المحدِّد. لو ما انلقى يرمي MissingElement مع دليل التصنيف.

    content: نص يظهر في الصفحة لو التطبيق شغال صح، ولا يظهر لو التطبيق فيه الخلل. مثل اسم مؤلف في نتيجة بحث.
    لا تختارين نص يكتبه الفحص نفسه (مثل كلمة البحث)، لأنه يظهر حتى لو التطبيق خربان.
    """
    locator = page.locator(selector).first
    try:
        locator.wait_for(state="attached", timeout=timeout)
    except Exception as e:
        # Playwright raises its own TimeoutError when the element never appears; anything else is not ours to judge.
        # Playwright يرمي TimeoutError حقه لو العنصر ما ظهر. أي خطأ ثاني نخليه يطلع مثل ما هو.
        if type(e).__name__ != "TimeoutError" or not type(e).__module__.startswith("playwright"):
            raise
        seen = _seen(page, content)
        # Look for the renamed element now, while the page is still open. Only when the content is there.
        # ندور على العنصر باسمه الجديد الحين والصفحة مفتوحة، وبس لو المحتوى ظاهر.
        found = candidates(page, selector, content) if seen else []
        raise MissingElement(selector, content, seen, _path(page.url), found) from None
    return locator


def classify(error: BaseException | None) -> tuple[str, dict]:
    """(التصنيف، الدليل). الدليل ينحفظ في raw_report عشان المراجع يشوف ليش، وعشان إصلاح الاختبار يعرف المحدِّد."""
    if isinstance(error, MissingElement):
        evidence = {"selector": error.selector, "page": error.path}
        if error.content:
            evidence["content"] = error.content
        if error.candidates:
            evidence["candidates"] = error.candidates
        if error.content_seen is True:
            return TEST, evidence
        if error.content_seen is False:
            return APP, evidence
        return UNCLEAR, evidence
    if isinstance(error, AssertionError):
        return APP, {}
    return UNCLEAR, {}
