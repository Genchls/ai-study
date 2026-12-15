#!/usr/bin/env python3
"""从教材 PDF 提取词汇表，生成 App 可导入的词库 JSON。

设计原则：
  - **通用**，不绑定任何一本教材的版式。用正则识别「序号 + 单词 + 词性 + 释义」
    这类常见词表行，靠参数微调。
  - **不含任何教材内容**，脚本本身可公开；生成的词库文件属于本地材料，
    应放在 data/local/（已 gitignore），不要提交到仓库。

用法：
  # 基本用法
  python3 tools/extract_wordlist.py textbook.pdf \\
      --name "Power Up Level 1" --out data/local/powerup-l1.json

  # 按 Unit 拆成多套
  python3 tools/extract_wordlist.py textbook.pdf \\
      --name "Power Up Level 1" --out-dir data/local/powerup-l1 \\
      --unit-pattern '^\\s*Unit\\s+(\\d+)\\s*$'

  # 纯英文教材没有中文释义时，用 ECDICT 词典自动补音标和中文
  python3 tools/extract_wordlist.py textbook.pdf \\
      --name "Power Up L1" --out data/local/powerup-l1.json \\
      --ecdict data/cache/ecdict.csv

依赖：pdftotext（poppler）。用 `brew install poppler` 安装。
"""
from __future__ import annotations

import argparse
import csv
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL_DIR = os.path.join(ROOT, "data", "local")

# 词表行：序号 + 单词 + 可选词性 + 释义
# 数字后的句点可有可无（"1 ace" 和 "1. ace" 两种排版都要支持）
RE_ENTRY = re.compile(
    r"^\s{0,8}(?P<num>\d{1,3})\s*[\.\)]?\s+"
    r"(?P<word>[A-Za-z][A-Za-z'’\-]{0,40})\s{1,}"
    r"(?P<rest>.*)$"
)
RE_ONLY_WORD = re.compile(
    r"^\s{0,8}(?P<num>\d{1,3})\s*[\.\)]?\s+(?P<word>[A-Za-z][A-Za-z'’\-]{1,40})\s*$"
)
RE_HAS_CJK = re.compile(r"[一-鿿]")
# 词性：n. v. adj. prep. ...（释义开头也可能带词性）
RE_POS = re.compile(r"^(?P<pos>[a-z]{1,5})\s*\.\s*(?P<rest>.+)$", re.S)


def extract_text(pdf: str, layout: bool = True) -> str:
    """用 pdftotext 提取文本。"""
    cmd = ["pdftotext"]
    if layout:
        cmd.append("-layout")
    cmd += [pdf, "-"]
    try:
        out = subprocess.run(cmd, capture_output=True, check=True)
    except FileNotFoundError:
        raise SystemExit(
            "找不到 pdftotext，请先安装：\n  brew install poppler"
        )
    except subprocess.CalledProcessError as e:
        raise SystemExit(f"pdftotext 失败：{e.stderr.decode(errors='replace')[:300]}")
    return out.stdout.decode("utf-8", errors="replace")


def parse_entries(text: str) -> list[dict]:
    """从整篇文本里找出连续的编号词条。

    策略：收集所有「序号 + 单词」行，再按序号连续性切分成若干词表区块，
    过滤掉零散命中（正文的编号列表通常不连续或数量很少）。
    """
    candidates: list[dict] = []
    for lineno, line in enumerate(text.splitlines()):
        m = RE_ENTRY.match(line)
        if not m:
            continue
        word = m.group("word").strip().rstrip(".,;:")
        if not word or len(word) > 40:
            continue
        rest = m.group("rest").strip()
        # 词性可能写在释义开头，统一在这里剥出来
        pos = ""
        pm = RE_POS.match(rest)
        if pm and pm.group("pos") in {
            "n", "v", "vt", "vi", "adj", "adv", "prep", "pron", "conj",
            "num", "art", "int", "phr", "abbr", "det", "link", "ex",
        }:
            pos = pm.group("pos")
            rest = pm.group("rest").strip()
        candidates.append(
            {
                "num": int(m.group("num")),
                "word": word,
                "pos": pos,
                "meaning": rest,
                "line": lineno,
            }
        )
    return candidates


def split_into_blocks(candidates: list[dict], min_size: int = 5) -> list[list[dict]]:
    """按序号连续性把候选切成词表区块。"""
    blocks: list[list[dict]] = []
    current: list[dict] = []
    for item in candidates:
        if not current:
            current = [item]
            continue
        # 序号继续、或同一行附近（版式换行导致序号跳号）都算同一区块
        if item["num"] > current[-1]["num"] and item["num"] - current[-1]["num"] <= 3:
            current.append(item)
        else:
            blocks.append(current)
            current = [item]
    if current:
        blocks.append(current)
    return [b for b in blocks if len(b) >= min_size]


def load_ecdict(path: str) -> dict[str, dict]:
    """载入 ECDICT 主词典，用于补音标和中文释义。"""
    csv.field_size_limit(min(sys.maxsize, 2**31 - 1))
    out: dict[str, dict] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            word = (row.get("word") or "").strip().lower()
            if not word:
                continue
            out[word] = {
                "p": (row.get("phonetic") or "").strip(),
                "t": (row.get("translation") or "").strip(),
            }
    return out


def clean_meaning(meaning: str, limit: int = 40) -> str:
    """清洗释义：只留第一个义项，去 HTML，限长。"""
    if not meaning:
        return ""
    meaning = re.sub(r"<[^>]+>", "", meaning)
    meaning = meaning.replace("\\n", " ").strip()
    # 去掉尾部的页码、装饰字符
    meaning = re.sub(r"[\s·•|]+$", "", meaning)
    parts = re.split(r"[；;。]", meaning)
    first = parts[0].strip()
    if len(first) > limit:
        first = first[:limit].rstrip() + "…"
    return first


