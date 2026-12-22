# اختبارات أدوات إصلاح الاختبار: شكل المحدِّد، والبحث عن البديل، وكسر السلوك عمداً، والـ diff اللي يغيّر المحدِّد بس.
import importlib.util

import pytest

from backend.qa.fix import candidates, heal_diff, mutate, parse, replace_value

CARD = "[data-testid=book-card]"


@pytest.mark.parametrize("selector, parts", [
    (CARD, ("", "data-testid", "book-card")),
    ("input[name=email]", ("input", "name", "email")),
    ('[data-testid="book-card"]', ("", "data-testid", "book-card")),
    ("main form button[type=submit]", None),  # type ما يعرّف العنصر: ما نصلحه
    ("[data-testid=cart-table] tbody tr", None),
    ("[class=x]", None),
])
def test_only_named_element_selectors_are_healable(selector, parts):
    assert parse(selector) == parts


def test_replace_value_keeps_the_shape_and_refuses_bad_values():
    assert replace_value(CARD, "book-item") == "[data-testid=book-item]"
    assert replace_value("input[name=email]", "mail") == "input[name=mail]"
    for bad in ("book-card", "", "x] , script", "a b", "x" * 81):
        assert replace_value(CARD, bad) is None
    assert replace_value("main form button[type=submit]", "x") is None


class Page:
    def __init__(self, result):
        self.result, self.calls = result, []

    def evaluate(self, script, args):
        self.calls.append(args)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def test_candidates_come_from_elements_of_the_same_kind_with_the_content():
    page = Page(["book-item", "book-item", "book-card"])
    assert candidates(page, CARD, "Paulo Coelho") == ["book-item"]
    assert page.calls == [["", "data-testid", "Paulo Coelho"]]


def test_no_candidates_without_content_or_for_unhealable_selectors_or_unreadable_pages():
    assert candidates(Page(["x"]), CARD, "") == []
    assert candidates(Page(["x"]), "main form button[type=submit]", "Log in") == []
    assert candidates(Page(RuntimeError("closed")), CARD, "Paulo") == []
    assert candidates(Page("not a list"), CARD, "Paulo") == []
    assert candidates(Page(["ok", "<script>", 3]), CARD, "Paulo") == ["ok"]


def test_mutate_removes_the_element_from_the_app_copy_only_where_it_is_declared(tmp_path):
    (tmp_path / "t").mkdir()
    (tmp_path / "t" / "card.html").write_text('<article data-testid="book-item">\n<p data-testid=\'book-item\'>', encoding="utf-8")
    (tmp_path / "notes.md").write_text('data-testid="book-item"', encoding="utf-8")
    assert mutate(tmp_path, "[data-testid=book-item]") == 2
    assert "book-item" not in (tmp_path / "t" / "card.html").read_text(encoding="utf-8")
    assert "book-item" in (tmp_path / "notes.md").read_text(encoding="utf-8")  # مو ملف تطبيق
    assert mutate(tmp_path, "[data-testid=nothing-here]") == 0
    assert mutate(tmp_path, "main form button[type=submit]") == 0


def test_heal_diff_changes_only_the_selector_text(tmp_path):
    source = tmp_path / "checks_mod.py"
    source.write_text(
        'def check(page):\n'
        '    page.locator("[data-testid=book-card]")  # البطاقة\n'
        '    assert page.locator(\'[data-testid=book-card]\').count() == 0, "صفر"\n'
        '    other = "[data-testid=book-card-extra]"\n', encoding="utf-8")
    spec = importlib.util.spec_from_file_location("checks_mod", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    diff = heal_diff([module.check], {CARD: "[data-testid=book-item]"})
    removed = [line for line in diff.splitlines() if line.startswith("-") and not line.startswith("---")]
    added = [line for line in diff.splitlines() if line.startswith("+") and not line.startswith("+++")]
    assert len(removed) == len(added) == 2
    assert [a.replace("book-item", "book-card")[1:] for a in added] == [r[1:] for r in removed]
    assert "book-card-extra" not in "".join(added)  # نص يشبهه بس مو هو: ما ينلمس
    assert heal_diff([module.check], {"[data-testid=absent]": "[data-testid=x]"}) == ""
