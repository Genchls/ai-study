#!/usr/bin/env python3
"""生成 PWA 图标（纯本地，不依赖网络资源）。

输出到 public/icons/：
  icon-192.png / icon-512.png          常规图标
  icon-maskable-512.png                maskable（内容在安全区内）
  apple-touch-icon.png                 iPad 添加到主屏幕用
  favicon.png                          浏览器标签页
"""
from __future__ import annotations

import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "public", "icons")

BG_TOP = (255, 170, 92)
BG_BOTTOM = (238, 98, 52)
FG = (255, 255, 255)

FONT_CANDIDATES = [
    ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 0),
    ("/System/Library/Fonts/HelveticaNeue.ttc", 1),
    ("/System/Library/Fonts/SFNSDisplay-Bold.otf", 0),
    ("/System/Library/Fonts/SFNS.ttf", 0),
    ("/System/Library/Fonts/Supplemental/Arial.ttf", 0),
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for path, index in FONT_CANDIDATES:
        if not os.path.exists(path):
            continue
        try:
            return ImageFont.truetype(path, size, index=index)
        except OSError:
            continue
    raise SystemExit("找不到可用的字体文件")


def gradient(size: int) -> Image.Image:
    """左上到右下的对角渐变。"""
    grad = Image.new("RGB", (size, size))
    px = grad.load()
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = (
                round(BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t),
                round(BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t),
                round(BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t),
            )
    return grad


def render(size: int, maskable: bool = False) -> Image.Image:
    img = gradient(size)

    # maskable 图标的内容要缩在中心 80% 安全区内
    pad = round(size * 0.14) if maskable else 0
    radius = round((size - pad * 2) * 0.22)

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [pad, pad, size - pad - 1, size - pad - 1], radius=radius, fill=255
    )
    img = Image.composite(img, Image.new("RGB", (size, size), BG_BOTTOM), mask)

    # 字母
    draw = ImageDraw.Draw(img)
    font_size = round((size - pad * 2) * (0.46 if maskable else 0.58))
    font = load_font(font_size)
    text = "Aa"
    box = draw.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x = (size - tw) / 2 - box[0]
    y = (size - th) / 2 - box[1]
    draw.text((x, y), text, font=font, fill=FG)

    return img


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    jobs = [
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable-512.png", 512, True),
        ("apple-touch-icon.png", 180, False),
        ("favicon.png", 64, False),
    ]
    for name, size, maskable in jobs:
        path = os.path.join(OUT, name)
        render(size, maskable).save(path, "PNG")
        print(f"  {name:26} {size}x{size}  {os.path.getsize(path) / 1024:.1f} KB")
    print(f"图标已生成 -> {OUT}")


if __name__ == "__main__":
    main()
