# Semgrep: يفحص الكود نفسه (SQL injection وغيره)، ونحوّل نتيجته إلى Finding.
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from dataclasses import dataclass, field
from pathlib import Path

from backend.security.scanners.base import ToolError
from backend.shared.models.fingerprint import fingerprint, normalize_snippet
from backend.shared.fix import Sandbox, SandboxError
from backend.shared.models import Finding

TOOL = "semgrep"
OPTIONS = ["--json", "--quiet", "--metrics=off", "--disable-version-check", "--config"]
SANDBOX_CMD = ["semgrep", *OPTIONS, "/rules/python", "/work"]
# تحويلنا الخاص: ERROR وWARNING = high، وINFO فقط low. أي مستوى غير معروف = high.
SEVERITY_MAP = {"ERROR": "high", "WARNING": "high", "INFO": "low"}
# مستوى Semgrep نفسه على المقياس العام (WARNING = medium، وهو الوحيد اللي يقبل استثناء).
ORIGINAL_MAP = {"ERROR": "high", "WARNING": "medium", "INFO": "low"}


def _read_snippet(file: Path, start: int, end: int) -> str:
    # Semgrep يكتب "requires login" في lines لو ما سجّلنا دخول، فنقرأ الكود بأنفسنا للبصمة فقط.
    try:
        lines = file.read_text(encoding="utf-8").splitlines()
    except OSError:
        return ""
    return normalize_snippet(" ".join(lines[start - 1 : end]))


def rule_id(check_id: str) -> str:
    """Semgrep يضيف قبل اسم القاعدة مسار المجلد (على جهازنا غير داخل Docker). نقص كل شي قبل آخر كلمة python،
    عشان نفس القاعدة تطلع بنفس الاسم والبصمة في المكانين."""
    parts = check_id.split(".")
    if "python" in parts:
        return ".".join(parts[len(parts) - 1 - parts[::-1].index("python"):])
    return parts[-1]


def _cwe_ids(metadata: dict) -> str:
    raw = metadata.get("cwe") or []
    items = [raw] if isinstance(raw, str) else raw
    return ", ".join(str(i).split(":")[0].strip() for i in items if i)


def _link(metadata: dict) -> str:
    refs = metadata.get("references") or []
    if isinstance(refs, list) and refs:
        return str(refs[0])
    return str(metadata.get("source") or "")


def parse_output(data: dict, target: Path) -> list[Finding]:
    """يحوّل JSON من Semgrep إلى Finding. دالة صافية، تنختبر بدون تشغيل Semgrep."""
    if data.get("errors"):
        err = data["errors"][0]
        raise ToolError(TOOL, f"رجّع أخطاء: {err.get('message', err)}")

    target = Path(target)
    findings: dict[str, Finding] = {}
    for result in data.get("results", []):
        rule = rule_id(result["check_id"])
        path = Path(result["path"])
        start, end = result["start"]["line"], result["end"]["line"]
        snippet = _read_snippet(path, start, end)
        try:
            rel = path.relative_to(target)
        except ValueError:
            rel = path
        rel = rel.as_posix()  # نفس البصمة على كل الأنظمة
        extra = result["extra"]
        meta = extra.get("metadata") or {}
        fp = fingerprint(TOOL, rule, rel, snippet)
        findings[fp] = Finding(
            tool=TOOL, name=rule, file=rel, line=start,
            severity=SEVERITY_MAP.get(extra["severity"], "high"),
            original_severity=ORIGINAL_MAP.get(extra["severity"], "unknown"),
            description=str(extra.get("message", ""))[:500],
            fingerprint=fp, cwe=_cwe_ids(meta), link=_link(meta),
            tool_confidence=str(meta.get("confidence", "")).lower(),
            raw_report=result,
        )
    return merge_same_line(sorted(findings.values(), key=lambda f: (f.file, f.line or 0, f.fingerprint)))


def remap(data: dict, project: Path) -> dict:
    """داخل الحاوية المشروع في /work. نرجّع المسارات لمكانها الحقيقي عشان تنقرأ الأسطر وتطلع نفس البصمة."""
    for r in data.get("results", []):
        r["path"] = str(project / Path(r["path"]).relative_to("/work"))
    return data


