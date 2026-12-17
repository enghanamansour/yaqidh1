# اختبارات تحويل نتائج Trivy وSemgrep إلى Finding (بدون تشغيل الأدوات).
from pathlib import Path

import pytest

from backend.security.scanners import ToolError, fingerprint
from backend.security.scanners.semgrep import merge_same_line, parse_output as semgrep_parse, rule_id
from backend.security.scanners.trivy import parse_components, parse_output as trivy_parse
from tests.security.helpers import finding

TRIVY = {"Results": [{
    "Target": "requirements.txt",
    "Packages": [{"Name": "flask", "Version": "0.12.2"}, {"Name": "click", "Version": "8.0"}],
    "Vulnerabilities": [
        {"VulnerabilityID": "CVE-2018-1000656", "PkgName": "flask", "InstalledVersion": "0.12.2",
         "FixedVersion": "0.12.3", "Severity": "HIGH", "Title": "DoS", "CweIDs": ["CWE-20"],
         "PrimaryURL": "https://avd.aquasec.com/nvd/cve-2018-1000656"},
        {"VulnerabilityID": "CVE-2000-0001", "PkgName": "click", "InstalledVersion": "8.0",
         "Severity": "LOW", "Title": "minor"},
    ]}, {
    "Target": "config.py",
    "Secrets": [{"RuleID": "aws-access-key-id", "Severity": "CRITICAL", "Title": "AWS key",
                 "StartLine": 4, "Match": "KEY=AKIAIOSFODNN7EXAMPLE",
                 "Code": {"Lines": [{"Content": "KEY=AKIAIOSFODNN7EXAMPLE"}]}}]}]}


def test_fingerprint_ignores_whitespace_and_line_number_but_not_content():
    assert fingerprint("semgrep", "r", "a.py", "x  =  1") == fingerprint("semgrep", "r", "a.py", "x = 1")
    assert fingerprint("semgrep", "r", "a.py", "x = 1") != fingerprint("semgrep", "r", "a.py", "x = 2")


def test_trivy_library_finding_has_the_unified_fields():
    f = {x.name: x for x in trivy_parse(TRIVY)}["CVE-2018-1000656"]
    assert (f.tool, f.file, f.line, f.severity, f.original_severity) == ("trivy", "requirements.txt", None, "high", "high")
    assert (f.package, f.installed_version, f.fixed_version, f.cwe) == ("flask", "0.12.2", "0.12.3", "CWE-20")
    assert f.link.startswith("https://") and f.raw_report["VulnerabilityID"] == "CVE-2018-1000656"


def test_trivy_only_low_passes_and_unknown_levels_are_high():
    by = {x.name: x for x in trivy_parse(TRIVY)}
    assert by["CVE-2000-0001"].severity == "low"
    data = {"Results": [{"Target": "r.txt", "Vulnerabilities": [
        {"VulnerabilityID": "CVE-X", "PkgName": "p", "InstalledVersion": "1", "Severity": "SOMETHING_NEW"}]}]}
    f = trivy_parse(data)[0]
    assert f.severity == "high" and f.original_severity == "unknown"


def test_trivy_secret_is_a_finding_without_its_value():
    secret = next(x for x in trivy_parse(TRIVY) if x.name == "aws-access-key-id")
    assert secret.line == 4 and secret.severity == "high"
    assert "AKIAIOSFODNN7EXAMPLE" not in secret.model_dump_json()


def test_trivy_components_include_packages_without_vulnerabilities():
    assert parse_components(TRIVY) == {"flask==0.12.2", "click==8.0"}


def test_trivy_same_input_gives_same_order():
    assert [f.fingerprint for f in trivy_parse(TRIVY)] == [f.fingerprint for f in trivy_parse(TRIVY)]


def _semgrep(tmp_path, severity="ERROR", check="local.dir.python.flask.sqli"):
    src = tmp_path / "app.py"
    src.write_text("a = 1\nquery = 'SELECT ' + name\n", encoding="utf-8")
    return {"results": [{"check_id": check, "path": str(src), "start": {"line": 2}, "end": {"line": 2},
            "extra": {"severity": severity, "message": "SQL injection", "lines": "requires login",
                      "metadata": {"cwe": ["CWE-89: Improper Neutralization"], "confidence": "HIGH",
                                   "references": ["https://owasp.org/sqli"]}}}], "errors": []}


def test_semgrep_rule_id_drops_the_local_folder():
    assert rule_id("tmp.rules.python.flask.security.sqli") == "python.flask.security.sqli"


def test_semgrep_rule_id_is_the_same_on_the_host_and_inside_the_container():
    host = rule_id("Users.me.python.semgrep-rules.python.django.security.django-no-csrf-token")
    container = rule_id("rules.python.django.security.django-no-csrf-token")
    assert host == container == "python.django.security.django-no-csrf-token"


def test_semgrep_finding_has_relative_path_cwe_link_and_confidence(tmp_path):
    f = semgrep_parse(_semgrep(tmp_path), tmp_path)[0]
    assert (f.file, f.line, f.name) == ("app.py", 2, "python.flask.sqli")
    assert (f.cwe, f.tool_confidence, f.link) == ("CWE-89", "high", "https://owasp.org/sqli")
    assert f.severity == "high" and f.original_severity == "high"


def test_semgrep_warning_is_high_but_reported_as_medium(tmp_path):
    f = semgrep_parse(_semgrep(tmp_path, "WARNING"), tmp_path)[0]
    assert (f.severity, f.original_severity) == ("high", "medium")


def test_semgrep_info_is_low_and_unknown_is_high(tmp_path):
    assert semgrep_parse(_semgrep(tmp_path, "INFO"), tmp_path)[0].severity == "low"
    assert semgrep_parse(_semgrep(tmp_path, "WEIRD"), tmp_path)[0].severity == "high"


def test_semgrep_errors_stop_with_the_tool_name(tmp_path):
    with pytest.raises(ToolError) as e:
        semgrep_parse({"results": [], "errors": [{"message": "bad rule"}]}, tmp_path)
    assert e.value.tool == "semgrep" and "semgrep ما اشتغل" in str(e.value)


def test_semgrep_same_line_findings_merge_and_keep_the_most_severe():
    a = finding("F-a", "low", "low", name="rule-a", file="x.py", line=5)
    b = finding("F-b", "high", "high", name="rule-b", file="x.py", line=5)
    merged = merge_same_line([a, b])
    assert len(merged) == 1 and merged[0].name == "rule-b" and "rule-a" in merged[0].description
