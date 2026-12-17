# البصمة: انتقلت إلى backend/shared/models/fingerprint.py لأن المراحل الثلاث تستخدمها. نبقي الاستيراد القديم يشتغل.
from backend.shared.models.fingerprint import fingerprint, normalize_snippet

__all__ = ["fingerprint", "normalize_snippet"]
