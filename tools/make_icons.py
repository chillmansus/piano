"""Vẽ biểu tượng app vào icons/: nốt nhạc rơi xuống phím đàn."""
import os
from PIL import Image, ImageDraw
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
BG, WHITE, BLACK, AMBER, BLUE = (20, 33, 31), (243, 241, 232), (20, 24, 23), (245, 182, 66), (121, 189, 240)

def draw(size, rounded=False, inset=0.0):
    s = size * 4
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22) if rounded else 0, fill=BG)
    a, w = s * (0.14 + inset), s * (0.72 - 2 * inset)          # vùng vẽ
    X = lambda v: a + v * w
    key = 1 / 3
    for i in range(3):                                         # ba phím trắng, phím giữa đang sáng
        d.rounded_rectangle([X(i * key + .012), X(.55), X((i + 1) * key - .012), X(1)], radius=int(w * .045), fill=AMBER if i == 1 else WHITE)
    for c in (key, 2 * key):
        d.rounded_rectangle([X(c - .095), X(.55), X(c + .095), X(.82)], radius=int(w * .03), fill=BLACK)
    d.rectangle([X(0), X(.55), X(1), X(.575)], fill=BG)
    d.rounded_rectangle([X(key + .03), X(.2), X(2 * key - .03), X(.5)], radius=int(w * .06), fill=AMBER)
    d.rounded_rectangle([X(.03), X(0), X(key - .03), X(.24)], radius=int(w * .06), fill=BLUE)
    return img.resize((size, size), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
draw(192, True).save(f"{OUT}/icon-192.png")
draw(512, True).save(f"{OUT}/icon-512.png")
draw(512, inset=.07).save(f"{OUT}/maskable-512.png")
draw(180).convert("RGB").save(f"{OUT}/apple-touch-icon.png")
