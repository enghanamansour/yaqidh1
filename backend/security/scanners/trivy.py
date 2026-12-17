# Trivy: يفحص المكتبات (requirements) والأسرار المكتوبة في الكود، ونحوّل نتيجته إلى Finding.
from __future__ import annotations

import json
import shutil
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

from backend.security.scanners.base import ToolError
from backend.security.scanners.fingerprint import fingerprint
from backend.shared.models import Finding

TOOL = "trivy"
# تحويلنا الخاص (مو CVSS): LOW فقط يمرّ. CRITICAL وHIGH وMEDIUM وUNKNOWN وأي مستوى جديد = high.
KNOWN_LEVELS = {"CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN"}


def _severity(raw: str) -> str:
    return "low" if raw == "LOW" else "high"


def _original(raw: str) -> str:
    return raw.lower() if raw in KNOWN_LEVELS else "unknown"


def parse_output(data: dict) -> list[Finding]:
    """يحوّل JSON من Trivy إلى Finding. دالة صافية، تنختبر بدون تشغيل Trivy.

    المكتبات: الاسم هو رقم CVE، والبصمة من "المكتبة==النسخة".
    الأسرار: Trivy يموّه القيمة بنفسه، ونحن نحذف Match وCode من التقرير المحفوظ (انظر Finding).
    """
    findings: dict[str, Finding] = {}
    for result in data.get("Results") or []:
        target = result["Target"]
        for vuln in result.get("Vulnerabilities") or []:
            rule = vuln["VulnerabilityID"]
            snippet = f"{vuln['PkgName']}=={vuln['InstalledVersion']}"
            fp = fingerprint(TOOL, rule, target, snippet)
            raw = vuln.get("Severity", "")
            findings[fp] = Finding(
                tool=TOOL, name=rule, file=target, line=None,
                severity=_severity(raw), original_severity=_original(raw),
                description=str(vuln.get("Title", ""))[:500],
                package=vuln["PkgName"], installed_version=vuln["InstalledVersion"],
                fixed_version=str(vuln.get("FixedVersion", "")),
                fingerprint=fp, cwe=", ".join(vuln.get("CweIDs") or []),
                link=str(vuln.get("PrimaryURL", "")), raw_report=vuln,
            )
        for secret in result.get("Secrets") or []:
            rule = secret["RuleID"]
            fp = fingerprint(TOOL, rule, target, secret.get("Match", ""))
            raw = secret.get("Severity", "")
            findings[fp] = Finding(
                tool=TOOL, name=rule, file=target, line=secret.get("StartLine"),
                severity=_severity(raw), original_severity=_original(raw),
                description=str(secret.get("Title", ""))[:500],
                fingerprint=fp, raw_report=secret,
            )
    # ترتيب ثابت: نفس المدخلات تعطي نفس القائمة دائماً.
    return sorted(findings.values(), key=lambda f: (f.file, f.line or 0, f.fingerprint))


def parse_components(data: dict) -> set[str]:
    """كل مكتبة شافها Trivy (فيها ثغرة أو لا) بصيغة "الاسم==النسخة"."""
    return {
        f"{pkg['Name']}=={pkg['Version']}"
        for result in data.get("Results") or []
        for pkg in result.get("Packages") or []
    }


@dataclass(frozen=True)
class TrivyScan:
    findings: list[Finding]
    components: set[str]  # يساعد المحقّق يفرّق "المكتبة تغيّرت" من "القاعدة صارت أحدث"
    versions: dict[str, str] = field(default_factory=dict)
    raw: str = ""  # تقرير Trivy الكامل كما طلع


class TrivyTool:
    """يشغّل Trivy. الفحص ما يحدّث قاعدة الثغرات، فنفس الكود مع نفس القاعدة يعطي نفس النتيجة."""

    name = TOOL

    def __init__(self, timeout: int = 300):
        self.timeout = timeout

    def _run(self, args: list[str]) -> subprocess.CompletedProcess:
        exe = shutil.which("trivy")
        if exe is None:
            raise ToolError(TOOL, "غير مثبّت")
        try:
            return subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8",
                                  errors="replace", stdin=subprocess.DEVNULL, timeout=self.timeout)
        except subprocess.TimeoutExpired as e:
            raise ToolError(TOOL, f"تجاوز المهلة ({self.timeout} ثانية)") from e

    def update_db(self) -> None:
        proc = self._run(["fs", "--download-db-only", "--quiet"])
        if proc.returncode != 0:
            raise ToolError(TOOL, f"فشل تحديث قاعدة الثغرات: {proc.stderr[-300:]}")

    def versions(self) -> dict[str, str]:
        """نسخة Trivy وتاريخ قاعدته، عشان نعيد نفس الفحص لاحقاً."""
        proc = self._run(["version", "--format", "json"])
        try:
            info = json.loads(proc.stdout)
        except json.JSONDecodeError as e:
            raise ToolError(TOOL, f"ما قدرنا نقرأ النسخة: {proc.stderr[:300]}") from e
        db = info.get("VulnerabilityDB")
        if not db:
            raise ToolError(TOOL, "قاعدة الثغرات غير موجودة، شغّل update_db أول")
        return {"trivy": info["Version"], "trivy-db": db["UpdatedAt"]}

    def scan(self, target: Path) -> TrivyScan:
        target = Path(target)
        if not target.exists():
            raise ToolError(TOOL, f"المسار غير موجود: {target}")
        versions = self.versions()  # يفشل بوضوح لو القاعدة ناقصة
        proc = self._run(["fs", "--scanners", "vuln,secret", "--list-all-pkgs", "--format", "json",
                          "--quiet", "--skip-db-update", str(target)])
        try:
            data = json.loads(proc.stdout)
        except json.JSONDecodeError as e:
            raise ToolError(TOOL, f"ما رجّع JSON (exit {proc.returncode}): {proc.stderr[-300:]}") from e
        return TrivyScan(parse_output(data), parse_components(data), versions, proc.stdout)
