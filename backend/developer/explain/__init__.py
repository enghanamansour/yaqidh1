# الشرح: يشرح الثغرة أو المشكلة بالعربي (Skills).

from .. import CheckRun, Finding


# Format the finding and show whichever source location the checker supplied.
# وصف الفاحص يظهر كما ورد، وإذا غاب الموقع يظهر للمطوّر أن الفاحص لم يحدده.
def explain_finding(finding: Finding) -> str:
    location = finding.file_path
    if finding.line_number is not None:
        line = f"السطر {finding.line_number}"
        location = f"{location}، {line}" if location else line

    parts = [
        f"المشكلة: {finding.description}",
        f"الموقع: {location or 'لم يحدده الفاحص'}",
    ]

    # Include observed behavior and expectations when the checker provides them.
    # بهذه التفاصيل يقدر المطوّر يفهم سبب فشل الاختبار من التقرير.
    if finding.expected:
        parts.append(f"السلوك المتوقع: {finding.expected}")
    if finding.actual:
        parts.append(f"السلوك اللي ظهر في الفحص: {finding.actual}")

    return "\n".join(parts)


# Prepare readable findings before any optional Skills integration.
# نقطة الربط: مرّر نتائج الفحص إلى مهارة الشرح المعتمدة عند تحديدها في الفريق.
def explain_check(check: CheckRun) -> tuple[str, ...]:
    findings = tuple(explain_finding(finding) for finding in check.findings)
    details = tuple(f"تفاصيل الفحص: {detail}" for detail in check.details)
    return findings + details
