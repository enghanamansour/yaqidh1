# اختبارات الإصلاح المجمّع: كل المشاكل في تعديل واحد ينطبق فعلاً، بنهايات أسطر المشروع نفسها.
from pathlib import Path

import pytest

from backend.developer import problem
from backend.developer.fix import DEFAULT_RULES, RuleBasedFixProposer
from backend.developer.fix.blocks import BlockFixProposer
from backend.qa.fix.maktabti import RULES
from backend.security.verifier import check_diff
from backend.shared.fix import CannotPropose, apply_diff

APP = "demo_app/app.py"
SOURCE = (Path(__file__).resolve().parents[2] / APP).read_text(encoding="utf-8")
CART = "DO UPDATE SET quantity = quantity + 1"


def project(root, newline="\n", cart="DO NOTHING"):
    (root / "demo_app").mkdir()
    (root / APP).write_bytes(SOURCE.replace(CART, cart).replace("\n", newline).encode())
    return root


def proposer():
    return BlockFixProposer(RULES, RuleBasedFixProposer(DEFAULT_RULES))


def found(*names):
    return [problem(n, file_path=APP, check_id=n) for n in names]


@pytest.mark.parametrize("newline", ["\n", "\r\n"])
def test_all_problems_are_fixed_by_one_patch_that_applies(tmp_path, newline):
    root, fixer = project(tmp_path, newline), proposer()
    original = (root / APP).read_bytes()
    diff = fixer.propose(found(*RULES), root, [])
    assert (root / APP).read_bytes() == original  # ملف المشروع ما ينلمس
    assert not check_diff(diff) and len(fixer.explain_fix(diff).splitlines()) == len(RULES)
    apply_diff(root, diff)
    fixed = (root / APP).read_bytes().decode()
    assert fixed.count("\n") == fixed.count(newline)
    assert "LIKE ?" in fixed and "debug=False)" in fixed and "session.permanent = True" in fixed and CART in fixed


def test_nothing_is_proposed_when_one_problem_has_no_known_fix(tmp_path):
    with pytest.raises(CannotPropose):
        proposer().propose(found("search_resists_sql_injection", "upload_accepts_images_only"), project(tmp_path), [])


def test_code_we_do_not_recognize_is_left_alone(tmp_path):
    with pytest.raises(CannotPropose):
        proposer().propose(found("cart_add_and_quantity_work"), project(tmp_path, cart="DO UPDATE SET quantity = 7"), [])


def test_the_known_fix_is_tried_once(tmp_path):
    with pytest.raises(CannotPropose):
        proposer().propose(found("search_resists_sql_injection"), project(tmp_path), ["فشل"])


def test_other_problems_still_use_the_line_rules(tmp_path):
    (tmp_path / "books.js").write_text("  if (!input.length) return false;\n")
    finding = problem("blank", file_path="books.js", line_number=1, check_id="blank-title-js")
    fixer = proposer()
    diff = fixer.propose([finding], tmp_path, [])
    assert "input.trim()" in diff and fixer.explain_fix(diff)
