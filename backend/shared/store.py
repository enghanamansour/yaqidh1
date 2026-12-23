# حفظ حالة مرحلة: ملف JSON لكل إصدار (PR). كتابة آمنة (ملف مؤقت ثم استبدال) وقفل بين الخيوط.
from __future__ import annotations

import os
import re
import tempfile
import threading
from pathlib import Path
from typing import Generic, TypeVar

from pydantic import BaseModel

_RELEASE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
T = TypeVar("T", bound=BaseModel)


class RecordStore(Generic[T]):
    def __init__(self, directory: Path, model: type[T]):
        self.directory, self.model = Path(directory), model
        self.directory.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def _path(self, release_id: str) -> Path:
        if not _RELEASE.match(release_id):
            raise ValueError("رقم الإصدار غير صالح")
        return self.directory / f"{release_id}.json"

    def exists(self, release_id: str) -> bool:
        return self._path(release_id).exists()

    def get(self, release_id: str) -> T:
        path = self._path(release_id)
        if not path.exists():
            return self.model(release_id=release_id)
        return self.model.model_validate_json(path.read_text(encoding="utf-8"))

    def all(self) -> list[T]:
        """كل السجلات المحفوظة (الأحدث أول)."""
        files = sorted(self.directory.glob("*.json"), key=lambda f: f.stat().st_mtime, reverse=True)
        return [self.model.model_validate_json(f.read_text(encoding="utf-8")) for f in files]

    def save(self, record: T) -> None:
        path = self._path(record.release_id)
        with self._lock:
            fd, tmp = tempfile.mkstemp(dir=self.directory, suffix=".tmp")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    f.write(record.model_dump_json(indent=2))
                os.replace(tmp, path)
            finally:
                if os.path.exists(tmp):
                    os.unlink(tmp)
