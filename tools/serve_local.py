#!/usr/bin/env python3
"""在局域网用 HTTPS 提供 dist/ 静态服务，供 iPad 直接访问。

为什么需要 HTTPS：Service Worker 与「添加到主屏幕」的完整 PWA 体验要求
secure context，局域网 http://192.168.x.x 只能当普通网页用（无离线缓存）。

前置：
    brew install mkcert

Mac 端**不需要**执行 `mkcert -install`（那需要 sudo 密码）。本机浏览器
访问时可能提示证书不受信任，忽略即可 —— 真正需要信任证书的是 iPad：
脚本会把 rootCA.pem 复制到 data/certs/，传到 iPad 安装后手动打开信任。

首次运行会自动为局域网 IP 生成证书。
"""
from __future__ import annotations

import functools
import http.server
import os
import shutil
import socket
import ssl
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
CERT_DIR = os.path.join(ROOT, "data", "certs")
CERT = os.path.join(CERT_DIR, "lan.pem")
KEY = os.path.join(CERT_DIR, "lan-key.pem")
PORT = 8443


def lan_ip() -> str:
    """拿到对外的局域网 IP。"""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("10.255.255.255", 1))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


def ensure_cert(hosts: list[str]) -> None:
    if os.path.exists(CERT) and os.path.exists(KEY):
        return
    if shutil.which("mkcert") is None:
        raise SystemExit("找不到 mkcert。请先安装：\n  brew install mkcert")
    os.makedirs(CERT_DIR, exist_ok=True)
    print(f"为 {', '.join(hosts)} 生成证书 ...", flush=True)
    subprocess.run(
        ["mkcert", "-cert-file", CERT, "-key-file", KEY, *hosts],
        check=True,
    )
    ca = subprocess.run(["mkcert", "-CAROOT"], capture_output=True, text=True, check=True)
    ca_root = ca.stdout.strip()
    ca_pem = os.path.join(ca_root, "rootCA.pem")
    if os.path.exists(ca_pem):
        shutil.copy(ca_pem, os.path.join(CERT_DIR, "rootCA.pem"))
        # iOS 安装描述文件更认 DER 编码的 .cer
        der = os.path.join(CERT_DIR, "rootCA.cer")
        subprocess.run(
            ["openssl", "x509", "-in", os.path.join(CERT_DIR, "rootCA.pem"),
             "-outform", "der", "-out", der],
            check=False,
        )
        print(f"根证书已复制到 {os.path.join(CERT_DIR, 'rootCA.pem')} / rootCA.cer")


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # 开发期不缓存，改了代码刷新就能看到
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))


def main() -> int:
    if not os.path.isdir(DIST):
        raise SystemExit("没有 dist/ 目录，先执行：npm run build")
    hosts = [lan_ip(), "localhost", "127.0.0.1"]
    ensure_cert(hosts)

    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(CERT, KEY)

    handler = functools.partial(Handler, directory=DIST)
    httpd = http.server.ThreadingHTTPServer(("0.0.0.0", PORT), handler)
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)

    ip = lan_ip()
    print()
    print(f"  已启动：https://{ip}:{PORT}/")
    print(f"  本机访问：https://localhost:{PORT}/")
    print()
    print("  iPad 上：Safari 打开上面的地址 → 分享 → 添加到主屏幕")
    print("  （首次访问会提示证书不受信任，按提示安装 rootCA.pem 并手动信任）")
    print()
    print("  Ctrl+C 停止")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    return 0


if __name__ == "__main__":
    sys.exit(main())
