# اختبارات تصنيف الفشل: خطأ في التطبيق، أو اختبار مكسور، أو غير واضح. بصفحة وهمية بدون متصفح.
from pathlib import Path

import pytest

from backend.developer import CheckRun, CheckStatus
from backend.qa import to_check_run
from backend.qa.checks import APP, TEST, UNCLEAR, Check, MissingElement, QaScan, classify, need, run_check, to_findings


class PwTimeout(Exception):
    """مثل TimeoutError حق Playwright: نفس الاسم ونفس الوحدة."""


PwTimeout.__name__ = "TimeoutError"
PwTimeout.__module__ = "playwright._impl._errors"


class Locator:
    def __init__(self, page, selector):
        self.page, self.selector = page, selector

    @property
    def first(self):
        return self

    def wait_for(self, state, timeout):
        if self.page.error:
            raise self.page.error
        if self.selector not in self.page.present:
            raise PwTimeout(f"waiting for {self.selector}")

    def inner_text(self, timeout=None):
        if self.page.body is None:
            raise PwTimeout("no body")
        return self.page.body


class Page:
    def __init__(self, present=(), body="", url="http://127.0.0.1:5123/search?q=x", error=None):
        self.present, self.body, self.url, self.error = set(present), body, url, error

    def locator(self, selector):
        return Locator(self, selector)


CARD = "[data-testid=book-card]"


def missing(page, content="Paulo Coelho"):
    with pytest.raises(MissingElement) as e:
        need(page, CARD, content)
    return classify(e.value)


def test_a_present_element_is_returned():
    assert need(Page(present=[CARD]), CARD, "x").selector == CARD


def test_element_gone_but_its_content_shown_is_a_broken_test():
    kind, evidence = missing(Page(body="The Alchemist\nPaulo Coelho"))
    assert kind == TEST
    assert evidence == {"selector": CARD, "page": "/search?q=x", "content": "Paulo Coelho"}  # بدون المنفذ


def test_element_and_content_both_gone_is_an_app_defect():
    assert missing(Page(body="No books matched your search."))[0] == APP


def test_without_a_content_hint_we_do_not_guess():
    assert missing(Page(body="anything"), content="")[0] == UNCLEAR


def test_an_unreadable_page_is_unclear_not_a_guess():
    assert missing(Page(body=None))[0] == UNCLEAR


def test_errors_other_than_the_playwright_timeout_are_not_swallowed():
    with pytest.raises(RuntimeError):
        need(Page(error=RuntimeError("browser crashed")), CARD, "x")
    with pytest.raises(TimeoutError):  # TimeoutError حق بايثون مو حق Playwright
        need(Page(error=TimeoutError("socket")), CARD, "x")


def test_a_failed_assertion_is_an_app_defect_and_anything_else_is_unclear():
    assert classify(AssertionError("قيمة غلط")) == (APP, {})
    assert classify(KeyError("bug in the check")) == (UNCLEAR, {})
    assert classify(None) == (UNCLEAR, {})


def _finding(fn, tmp_path):
    result = run_check(Check("search_finds", fn, "البحث يلقى الكتب"), lambda: _Ctx(), "http://x", tmp_path, 0)
    return to_findings([result], tmp_path)[0]


class _Ctx:
    def __enter__(self):
        return Page(body="Paulo Coelho")

    def __exit__(self, *exc):
        return False


def test_the_classification_and_selector_travel_in_raw_report(tmp_path):
    f = _finding(lambda page, url, d: need(page, CARD, "Paulo Coelho"), tmp_path)
    assert f.raw_report["kind"] == TEST and f.raw_report["selector"] == CARD
    assert f.raw_report["expected"] == "البحث يلقى الكتب" and "ما انلقى" in f.raw_report["actual"]


def test_the_classification_does_not_change_the_fingerprint(tmp_path):
    def broken_test(page, url, d):
        need(page, CARD, "Paulo Coelho")

    def broken_app(page, url, d):
        raise AssertionError("ما لقى شي")
    assert _finding(broken_test, tmp_path).fingerprint == _finding(broken_app, tmp_path).fingerprint


def test_the_developer_report_shows_the_classification(tmp_path):
    f = _finding(lambda page, url, d: need(page, CARD, "Paulo Coelho"), tmp_path)
    run = to_check_run(QaScan(findings=[f], flaky=[], versions={}))
    assert run.status is CheckStatus.FAILED
    assert run.details == ("تصنيف search_finds: اختبار مكسور: العنصر تغيّر والمحتوى موجود",)
