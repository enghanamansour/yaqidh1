# إصلاح الكود (مثل SQL injection): النموذج يقترح استبدالات نصية، وكودنا يبني منها الـ diff ويتحقق منها.
# أسطر الكود تنرسل للنموذج، لكن الأسرار لا تنرسل أبداً: نخفي قيم المتغيرات الحساسة قبل الإرسال.
from __future__ import annotations

import difflib
import json
import re
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path

from backend.shared.fix import BadProposal, CannotPropose
from backend.shared.models import Finding

# complete(system, user) -> نص الرد. نفصله عشان نختبر بدون إنترنت، ونبدّل المزوّد (خارجي أو خاص بالشركة).
Complete = Callable[[str, str], str]

SYSTEM = """You fix security vulnerabilities in Python code.
Reply with ONLY a JSON object: {"edits": [{"old": "<exact text from the file>", "new": "<replacement>"}]}.
Rules:
- Each "old" must appear EXACTLY ONCE in the file and be copied exactly, including whitespace.
- Make the smallest change that removes the vulnerability and keeps the behaviour.
- Never edit tests, never add comments that disable scanners (nosemgrep, nosec, noqa).
- Never change anything that is not code of this project.
- Lines shown as ***REDACTED*** hide a secret: never touch them."""

_SECRET_LINE = re.compile(
    r"""(?ix)^(\s*[\w.\-]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|credential)[\w.\-]*\s*[:=]\s*).+$""")


# أنماط أسرار معروفة: نخفي السطر كله لو ظهر أي واحد منها، مهما كان اسم المتغير.
_SECRET_VALUE = re.compile(
    r"AKIA[0-9A-Z]{12,}|ASIA[0-9A-Z]{12,}|gh[pousr]_\w{20,}|github_pat_\w+|sk_(?:live|test)_\w+|xox[abprs]-[\w-]+|"
    r"AIza[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}")
_ACCESS_KEY = re.compile(r"(?i)^(\s*[\w.\-]*(?:access[_-]?key|auth|bearer|dsn)[\w.\-]*\s*[:=]\s*).+$")


def redact(text: str, secret_lines: set[int] | None = None) -> str:
    """نخفي أي سطر يبدو كسر، وأي سطر كشف فيه Trivy سر (secret_lines). نرسل بقية الكود فقط."""
    out, inside_key = [], False
    for number, line in enumerate(text.split("\n"), start=1):
        if "-----BEGIN" in line and "PRIVATE KEY" in line:
            inside_key = True
        if inside_key or number in (secret_lines or ()) or _SECRET_VALUE.search(line):
            out.append("***REDACTED***")
        else:
            out.append(_ACCESS_KEY.sub(r"\1***REDACTED***", _SECRET_LINE.sub(r"\1***REDACTED***", line)))
        if inside_key and "-----END" in line:
            inside_key = False
    return "\n".join(out)


def openai_compatible(base_url: str, api_key: str, model: str, timeout: int = 90) -> Complete:
    """مزوّد بصيغة OpenAI (Groq أو مزوّد خاص بالشركة). المفتاح ما ينطبع."""

    def complete(system: str, user: str) -> str:
        body = json.dumps({"model": model, "temperature": 0,
                           "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}).encode()
        req = urllib.request.Request(base_url.rstrip("/") + "/chat/completions", data=body, method="POST",
                                     headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}",
                                              "User-Agent": "yaqidh-fix-engine/0.1"})  # بدونه Groq يحجب الطلب (1010)
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - الرابط من الإعدادات
            return json.loads(resp.read())["choices"][0]["message"]["content"]

    return complete


def _parse_edits(reply: str) -> list[tuple[str, str]]:
    text = reply.strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    try:
        edits = json.loads(text)["edits"]
        return [(e["old"], e["new"]) for e in edits]
    except (ValueError, KeyError, TypeError) as e:
        raise ValueError("رد النموذج مو بالصيغة المطلوبة (JSON فيه edits)") from e


class CodeProposer:
    def __init__(self, complete: Complete):
        self.complete = complete
        self.secret_lines: dict[str, set[int]] = {}  # ملف -> أسطر كشف فيها Trivy سر (تعبّيها الخدمة قبل كل إصلاح)

    def propose(self, findings: list[Finding], project_dir: Path, previous_failures: list[str]) -> str:
        code = [f for f in findings if f.tool == "semgrep" and f.line]
        if not code:
            raise CannotPropose("هذي مو ثغرة كود نقدر نصلحها بالنموذج")
        diffs = []
        for file in sorted({f.file for f in code}):
            path = Path(project_dir) / file
            try:
                original = path.read_text(encoding="utf-8")
            except OSError as e:
                raise CannotPropose(f"ما قدرنا نقرأ {file}") from e
            mine = [f for f in code if f.file == file]
            listing = "\n".join(f"- line {f.line}: {f.name} ({f.cwe or 'no CWE'}): {f.description}" for f in mine)
            feedback = ("\nPrevious attempts failed because:\n" + "\n".join(f"- {x}" for x in previous_failures)
                        if previous_failures else "")
            user = f"File: {file}\nVulnerabilities:\n{listing}{feedback}\n\nFile content:\n{redact(original, self.secret_lines.get(file))}"
            try:
                reply = self.complete(SYSTEM, user)
            except urllib.error.HTTPError as e:
                raise CannotPropose(f"مزوّد الذكاء الاصطناعي رفض الطلب (HTTP {e.code})") from e
            except (OSError, KeyError, IndexError, TypeError, ValueError) as e:  # URLError وانتهاء المهلة ورد غير مفهوم
                raise CannotPropose("ما قدرنا نتصل بمزوّد الذكاء الاصطناعي أو رده غير مفهوم") from e
            try:
                edits = _parse_edits(reply)
            except ValueError as e:
                raise BadProposal(str(e)) from e
            updated = original
            for old, new in edits:
                if updated.count(old) != 1:
                    raise BadProposal(f"النص القديم لازم يظهر مرة وحدة في {file} (ظهر {updated.count(old)} مرات)")
                updated = updated.replace(old, new)
            if updated != original:
                diffs.append("".join(difflib.unified_diff(original.splitlines(keepends=True), updated.splitlines(keepends=True),
                                                          fromfile=f"a/{file}", tofile=f"b/{file}")))
        return "".join(diffs)
