#!/usr/bin/env bash
# ينزّل قواعد Semgrep الرسمية (نفس النسخة اللي جرّبنا عليها) إلى config/semgrep-rules.
# القواعد ما تنرفع للمستودع (ترخيصها يمنع إعادة توزيعها)، فكل واحد ينزّلها بنفسه من Semgrep.
# التشغيل مرة وحدة من مجلد المشروع:  bash scripts/get-semgrep-rules.sh
set -euo pipefail

COMMIT=16b9e6d45f10649f6a531ec4838ed9924372c3bc
DEST="$(cd "$(dirname "$0")/.." && pwd)/config/semgrep-rules"

if [ -d "$DEST/python" ]; then
  echo "القواعد موجودة في $DEST"
  exit 0
fi

git clone --quiet https://github.com/semgrep/semgrep-rules "$DEST"
git -C "$DEST" checkout --quiet "$COMMIT"
echo "$COMMIT" > "$DEST/VERSION"
echo "تم تنزيل القواعد في $DEST"
echo "انتبه: ترخيصها (Semgrep Rules License v1.0) للاستخدام الداخلي فقط، ولا تنرفع للمستودع."
