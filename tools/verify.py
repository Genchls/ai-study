#!/usr/bin/env python3
"""校验生成的词库产物是否可用。"""
from __future__ import annotations

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEX = os.path.join(ROOT, "public", "lexicons")

EXPECTED = {
    "primary": (400, 600),
    "junior": (1500, 2600),
    "senior": (3000, 8000),
    "cet4": (3500, 5500),
    "cet6": (4500, 7000),
    "kaoyan": (4000, 7000),
    "toefl": (5000, 8000),
    "ielts": (3500, 6000),
    "gre": (4000, 9000),
    "common": (9000, 13000),
}


def main() -> int:
    manifest_path = os.path.join(LEX, "manifest.json")
    if not os.path.exists(manifest_path):
        print("找不到 manifest.json，先运行 python3 tools/build_lexicons.py")
        return 1

    manifest = json.load(open(manifest_path, encoding="utf-8"))
    entries = manifest["lexicons"]
    print(f"manifest 列出 {len(entries)} 套词库\n")

    problems: list[str] = []

    for entry in entries:
        path = os.path.join(LEX, f"{entry['id']}.json")
        if not os.path.exists(path):
            problems.append(f"{entry['id']}: 文件不存在")
            continue
        size = os.path.getsize(path)
        data = json.load(open(path, encoding="utf-8"))
        words = data["words"]

        with_zh = sum(1 for w in words if w.get("t"))
        with_phonetic = sum(1 for w in words if w.get("p"))

        expected = EXPECTED.get(entry["id"])
        flag = ""
        if expected:
            lo, hi = expected
            if not (lo <= len(words) <= hi):
                flag = f"  ⚠️ 词数不在预期 {lo}~{hi}"
                problems.append(f"{entry['id']}: 词数 {len(words)} 不在预期 {lo}~{hi}")

        print(
            f"  {entry['id']:8} {len(words):6} 词  "
            f"释义 {with_zh / len(words) * 100:5.1f}%  "
            f"音标 {with_phonetic / len(words) * 100:5.1f}%  "
            f"{size / 1024:7.1f} KB{flag}"
        )

    # 抽样检查内容质量
    print("\n抽样：")
    for entry in entries[:3]:
        data = json.load(open(os.path.join(LEX, f"{entry['id']}.json"), encoding="utf-8"))
        for w in data["words"][:3]:
            print(f"  {entry['id']:8} {w['w']:16} {w.get('p', ''):18} {w.get('t', '')}")

    total = sum(os.path.getsize(os.path.join(LEX, f)) for f in os.listdir(LEX))
    print(f"\n词库总体积 {total / 1024 / 1024:.2f} MB")

    if problems:
        print("\n发现问题：")
        for p in problems:
            print(f"  - {p}")
        return 1
    print("\n全部检查通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
