#!/usr/bin/env python3
"""从 ECDICT 主词典 + 分级教材词表生成内置词库 JSON。

数据分工：
  - ECDICT 主词典：释义 / 音标 / 词频 / 柯林斯星级 / 分级 tag —— 权威来源
  - 分级教材词表：只提供「分级边界」，个别词自带释义时作为兜底

产出 public/lexicons/<id>.json 与 manifest.json。
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "data", "cache")
OUT = os.path.join(ROOT, "public", "lexicons")

# ECDICT 的 detail 字段可能有几百 KB
csv.field_size_limit(min(sys.maxsize, 2**31 - 1))

# ---------------------------------------------------------------- 词表解析

RE_JUNIOR = re.compile(
    r"^(?P<word>[A-Za-z][A-Za-z'’\- ]*?)\s*(?:\((?P<alt>[^)]*)\))?\s*"
    r"\[(?P<phonetic>[^\]]*)\]\s*(?P<rest>.*)$"
)
RE_TAIWAN = re.compile(r"^(?P<word>\*?[A-Za-z][A-Za-z'’\-]*)\s+(?P<rest>.+)$")
RE_REDBOOK = re.compile(r"^(?P<word>[A-Za-z][A-Za-z'’\-]*)\s*,\s*(?P<rest>.+)$")
RE_TAG = re.compile(r"<[^>]+>")
# 词性标记：vt. vi. adj. adv. n. prep. ... 用来切分出第一个义项
RE_POS = re.compile(
    r"\b(?:vt|vi|v|adj|adv|ad|n|a|prep|conj|pron|num|art|int|interj|aux|abbr|det|pref|suf)\.\s+"
)


def clean_text(text: str, limit: int = 40) -> str:
    """清洗释义：去 HTML、压空白、只保留第一个义项。"""
    if not text:
        return ""
    text = RE_TAG.sub("", text)
    text = text.replace("\\n", " ").replace("\\r", " ").replace("\\t", " ")
    first = re.split(r"[；;。]", text)[0]

    # ECDICT 的翻译常把多个词性的义项串在一起（"n. 船 vt. 运送 vi. 上船"）。
    # 保留开头的词性缩写，但切掉后面换词性的部分 —— 给孩子看只留第一个义项。
    head_match = RE_POS.match(first)
    if head_match:
        head = first[: head_match.end()]
        rest = first[head_match.end() :]
        nxt = RE_POS.search(rest)
        first = head + (rest[: nxt.start()] if nxt else rest)

    first = re.sub(r"\s+", " ", first).strip(" ,;·")
    if len(first) > limit:
        first = first[:limit].rstrip() + "…"
    return first


def read_text(name: str) -> str:
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        raise SystemExit(f"缺少词表文件：{path}\n先运行 python3 tools/fetch_sources.py")
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "utf-8", "gbk"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise SystemExit(f"无法解码词表：{path}")


def parse_plain_words(text: str) -> list[str]:
    words = []
    for line in text.splitlines():
        w = line.strip()
        if w and re.fullmatch(r"[A-Za-z][A-Za-z'’\-]*", w):
            words.append(w.lower())
    return words


def parse_junior(text: str) -> tuple[list[str], dict[str, dict]]:
    """中考词表：`word [phonetic] pos. 中文`"""
    words: list[str] = []
    extra: dict[str, dict] = {}
    for line in text.splitlines():
        line = line.strip().lstrip("﻿")
        if not line:
            continue
        m = RE_JUNIOR.match(line)
        if not m:
            continue
        word = m.group("word").strip().lower()
        if not re.fullmatch(r"[a-z][a-z'’\- ]*", word):
            continue
        words.append(word)
        rest = m.group("rest").strip()
        meaning = re.sub(r"^(?:[a-z]+\.\s*)+", "", rest).strip()
        extra[word] = {"p": m.group("phonetic").strip(), "t": clean_text(meaning)}
    return words, extra


def parse_taiwan(text: str) -> tuple[list[str], dict[str, dict]]:
    """台灣高中词表：`word pos. 中文`，`*` 前缀表示选读。"""
    words: list[str] = []
    extra: dict[str, dict] = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("大"):
            continue
        m = RE_TAIWAN.match(line)
        if not m:
            continue
        word = m.group("word").lstrip("*").lower()
        rest = m.group("rest").strip()
        meaning = re.sub(r"^(?:[A-Za-z]+\.\s*)+", "", rest).strip()
        extra[word] = {"p": "", "t": clean_text(meaning)}
        words.append(word)
    return words, extra


def parse_redbook(text: str) -> dict[str, dict]:
    """红宝书 GRE：`word,pos.中文`"""
    extra: dict[str, dict] = {}
    for row in csv.reader(io.StringIO(text)):
        if len(row) < 2:
            continue
        word = row[0].strip().lower()
        if not re.fullmatch(r"[a-z][a-z'’\-]*", word):
            continue
        meaning = re.sub(r"^(?:[A-Za-z]\.(?:/[A-Za-z]\.)*\s*)+", "", row[1].strip()).strip()
        extra[word] = {"p": "", "t": clean_text(meaning)}
    return extra


# ---------------------------------------------------------------- ECDICT

def load_ecdict() -> dict[str, dict]:
    path = os.path.join(CACHE, "ecdict.csv")
    if not os.path.exists(path):
        raise SystemExit(
            "缺少 ECDICT 主词典，请先运行：\n  python3 tools/fetch_sources.py"
        )
    out: dict[str, dict] = {}
    with open(path, newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            word = (row.get("word") or "").strip().lower()
            if not word or not re.fullmatch(r"[a-z][a-z'’\- ]*", word):
                continue
            tags = set((row.get("tag") or "").split())
            frq = _int(row.get("frq"))
            bnc = _int(row.get("bnc"))
            freq = min([v for v in (frq, bnc) if v > 0] or [0])
            stars = _int(row.get("collins"))
            out[word] = {
                "w": word,
                "p": (row.get("phonetic") or "").strip(),
                "t": clean_text(row.get("translation") or ""),
                "f": freq,
                "c": stars if 0 <= stars <= 5 else 0,
                "tags": tags,
            }
    print(f"ECDICT 载入 {len(out)} 个词条")
    return out


def _int(value: str | None) -> int:
    try:
        return int((value or "0").strip() or 0)
    except ValueError:
        return 0


# ---------------------------------------------------------------- 生成

def build_lexicon(
    lexicon_id: str,
    name: str,
    desc: str,
    word_set: list[str],
    ecdict: dict[str, dict],
    fallback: dict[str, dict],
) -> dict:
    seen: set[str] = set()
    words = []
    for raw in word_set:
        w = raw.strip().lower()
        if not w or w in seen:
            continue
        seen.add(w)
        entry = ecdict.get(w)
        fb = fallback.get(w, {})
        if entry:
            phonetic = entry["p"] or fb.get("p", "")
            meaning = entry["t"] or fb.get("t", "")
            freq = entry["f"]
            stars = entry["c"]
        else:
            # ECDICT 没有的词，用词表自带信息兜底
            phonetic = fb.get("p", "")
            meaning = fb.get("t", "")
            freq = 0
            stars = 0
        if not phonetic and not meaning:
            continue
        words.append(
            {
                "w": w,
                "p": f"/{phonetic.strip('/')}/" if phonetic else "",
                "t": meaning,
                "f": freq,
                "c": stars,
            }
        )
    return {
        "id": lexicon_id,
        "name": name,
        "desc": desc,
        "builtin": True,
        "count": len(words),
        "words": words,
    }


def main() -> int:
    os.makedirs(OUT, exist_ok=True)
    ecdict = load_ecdict()

    # --- 分级词表 ---
    primary_words = parse_plain_words(read_text("小学英语大纲词汇.txt"))
    junior_words, junior_extra = parse_junior(read_text("中考英语词汇表.txt"))
    taiwan_words, taiwan_extra = parse_taiwan(read_text("台灣高中英文參考詞彙表.txt"))
    redbook_extra = parse_redbook(read_text("红宝书 GRE词汇精选.csv"))

    print(f"小学 {len(primary_words)} / 中考 {len(junior_words)} / 高中 {len(taiwan_words)}")

    def tagged(tag: str) -> list[str]:
        return [w for w, e in ecdict.items() if tag in e["tags"]]

    # 各分级的边界：ECDICT tag 为主，教材词表做补充
    junior_set = junior_words + tagged("zk")
    senior_set = taiwan_words + tagged("gk")
    cet4_set = tagged("cet4")
    cet6_set = tagged("cet6")
    kaoyan_set = tagged("ky")
    toefl_set = tagged("toefl")
    ielts_set = tagged("ielts")
    gre_set = tagged("gre") + list(redbook_extra.keys())

    # 常用词：按词频取前 10000，兜底带上小学与中考
    ranked = sorted(
        (w for w, e in ecdict.items() if e["f"] > 0),
        key=lambda w: ecdict[w]["f"],
    )
    common_set = ranked[:10000] + primary_words + junior_words

    fallback: dict[str, dict] = {}
    for src in (junior_extra, taiwan_extra, redbook_extra):
        for word, data in src.items():
            cur = fallback.setdefault(word, {"p": "", "t": ""})
            if not cur["t"] and data.get("t"):
                cur["t"] = data["t"]
            if not cur["p"] and data.get("p"):
                cur["p"] = data["p"]

    specs = [
        ("primary", "小学词汇", "小学英语大纲词汇", primary_words),
        ("junior", "中考词汇", "初中 / 中考", junior_set),
        ("senior", "高中词汇", "高中 / 高考", senior_set),
        ("cet4", "大学英语四级", "CET-4 大纲词汇", cet4_set),
        ("cet6", "大学英语六级", "CET-6 大纲词汇", cet6_set),
        ("kaoyan", "考研词汇", "考研大纲词汇", kaoyan_set),
        ("toefl", "托福词汇", "TOEFL 词汇", toefl_set),
        ("ielts", "雅思词汇", "IELTS 词汇", ielts_set),
        ("gre", "GRE 词汇", "GRE 词汇", gre_set),
        ("common", "常用词汇", "按词频取前一万", common_set),
    ]

    manifest = []
    for lexicon_id, name, desc, word_set in specs:
        payload = build_lexicon(lexicon_id, name, desc, word_set, ecdict, fallback)
        path = os.path.join(OUT, f"{lexicon_id}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        size = os.path.getsize(path)
        manifest.append(
            {
                "id": payload["id"],
                "name": payload["name"],
                "desc": payload["desc"],
                "count": payload["count"],
                "builtin": True,
            }
        )
        print(f"  {lexicon_id:8} {payload['count']:6} 词  {size / 1024:7.1f} KB")

    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump({"lexicons": manifest}, fh, ensure_ascii=False, indent=2)

    print(f"完成，共 {len(manifest)} 套词库 -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
