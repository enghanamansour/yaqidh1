# مدخل Vercel: عرض عام ببيانات وهمية. ما يقرأ .env ولا أي مفتاح.
import os
from pathlib import Path

os.environ["YAQIDH_DEMO_MODE"] = "1"

from backend import public_demo
from backend.app import create_app
from backend.shared.settings import Settings

ROOT = Path(__file__).resolve().parents[1]
# Vercel ما يسمح بالكتابة إلا في /tmp.
app = create_app(Settings(data_dir="/tmp/yaqidh", policy_path=str(ROOT / "config" / "policy.yaml")))
public_demo.install(app)
