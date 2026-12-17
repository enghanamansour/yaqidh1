# اختبارات شكل الثغرة أو المشكلة (Finding).
import pytest
from pydantic import ValidationError

from backend.shared.models import Finding

FOURTEEN = {
    "tool", "name", "file", "line", "severity", "original_severity", "description",
    "package", "installed_version", "fixed_version", "fingerprint", "cwe", "link", "tool_confidence",
}


def make(**changes):
    base = dict(tool="trivy", name="CVE-2018-1000656", file="requirements.txt",
                severity="high", fingerprint="F-abc123")
    base.update(changes)
    return Finding(**base)


def test_has_the_fourteen_fields_plus_the_raw_report():
    assert set(Finding.model_fields) == FOURTEEN | {"raw_report"}


def test_minimal_finding_is_valid_and_line_may_be_empty():
    f = make()
    assert f.line is None and f.raw_report == {}


@pytest.mark.parametrize("bad", ["medium", "critical", "HIGH", ""])
def test_severity_is_only_high_or_low(bad):
    with pytest.raises(ValidationError):
        make(severity=bad)


def test_fingerprint_is_required():
    with pytest.raises(ValidationError):
        make(fingerprint="")


def test_unknown_field_is_refused():
    with pytest.raises(ValidationError):
        make(severity_level="high")


@pytest.mark.parametrize("bad", [0, -3])
def test_line_must_be_positive(bad):
    with pytest.raises(ValidationError):
        make(line=bad)


def test_original_severity_is_lowercased():
    assert make(original_severity=" CRITICAL ").original_severity == "critical"


def test_finding_cannot_be_changed_after_creation():
    with pytest.raises(ValidationError):
        make().severity = "low"


def test_trivy_vulnerability_report_is_kept_as_is():
    raw = {"VulnerabilityID": "CVE-2018-1000656", "PkgName": "flask", "FixedVersion": "0.12.3"}
    assert make(raw_report=raw).raw_report == raw


def test_trivy_secret_value_is_removed_but_the_rest_stays():
    raw = {"RuleID": "aws-access-key-id", "Severity": "CRITICAL", "StartLine": 4,
           "Match": "KEY=AKIAIOSFODNN7EXAMPLE", "Code": {"Lines": [{"Content": "KEY=AKIAIOSFODNN7EXAMPLE"}]}}
    kept = make(raw_report=raw).raw_report
    assert "Match" not in kept and "Code" not in kept
    assert kept["RuleID"] == "aws-access-key-id" and kept["StartLine"] == 4
    assert "AKIAIOSFODNN7EXAMPLE" not in str(kept)


def test_semgrep_code_lines_and_matched_values_are_removed_but_the_message_stays():
    raw = {"check_id": "x.hardcoded-secret", "extra": {
        "severity": "ERROR", "message": "Secret in code", "lines": "PASSWORD = 'hunter2'",
        "metavars": {"$X": {"abstract_content": "hunter2"}}}}
    kept = make(tool="semgrep", raw_report=raw).raw_report
    assert "lines" not in kept["extra"] and "metavars" not in kept["extra"]
    assert kept["extra"]["message"] == "Secret in code"
    assert "hunter2" not in str(kept)


def test_the_original_report_dict_is_not_changed():
    raw = {"RuleID": "r", "Match": "secret-value"}
    make(raw_report=raw)
    assert raw["Match"] == "secret-value"


def test_whole_tool_report_is_cleaned_before_saving():
    import json
    from backend.shared.models import clean_tool_output
    trivy = json.dumps({"Results": [{"Target": "c.py", "Secrets": [{"RuleID": "r", "Match": "ghp_SECRET", "Code": {"Lines": ["ghp_SECRET"]}}]}]})
    semgrep = json.dumps({"results": [{"check_id": "x", "extra": {"lines": "pw = 'hunter2'", "metavars": {"$A": "hunter2"}, "message": "m"}}]})
    out_t, out_s = clean_tool_output("trivy", trivy), clean_tool_output("semgrep", semgrep)
    assert "ghp_SECRET" not in out_t and "RuleID" in out_t
    assert "hunter2" not in out_s and "message" in out_s
    assert clean_tool_output("trivy", "not json") == ""
