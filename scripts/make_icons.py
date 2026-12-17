"""Generate the app icons (purple gradient + white check) with only the stdlib.

Usage: python3 -I scripts/make_icons.py icons/
"""
import math
import struct
import sys
import zlib
from pathlib import Path


def png(size, pixels):
    raw = b"".join(b"\x00" + bytes(row) for row in pixels)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9))
            + chunk(b"IEND", b""))


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def make(size):
    top, bot = (138, 108, 255), (84, 72, 230)
    a, b, c = (0.29, 0.53), (0.44, 0.68), (0.72, 0.37)
    a, b, c = [(x * size, y * size) for x, y in (a, b, c)]
    half = size * 0.045
    rows = []
    for y in range(size):
        t = y / (size - 1)
        bg = [round(top[i] + (bot[i] - top[i]) * t) for i in range(3)]
        row = []
        for x in range(size):
            d = min(seg_dist(x + .5, y + .5, *a, *b), seg_dist(x + .5, y + .5, *b, *c))
            k = max(0.0, min(1.0, half - d + 0.5))
            row += [round(bg[i] * (1 - k) + 255 * k) for i in range(3)]
        rows.append(row)
    return png(size, rows)


if __name__ == "__main__":
    out = Path(sys.argv[1])
    for s in (180, 192, 512):
        (out / f"icon-{s}.png").write_bytes(make(s))
        print(f"wrote icon-{s}.png")
