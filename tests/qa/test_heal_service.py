# اختبارات إصلاح الاختبار داخل خدمة الجودة: الإثبات المزدوج، ومتى نرفض الاقتراح، وإنه ما يغيّر نتيجة الفحص.
from pathlib import Path

import pytest

from backend.developer import CheckStatus, Submission
from backend.qa import QaService
from backend.qa.checks import APP, TEST, Check, CheckResult, QaScan, QaToolError, need, to_findings
from backend.qa.store import HealOverride, HealRegistry
from tests.qa.test_service import FakeServer, fetcher

SUB = Submission("demo/maktabati", "b7d21f0", 9)
CARD, NEW = "[data-testid=book-card]", "[data-testid=book-item]"
APP_FILES = {"app/card.html": '<article data-testid="book-item">Paulo Coelho</article>\n'}


def search_check(page, base_url, project_dir):
    need(page, "[data-testid=book-card]", "Paulo Coelho")


def home_check(page, base_url, project_dir):
    pass


SEARCH = Check("search_finds", search_check, "البحث يلقى الكتب", "R-13", "app/card.html")
HOME = Check("home", home_check, "الرئيسية تفتح", "R-14")
SQLI = Check("sqli", search_check, "البحث ما ينحقن", "R-03", "app/card.html")


def runner(candidates=("book-item",), breaks_other=False, kind=TEST):
    """بدل المتصفح: البطاقة اسمها book-item في التطبيق. فحص البحث ينجح لو محدِّده يطابق اسمها في ملفات النسخة."""

    class HealRunner:
        calls: list = []

        def __init__(self, checks):
            self.checks = list(checks)
            HealRunner.calls = []

        def scan(self, url, project_dir, retries, selectors=None, only=None):
            HealRunner.calls.append({"selectors": selectors, "only": only, "dir": Path(project_dir), "retries": retries})
            html = (Path(project_dir) / "app/card.html").read_text(encoding="utf-8")
            value = (selectors or {}).get(CARD, CARD).split("=", 1)[1].rstrip("]")
            results = []
            for c in self.checks:
                if only is not None and c.name not in only:
                    continue
                evidence = {"selector": CARD, "content": "Paulo Coelho", "candidates": list(candidates)}
                found = f'data-testid="{value}"' in html
                if c.name == "search_finds":
                    ok = found
                    results.append(CheckResult(c, ok, 1, "" if ok else "العنصر ما انلقى", "" if ok else kind,
                                               {} if ok else evidence))
                elif c.name == "sqli":
                    # Once it finds its element again, it reveals the real defect the broken test was hiding.
                    # لما يرجع يلقى العنصر، يكشف الثغرة الحقيقية اللي كان الاختبار المكسور مخبّيها.
                    results.append(CheckResult(c, False, 1, "رجّع 12 كتاب", APP) if found
                                   else CheckResult(c, False, 1, "العنصر ما انلقى", TEST, evidence))
                else:
                    ok = not (selectors and breaks_other)
                    results.append(CheckResult(c, ok, 1, "" if ok else "انكسر", "" if ok else APP))
            return QaScan(to_findings(results, project_dir), [])

    return HealRunner


def qa(run_cls, server=FakeServer, checks=(SEARCH, HOME), heals=None):
    FakeServer.seen = []
    return QaService(fetcher(APP_FILES), app_module="app", checks=list(checks), server=server, runner=run_cls,
                     heals=heals)


def search_finding(run):
    return next(f for f in run.findings if f.name == "search_finds")


def test_a_renamed_element_gets_a_proven_heal_waiting_for_the_qa_reviewer():
    r = runner()
    run = qa(r).check_revision(SUB)
    # The revision still fails until a QA reviewer approves the heal.
    # النسخة تبقى فاشلة لين يوافق مراجع QA على الإصلاح.
    assert run.status is CheckStatus.FAILED
    heal = search_finding(run).raw_report["heal"]
    assert heal["proven"] and heal["selectors"] == {CARD: NEW} and heal["commit"] == "b7d21f0"
    assert "tests/qa/test_heal_service.py" in heal["diff"] and '+    need(page, "[data-testid=book-item]"' in heal["diff"]
    assert any("إصلاح اختبار مقترح لـ search_finds" in d and "ينتظر موافقة مراجع QA" in d for d in run.details)


def test_the_double_proof_runs_strictly_on_the_revision_and_on_a_copy_without_the_element():
    r = runner()
    qa(r).check_revision(SUB)
    first, now, broken = r.calls
    assert first["selectors"] is None and first["retries"] == 2
    assert now["selectors"] == {CARD: NEW} and now["only"] is None and now["retries"] == 0  # كل الفحوصات
    assert broken["only"] == ["search_finds"] and broken["retries"] == 0 and broken["dir"] != first["dir"]
    # A fresh app for each run: the scan, the heal trial, and the copy broken on purpose.
    # تطبيق جديد لكل تشغيل: الفحص، وتجربة الإصلاح، والنسخة المكسورة عمداً.
    servers = [d for _, d in FakeServer.seen]
    assert len(servers) == 3 and servers[0] == servers[1] == first["dir"] and servers[2] == broken["dir"]


def test_a_healed_check_may_reveal_the_app_defect_the_broken_test_was_hiding():
    run = qa(runner(), checks=(SEARCH, SQLI, HOME)).check_revision(SUB)
    after = {f.name: f.raw_report["heal"]["after"] for f in run.findings}
    assert after == {"search_finds": "ينجح", "sqli": "يكشف خطأ في التطبيق: رجّع 12 كتاب"}


