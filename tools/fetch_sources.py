#!/usr/bin/env python3
"""下载词库原始数据到 data/cache/。

网络约束：本机出口只放行 api.github.com，所以：
  - 小文件走 GitHub `contents` API（base64）
  - ECDICT 主词典（63MB CSV）走 `git/blobs` API —— 该端点支持 Range，
    可以多线程分段并行下载，比拉 release 里的 sqlite 包小 3 倍

所有文件缓存到 data/cache/，重复执行不会重新下载（词典会断点续传）。
"""
from __future__ import annotations

import base64
import concurrent.futures
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "data", "cache")
API = "https://api.github.com"

WORDLIST_REPO = "mahavivo/english-wordlists"
WORDLIST_FILES = [
    "小学英语大纲词汇.txt",
    "中考英语词汇表.txt",
    "台灣高中英文參考詞彙表.txt",
    "红宝书 GRE词汇精选.csv",
]

ECDICT_REPO = "skywind3000/ECDICT"
ECDICT_BLOB = "ecdict.csv"

HEADERS = {"Accept": "application/vnd.github+json", "User-Agent": "ai-study-lexicon-builder"}


def _get(url: str, headers: dict | None = None, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={**HEADERS, **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _retry(fn, attempts: int = 5, label: str = ""):
    last = None
    for i in range(attempts):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001 - 网络错误都可重试
            last = exc
            print(f"  retry {i + 1}/{attempts} {label}: {exc}", flush=True)
            time.sleep(2 * (i + 1))
    raise last


def fetch_contents(repo: str, path: str) -> bytes:
    """通过 contents API 取小文件（base64 解码）。"""
    quoted = urllib.parse.quote(path)
    url = f"{API}/repos/{repo}/contents/{quoted}"

    def once() -> bytes:
        raw = json.loads(_get(url))
        if raw.get("encoding") != "base64":
            raise RuntimeError(f"unexpected payload for {path}: {list(raw)[:5]}")
        return base64.b64decode(raw["content"])

    return _retry(once, label=path)


def resolve_blob(repo: str, path: str, ref: str = "master") -> tuple[str, int]:
    """在仓库里定位文件的 blob sha 与大小。"""
    url = f"{API}/repos/{repo}/git/trees/{urllib.parse.quote(ref)}?recursive=1"
    data = json.loads(_get(url))
    for node in data.get("tree", []):
        if node.get("path") == path and node.get("type") == "blob":
            return node["sha"], int(node["size"])
    raise RuntimeError(f"仓库里找不到 {path}")


def download_blob(repo: str, sha: str, dest: str, size: int, connections: int = 16) -> None:
    """多线程分段下载 blob，按偏移直接写盘。

    要点：
    - 边收边写（256KB 一块），不要等整段收完才落盘，否则进度看不见、
      中断就白下；
    - GitHub 未认证 API 每小时 60 次请求，分段数要控制在配额内；
    - 已完成的段记在 .parts 边车文件里，中断后重跑可以接着下。
    """
    url = f"{API}/repos/{repo}/git/blobs/{sha}"
    raw_headers = {**HEADERS, "Accept": "application/vnd.github.raw"}

    chunk = (size + connections - 1) // connections
    ranges = [(i, i * chunk, min(size - 1, (i + 1) * chunk - 1)) for i in range(connections)]

    parts_file = dest + ".parts"
    done: set[int] = set()
    if os.path.exists(parts_file) and os.path.exists(dest):
        try:
            done = {int(x) for x in open(parts_file).read().split(",") if x.strip()}
        except (ValueError, OSError):
            done = set()
    todo = [i for i in range(connections) if i not in done]
    if done:
        print(f"  已有 {len(done)}/{connections} 段完成，继续下载", flush=True)
    if not todo:
        print("  全部段落已下载", flush=True)
        return

    progress = {"bytes": 0}
    lock = threading.Lock()

    with open(dest, "r+b" if os.path.exists(dest) else "w+b") as fh:
        fh.truncate(size)

        def pull(idx: int) -> int:
            start, end = ranges[idx][1], ranges[idx][2]
            offset = start
            received = 0
            attempts = 0
            while offset <= end:
                attempts += 1
                if attempts > 12:
                    raise IOError(f"段 {idx} 重试超过上限，停在 {offset}/{end}")
                try:
                    req = urllib.request.Request(
                        url,
                        headers={**raw_headers, "Range": f"bytes={offset}-{end}"},
                    )
                    with urllib.request.urlopen(req, timeout=900) as resp:
                        while True:
                            block = resp.read(256 * 1024)
                            if not block:
                                break
                            fh.seek(offset)
                            fh.write(block)
                            offset += len(block)
                            received += len(block)
                            with lock:
                                progress["bytes"] += len(block)
                except Exception as exc:  # noqa: BLE001 - 断流后从断点续传
                    print(f"  段 {idx} 中断（{exc}），从 {offset} 续传", flush=True)
                    time.sleep(2)
                    continue
                if offset <= end:
                    # 提前结束，通常是服务端截断，重新请求剩余部分
                    print(f"  段 {idx} 提前结束，继续请求剩余部分", flush=True)
                    time.sleep(1)
            done.add(idx)
            with open(parts_file, "w") as pf:
                pf.write(",".join(str(i) for i in sorted(done)))
            return received

        t0 = time.time()
        last_report = 0.0
        with concurrent.futures.ThreadPoolExecutor(len(todo)) as pool:
            futures = {pool.submit(pull, i): i for i in todo}
            for fut in concurrent.futures.as_completed(futures):
                fut.result()
                now = time.time()
                if now - last_report > 5:
                    last_report = now
                    with lock:
                        got = progress["bytes"]
                    rate = got / max(now - t0, 0.001) / 1024
                    print(
                        f"  {got / 1024 / 1024:6.1f} / {size / 1024 / 1024:.1f} MB"
                        f"  ({rate:.0f} KB/s, 已完成 {len(done)}/{connections} 段)",
                        flush=True,
                    )

    final = os.path.getsize(dest)
    if final != size:
        raise SystemExit(f"下载不完整：{final} != {size}")
    if os.path.exists(parts_file):
        os.remove(parts_file)
    print(f"  完成 {size / 1024 / 1024:.1f} MB -> {dest}", flush=True)


def main() -> int:
    os.makedirs(CACHE, exist_ok=True)
    print(f"cache dir: {CACHE}")

    print("[1/2] 分级教材词表")
    for name in WORDLIST_FILES:
        dest = os.path.join(CACHE, name)
        if os.path.exists(dest) and os.path.getsize(dest) > 0:
            print(f"  cached  {name} ({os.path.getsize(dest)}B)")
            continue
        data = fetch_contents(WORDLIST_REPO, name)
        with open(dest, "wb") as fh:
            fh.write(data)
        print(f"  fetched {name} ({len(data)}B)")

    print("[2/2] ECDICT 主词典")
    dest = os.path.join(CACHE, ECDICT_BLOB)
    parts_file = dest + ".parts"
    sha, size = resolve_blob(ECDICT_REPO, ECDICT_BLOB)
    # 完整性以 .parts 标记为准：文件大小对得上不代表内容齐全
    if os.path.exists(parts_file):
        print(f"  有未完成的分段，继续下载")
        download_blob(ECDICT_REPO, sha, dest, size)
    elif os.path.exists(dest) and os.path.getsize(dest) == size:
        print(f"  cached  {ECDICT_BLOB} ({size / 1024 / 1024:.1f}MB)")
    else:
        print(f"  blob {sha} {size / 1024 / 1024:.1f}MB")
        download_blob(ECDICT_REPO, sha, dest, size)

    print("all sources ready")
    return 0


if __name__ == "__main__":
    sys.exit(main())