def main() -> int:
    ap = argparse.ArgumentParser(description="从教材 PDF 提取词表")
    ap.add_argument("pdf", help="教材 PDF 路径")
    ap.add_argument("--name", required=True, help="词库名称，如 'Power Up Level 1'")
    ap.add_argument("--out", help="输出 JSON 路径（单套）")
    ap.add_argument("--out-dir", help="输出目录（按 Unit 拆分时用）")
    ap.add_argument("--unit-pattern", help="正则，用于识别 Unit 标题并分组")
    ap.add_argument("--ecdict", default=os.path.join(ROOT, "data", "cache", "ecdict.csv"),
                    help="ECDICT 词典路径，用于补音标/中文（缺失时跳过）")
    ap.add_argument("--no-dict", action="store_true", help="不使用 ECDICT 补全")
    ap.add_argument("--min-size", type=int, default=5, help="判定为词表区块的最小条目数")
    args = ap.parse_args()

    if not os.path.exists(args.pdf):
        raise SystemExit(f"找不到文件：{args.pdf}")

    print(f"提取文本：{args.pdf}")
    text = extract_text(args.pdf)
    if len(text.strip()) < 500:
        raise SystemExit(
            "提取到的文本太少 —— 这本 PDF 可能是扫描版（没有文本层）。\n"
            "需要先用 OCR 处理，或者用带文本层的电子版。"
        )
    print(f"  文本 {len(text):,} 字符")

    candidates = parse_entries(text)
    blocks = split_into_blocks(candidates, args.min_size)
    if not blocks:
        raise SystemExit(
            "没识别出词表。可尝试调整 --min-size，或检查 PDF 文本层的排版。\n"
            f"  识别到的候选行 {len(candidates)} 条"
        )
    # 按在原文中的出现顺序排回去
    blocks.sort(key=lambda b: b[0]["line"])
    print(f"  识别到 {len(blocks)} 个词表区块：" + "、".join(f"{len(b)} 条" for b in blocks))

    ecdict: dict[str, dict] = {}
    if not args.no_dict and os.path.exists(args.ecdict):
        print(f"载入 ECDICT 词典：{args.ecdict}")
        ecdict = load_ecdict(args.ecdict)
    elif not args.no_dict:
        print("  未找到 ECDICT 词典，跳过补全（先运行 python3 tools/fetch_sources.py）")

    def build(entries: list[dict]) -> dict:
        words = []
        seen = set()
        for e in entries:
            w = e["word"].lower()
            if w in seen:
                continue
            seen.add(w)
            meaning = clean_meaning(e["meaning"])
            phonetic = ""
            dict_entry = ecdict.get(w)
            if dict_entry:
                phonetic = dict_entry["p"]
                if not meaning or not RE_HAS_CJK.search(meaning):
                    # 教材没给中文（或不是双语版）→ 用词典的中文补上
                    if dict_entry["t"]:
                        meaning = clean_meaning(dict_entry["t"]) or meaning
            if not meaning and not phonetic:
                continue
            words.append(
                {
                    "w": w,
                    "p": f"/{phonetic.strip('/')}/" if phonetic else "",
                    "t": meaning,
                    "f": 0,
                    "c": 0,
                }
            )
        return {
            "id": "",
            "name": args.name,
            "desc": "从教材词表提取",
            "builtin": False,
            "count": len(words),
            "words": words,
        }

    targets: list[tuple[str, dict]] = []
    if args.out_dir:
        # 按 Unit 拆分：用区块在原文中的位置找所属 Unit
        os.makedirs(args.out_dir, exist_ok=True)
        unit_re = re.compile(args.unit_pattern) if args.unit_pattern else None
        lines = text.splitlines()
        if not unit_re:
            raise SystemError("--out-dir 需要配合 --unit-pattern 使用")
        for block in blocks:
            first_line = block[0]["line"]
            unit = "?"
            for i in range(first_line, -1, -1):
                m = unit_re.search(lines[i])
                if m:
                    unit = m.group(1) if m.groups() else m.group(0).strip()
                    break
            payload = build(block)
            safe = re.sub(r"[^A-Za-z0-9_-]+", "-", unit).strip("-") or "unit"
            fname = f"{safe}.json"
            payload["name"] = f"{args.name} Unit {unit}"
            path = os.path.join(args.out_dir, fname)
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
            targets.append((path, payload))
            print(f"  {path}  {payload['count']} 词")
    else:
        if not args.out:
            raise SystemExit("需要 --out 或 --out-dir")
        # 一本教材通常每个 Unit 一份词表，默认合并成一套（全册）
        # 去重交给 build() 按单词处理 —— 不同 Unit 的编号都从 1 开始，
        # 用 (序号, 单词) 当键会误判
        merged = [e for block in blocks for e in block]
        payload = build(merged)
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        targets.append((args.out, payload))
        print(f"  {args.out}  {payload['count']} 词（合并 {len(blocks)} 个区块）")

    print()
    print("接下来：")
    print("  1. 把生成的 JSON 传到设备（AirDrop / 邮件 / 网盘）")
    print("  2. 在 App 的「词库」页 → 自定义词库 → 选文件导入")
    print("  3. 确认导入成功并切换过去")
    print()
    print("提醒：教材内容属于受版权保护的材料，生成的文件请放在 data/local/（已 gitignore），")
    print("     不要提交到公开仓库。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
