# القوالب: شكل الثغرة أو المشكلة (Finding) وشكل اقتراح الإصلاح.
# معلومات المشروع والمكتبات اللي يحتاجها.
from backend.shared.models.finding import Finding, Severity, clean_raw_report, clean_tool_output
from backend.shared.models.fix import Attempt, FixProposal
from backend.shared.models.status import QAStatus

__all__ = ["Attempt", "Finding", "FixProposal", "QAStatus", "Severity", "clean_raw_report", "clean_tool_output"]