def load_output(proc, where: str = "") -> dict:
    """نقرأ JSON من Semgrep. أي خطأ أو خروج فاشل = ما اشتغل، ولا يتحول أبداً إلى "صفر ثغرات"."""
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError as e:
        raise ToolError(TOOL, f"ما رجّع JSON{where} (exit {proc.returncode}): {proc.stderr[-300:]}") from e
    if data.get("errors"):
        err = data["errors"][0]
        raise ToolError(TOOL, f"رجّع أخطاء{where}: {err.get('message', err)}")
    if proc.returncode != 0:
        raise ToolError(TOOL, f"فشل{where} (exit {proc.returncode}): {proc.stderr[-300:]}")
    return data


def merge_same_line(findings: list[Finding]) -> list[Finding]:
    """قواعد كثيرة تشير لنفس السطر ونفس المشكلة، فنعرضها ثغرة وحدة.

    نبقي الأشد خطورة (ثم الأول باسم القاعدة)، ونذكر باقي القواعد في الوصف عشان ما يختفي شي.
    الدمج ما يخفّض الخطورة أبداً.
    """
    groups: dict[tuple[str, int | None], list[Finding]] = {}
    for f in findings:
        groups.setdefault((f.file, f.line), []).append(f)
    merged = []
    for group in groups.values():
        group.sort(key=lambda f: (f.severity != "high", f.name))
        main, others = group[0], group[1:]
        if others:
            names = ", ".join(sorted({o.name for o in others if o.name != main.name}))
            cwes = sorted({c for f in group for c in f.cwe.split(", ") if c})
            main = main.model_copy(update={
                "description": (main.description + f" وفيه قواعد ثانية على نفس السطر: {names}.").strip()[:900] if names else main.description,
                "cwe": ", ".join(cwes),
            })
        merged.append(main)
    return sorted(merged, key=lambda f: (f.file, f.line or 0, f.fingerprint))


@dataclass(frozen=True)
class SemgrepScan:
    findings: list[Finding]
    versions: dict[str, str] = field(default_factory=dict)
    raw: str = ""  # تقرير Semgrep الكامل كما طلع


class SemgrepTool:
    name = TOOL

    def __init__(self, rules_dir: Path, timeout: int = 300, sandbox: Sandbox | None = None):
        """rules_dir: مجلد القواعد (فيه python/ وملف VERSION). sandbox: بديل لو Semgrep ما يشتغل على الجهاز نفسه."""
        self.sandbox = sandbox
        self.rules_dir = Path(rules_dir)
        self.rules_path = self.rules_dir / "python"
        self.timeout = timeout

    def rules_version(self) -> str:
        try:
            return (self.rules_dir / "VERSION").read_text(encoding="utf-8").strip()
        except OSError:
            return "unknown"

    def scan(self, target: Path) -> SemgrepScan:
        target = Path(target)
        if not target.exists():
            raise ToolError(TOOL, f"المسار غير موجود: {target}")
        if not self.rules_path.is_dir():
            raise ToolError(TOOL, "ملفات القواعد غير موجودة")
        try:
            data, raw = self._on_this_machine(target)
        except ToolError as local:
            if self.sandbox is None:
                raise
            data, raw = self._in_sandbox(target, local)
        return SemgrepScan(parse_output(data, target), {"semgrep-rules": self.rules_version()}, raw)

    def _in_sandbox(self, target: Path, local: ToolError) -> tuple[dict, str]:
        """نفحص نسخة من المشروع داخل الحاوية بدون إنترنت، فالمشروع الأصلي ما ينلمس."""
        try:
            self.sandbox.check_available()
            with self.sandbox.workspace(target) as work:
                result = self.sandbox.run(work, SANDBOX_CMD, timeout=self.timeout, mounts={self.rules_path.resolve(): "/rules/python"})
        except SandboxError as e:
            raise ToolError(TOOL, f"{local.reason}، وفي Docker: {e}") from e
        return remap(load_output(result, " من Docker"), target), result.stdout

    def _on_this_machine(self, target: Path) -> tuple[dict, str]:
        sibling = Path(sys.executable).parent / "semgrep"
        exe = str(sibling) if sibling.exists() else shutil.which("semgrep")
        if exe is None:
            raise ToolError(TOOL, "غير مثبّت")
        cmd = [exe, *OPTIONS, str(self.rules_path), str(target)]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                                  stdin=subprocess.DEVNULL, timeout=self.timeout)
        except subprocess.TimeoutExpired as e:
            raise ToolError(TOOL, f"تجاوز المهلة ({self.timeout} ثانية)") from e
        except OSError as e:  # مثل Smart App Control في ويندوز: النظام يمنع تشغيل البرنامج
            raise ToolError(TOOL, f"ما قدرنا نشغّله: {e}") from e
        return load_output(proc), proc.stdout
