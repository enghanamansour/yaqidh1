# الإثبات: نجرّب الإصلاح داخل Docker، نعيد فحص Trivy وSemgrep، وناخذ حكم المحقّق، ونشغّل اختبارات المشروع.
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

from backend.security.scanners import ToolError
from backend.security.scanners.semgrep import parse_output as parse_semgrep
from backend.security.scanners.trivy import parse_components, parse_output as parse_trivy
from backend.security.verifier import verify
from backend.shared.fix import Sandbox, SandboxError, SandboxUnavailable
from backend.shared.models import Finding

TRIVY_CMD = ["trivy", "fs", "--scanners", "vuln,secret", "--list-all-pkgs", "--format", "json", "--quiet",
             "--skip-db-update", "/work"]
SEMGREP_CMD = ["semgrep", "--json", "--quiet", "--metrics=off", "--disable-version-check", "--config", "/rules/python", "/work"]
VERSION_CMD = ["trivy", "version", "--format", "json"]


@dataclass(frozen=True)
class Before:
    """الفحص قبل الإصلاح، نقارن فيه."""

    findings: list[Finding]
    versions: dict[str, str] = field(default_factory=dict)
    components: set[str] | None = None


def _json(tool: str, result) -> dict:
    try:
        return json.loads(result.stdout)
    except json.JSONDecodeError as e:
        raise ToolError(tool, f"ما رجّع JSON (exit {result.returncode}): {result.stderr[-200:]}") from e


def _remap(data: dict, workdir: Path) -> dict:
    """داخل الحاوية المشروع في /work. نرجّع المسارات لمكانها الحقيقي عشان تنقرأ الأسطر وتطلع نفس البصمة."""
    for r in data.get("results", []):
        r["path"] = str(workdir / Path(r["path"]).relative_to("/work"))
    return data


def tested_apps(work: Path) -> list[Path]:
    """المجلدات اللي فيها اختبارات: المشروع نفسه، أو تطبيق في مجلد تحته مثل demo_app."""
    def tested(path: Path) -> bool:
        return (path / "tests").exists() or (path / "pytest.ini").exists()

    return [work] if tested(work) else sorted(p for p in work.iterdir() if p.is_dir() and p.name != ".deps" and tested(p))


def make_prove(sandbox: Sandbox, before: Before, targets: set[str], commit: str, rules_dir: Path):
    """يرجّع دالة prove(project_dir, diff) -> أسباب الفشل (فاضية = ثبت الإصلاح)."""

    def prove(project_dir: Path, diff: str) -> list[str]:
        try:
            sandbox.check_available()
            with sandbox.workspace(project_dir, diff) as work:
                # الفحص أول، قبل ما نثبّت مكتبات المشروع (عشان ما ينفحص كود المكتبات).
                version = sandbox.run(work, VERSION_CMD)
                trivy_res = sandbox.run(work, TRIVY_CMD)
                semgrep_res = sandbox.run(work, SEMGREP_CMD, mounts={Path(rules_dir) / "python": "/rules/python"})
                tools_run: set[str] = set()
                current: list[Finding] = []
                failures: list[str] = []
                current_versions: dict[str, str] = {}
                components = None
                try:
                    tdata = _json("trivy", trivy_res)
                    current += parse_trivy(tdata)
                    components = parse_components(tdata)
                    info = _json("trivy", version)
                    current_versions.update({"trivy": info["Version"], "trivy-db": info["VulnerabilityDB"]["UpdatedAt"]})
                    tools_run.add("trivy")
                except (ToolError, KeyError, TypeError) as e:
                    failures.append(str(e) if isinstance(e, ToolError) else "trivy ما اشتغل: نتيجة غير مفهومة")
                try:
                    current += parse_semgrep(_remap(_json("semgrep", semgrep_res), work), work)
                    tools_run.add("semgrep")
                except ToolError as e:
                    failures.append(str(e))
                if failures:
                    return failures

                v = verify(before.findings, current, commit=commit, tools_run=tools_run,
                           previous_versions=before.versions, current_versions=current_versions,
                           components_before=before.components, targets=targets)
                failures += [f.detail for f in v.failures]

                # اختبارات المشروع: نثبّت المكتبات (بإنترنت)، ونشغّل الاختبارات (بدون إنترنت).
                for app in tested_apps(work):
                    reqs = app / "requirements.txt"
                    if reqs.exists():
                        inst = sandbox.run(work, ["pip", "install", "-q", "--target", "/work/.deps", "-r",
                                                  reqs.relative_to(work).as_posix()],
                                           network=True)
                        if inst.returncode != 0:
                            failures.append(f"تثبيت المكتبات فشل: {inst.stderr[-200:]}")
                            return failures
                    tests = sandbox.run(work, ["python", "-m", "pytest", "-q", "-x", app.relative_to(work).as_posix()], env={"PYTHONPATH": "/work/.deps:/work"})
                    if tests.returncode != 0:
                        failures.append(f"اختبارات المشروع فشلت بعد الإصلاح: {tests.stdout[-300:]}")
                return failures
        except SandboxUnavailable:
            raise  # Docker غير متوفر: نوقف كل شي ونقول ذلك، ما هو فشل إصلاح
        except SandboxError as e:
            return [str(e)]

    return prove
