#!/usr/bin/env bash
# 生成指向线上地址的二维码，方便用 iPhone / iPad 相机扫码直接打开。
#
#   ./tools/gen_qrcode.sh [URL]
#
# 需要 npx（Node 已装即可）：npx --yes qrcode --output=public/qrcode.png --width=420 <URL>
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
URL="${1:-https://genchls.github.io/ai-study/}"
OUT="$ROOT/public/qrcode.png"

npx --yes qrcode --output="$OUT" --width=420 "$URL"
echo "已生成 $OUT -> $URL"