def test_a_heal_where_no_healed_check_passes_is_refused():
    # Every healed check "finds an app defect": the new element may be the wrong one, so we do not accuse the app.
    # كل الفحوصات المصلّحة "تلقى خطأ في التطبيق": ممكن العنصر الجديد غلط، فما نتهم التطبيق.
    run = qa(runner(), checks=(SQLI, HOME)).check_revision(SUB)
    (f,) = run.findings
    assert "heal" not in f.raw_report and "ما نقدر نتأكد إنه العنصر الصح" in f.raw_report["heal_note"]


def test_two_possible_new_names_are_never_guessed():
    r = runner(candidates=("book-item", "book-tile"))
    run = qa(r).check_revision(SUB)
    assert "heal" not in search_finding(run).raw_report and len(r.calls) == 1
    assert any("أكثر من عنصر بديل" in d for d in run.details)


def test_a_heal_that_would_always_pass_is_refused():
    # With the new selector every check passes, even on the copy without the element.
    # بالمحدِّد الجديد كل الفحوصات تنجح، حتى على النسخة اللي انحذف منها العنصر.
    class AlwaysAfterHeal(runner()):
        def scan(self, url, project_dir, retries, selectors=None, only=None):
            scan = super().scan(url, project_dir, retries, selectors, only)
            return QaScan([], []) if selectors else scan

    run = qa(AlwaysAfterHeal).check_revision(SUB)
    f = search_finding(run)
    assert "heal" not in f.raw_report and "ينجح دايماً" in f.raw_report["heal_note"]


def test_a_heal_that_breaks_a_passing_check_is_refused():
    f = search_finding(qa(runner(breaks_other=True)).check_revision(SUB))
    assert "heal" not in f.raw_report and "كسر فحص كان ناجح" in f.raw_report["heal_note"]


def test_app_defects_are_never_healed():
    r = runner(kind=APP)
    run = qa(r).check_revision(SUB)
    assert "heal" not in search_finding(run).raw_report and len(r.calls) == 1


def test_a_heal_trial_that_cannot_run_leaves_the_revision_result_as_it_is():
    class SecondStartFails(FakeServer):
        def __enter__(self):
            if len(FakeServer.seen) > 1:
                raise QaToolError("التطبيق ما اشتغل")
            return super().__enter__()
    run = qa(runner(), server=SecondStartFails).check_revision(SUB)
    assert run.status is CheckStatus.FAILED  # مو ERROR
    assert search_finding(run).raw_report["heal_note"] == "تعذّر تشغيل تجربة إصلاح الاختبار"


def test_approved_heals_apply_to_every_scan(tmp_path):
    registry = HealRegistry(tmp_path / "heals.json")
    registry.add([HealOverride(old=CARD, new=NEW, by="sara", at="t", repository="r/x", pull_request=1, commit="c", diff="")])
    r = runner()
    service = qa(r, heals=registry)
    assert service.check_revision(SUB).status is CheckStatus.PASSED  # المحدِّد الجديد من أول فحص
    service.check_isolated_patch(SUB, "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n")
    assert all(c["selectors"] == {CARD: NEW} for c in r.calls)


def test_a_damaged_heals_file_does_not_stop_the_scan(tmp_path):
    (tmp_path / "heals.json").write_text("{not json", encoding="utf-8")
    r = runner()
    run = qa(r, heals=HealRegistry(tmp_path / "heals.json")).check_revision(SUB)
    assert run.status is CheckStatus.FAILED and r.calls[0]["selectors"] is None


def test_an_isolated_fix_trial_never_tries_to_heal_tests():
    r = runner()
    service = qa(r)
    service.check_isolated_patch(SUB, "--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n")
    assert all(c["selectors"] is None for c in r.calls)


def test_the_qa_recheck_confirms_approved_heals_without_proposing_new_ones():
    r = runner()
    run = qa(r).check_revision(SUB, heal=False)
    assert run.status is CheckStatus.FAILED and len(r.calls) == 1
    assert "heal" not in search_finding(run).raw_report


def test_with_the_model_on_two_candidates_get_a_proven_heal_marked_as_chosen_by_the_model():
    r = runner(candidates=("book-tile", "book-item"))
    asked = []
    service = qa(r)
    service.choose = lambda req, sel, content, found: asked.append(found) or "book-item"
    heal = search_finding(service.check_revision(SUB)).raw_report["heal"]
    assert asked == [["book-tile", "book-item"]]
    assert heal["proven"] and heal["selectors"] == {CARD: NEW} and heal["chosen_by"] == "llm"


def test_a_wrong_choice_by_the_model_fails_the_double_proof():
    r = runner(candidates=("book-tile", "book-item"))
    service = qa(r)
    service.choose = lambda *a: "book-tile"
    f = search_finding(service.check_revision(SUB))
    assert "heal" not in f.raw_report and f.raw_report["heal_note"]


@pytest.mark.parametrize("choose", [lambda *a: None, lambda *a: (_ for _ in ()).throw(TimeoutError())])
def test_no_answer_from_the_model_means_no_heal_and_the_scan_goes_on(choose):
    r = runner(candidates=("book-tile", "book-item"))
    service = qa(r)
    service.choose = choose
    run = service.check_revision(SUB)
    assert run.status is CheckStatus.FAILED and len(r.calls) == 1
    assert any("النموذج ما اختار بديل صالح" in d for d in run.details)


def test_a_single_candidate_never_asks_the_model():
    service = qa(runner())
    service.choose = lambda *a: pytest.fail("ما نسأل النموذج لما البديل واحد")
    assert search_finding(service.check_revision(SUB)).raw_report["heal"]["chosen_by"] == "rules"
