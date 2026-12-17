# اختبارات محرك السياسة.
from pathlib import Path

import pytest

from backend.security.policy import ExceptionRecord, Policy, PolicyError, evaluate, load_policy
from tests.security.helpers import finding

POLICY = Policy(block_on=["high"])


def test_the_real_policy_file_loads():
    p = load_policy(Path(__file__).parents[2] / "config" / "policy.yaml")
    assert p.block_on == ["high"] and p.exceptions.allowed_for == ["medium"]


def test_broken_policy_files_fail_loudly(tmp_path):
    for text in ["", "block_on: [critical]", "block_on: [high]\nunknown: 1", "{{{"]:
        f = tmp_path / "p.yaml"
        f.write_text(text, encoding="utf-8")
        with pytest.raises(PolicyError):
            load_policy(f)
    with pytest.raises(PolicyError):
        load_policy(tmp_path / "missing.yaml")


def test_no_findings_passes():
    assert evaluate([], POLICY).result == "pass"


def test_low_passes_and_high_blocks():
    assert evaluate([finding("F-1", "low", "low")], POLICY).result == "pass"
    d = evaluate([finding("F-1"), finding("F-2", "low", "low")], POLICY)
    assert d.result == "fail" and d.blocking == ["F-1"]


def test_medium_exception_needs_justification_and_approval():
    f = finding("F-1", "high", "medium")
    ok = ExceptionRecord(fingerprint="F-1", justification="لا يصل له مستخدم", approved_by="سارة")
    assert evaluate([f], POLICY, {"F-1": ok}).result == "pass"
    no_just = ExceptionRecord(fingerprint="F-1", justification=" ", approved_by="سارة")
    no_appr = ExceptionRecord(fingerprint="F-1", justification="مبرر", approved_by="")
    assert evaluate([f], POLICY, {"F-1": no_just}).result == "fail"
    d = evaluate([f], POLICY, {"F-1": no_appr})
    assert d.result == "fail" and any("موافقة" in r for r in d.reasons)


@pytest.mark.parametrize("level", ["critical", "high", "unknown"])
def test_only_medium_can_be_excepted(level):
    f = finding("F-1", "high", level)
    ok = ExceptionRecord(fingerprint="F-1", justification="مبرر", approved_by="سارة")
    assert evaluate([f], POLICY, {"F-1": ok}).result == "fail"


def test_same_input_same_decision():
    fs = [finding("F-2"), finding("F-1")]
    assert evaluate(fs, POLICY) == evaluate(list(reversed(fs)), POLICY)
