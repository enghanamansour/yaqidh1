# أدوات مساعدة للاختبارات: تبني ثغرة بسرعة.
from backend.shared.models import Finding


def finding(fp="F-1", severity="high", original="high", tool="semgrep", **kw):
    base = dict(tool=tool, name="rule", file="app.py", line=3, severity=severity,
                original_severity=original, fingerprint=fp)
    base.update(kw)
    return Finding(**base)
