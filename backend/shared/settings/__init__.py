# الإعدادات: تقرأ المفاتيح والخيارات من ملف .env.
from backend.shared.settings.settings import Settings, load_settings, read_env_file

__all__ = ["Settings", "load_settings", "read_env_file"]
