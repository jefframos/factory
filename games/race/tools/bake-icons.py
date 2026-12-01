# bake-icons.py
#
# The tool icons (car-cleanup-ui/icons: big painted art) made ready for the HUD: their noise cleaned off (faint pixels
# dropped; specks not joined to the art dropped, but bubbles, drops and sparkles kept), cropped and centred, given a dark
# outline and a soft drop shadow so they stand out, in two sizes: the dock's (hud_tool_<name>.png, 192 square) and the
# tasks' and stages' (hud_tool_<name>_s.png, 96 square: a thicker outline for its size, to read small).
#
# Run: python games/clean/tools/bake-icons.py   (needs Pillow and numpy), then npm run image.

from collections import deque
import os

import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(__file__)
SRC = os.path.join(HERE, '..', 'car-cleanup-ui', 'icons')
OUT = os.path.join(HERE, '..', 'raw-assets', 'images', 'ui{tps}')
# Source name: the tool it's for.
ICONS = {'sponge': 'sponge', 'powerwash': 'washer', 'glass': 'cloth', 'wax': 'wax', 'paint': 'spray', 'detail': 'detail'}
# Fainter than this is noise; a piece smaller than this (pixels, at the source's size) not joined to the art is a speck.
FAINT = 40
SPECK = 220
# Each size: its square, the art's share of it, the outline and the shadow (at 4x, as drawn before it's brought down).
SIZES = {'': dict(size=192, fill=0.84, outline=10, shadow=14, drop=14), '_s': dict(size=96, fill=0.82, outline=12, shadow=10, drop=10)}
OUTLINE = (11, 22, 40)


def clean(img):
    """Noise off: faint pixels dropped, small loose specks dropped."""
    a = np.array(img)
    alpha = a[:, :, 3].copy()
    alpha[alpha < FAINT] = 0
    solid = alpha > 0
    seen = np.zeros_like(solid)
    h, w = solid.shape
    for y0, x0 in zip(*np.nonzero(solid)):
        if seen[y0, x0]:
            continue
        piece = []
        queue = deque([(y0, x0)])
        seen[y0, x0] = True
        while queue:
            y, x = queue.popleft()
            piece.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and solid[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    queue.append((ny, nx))
        if len(piece) < SPECK:
            ys, xs = zip(*piece)
            alpha[list(ys), list(xs)] = 0
    a[:, :, 3] = alpha
    return Image.fromarray(a)


def framed(art, spec):
    """The art centred in its square (4x), an outline round it, a drop shadow under it; brought down."""
    big = spec['size'] * 4
    box = art.getbbox()
    art = art.crop(box)
    scale = big * spec['fill'] / max(art.size)
    art = art.resize((max(1, round(art.size[0] * scale)), max(1, round(art.size[1] * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    at = ((big - art.size[0]) // 2, (big - art.size[1]) // 2 - spec['drop'] // 3)
    placed = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    placed.paste(art, at)
    alpha = placed.getchannel('A')
    # The outline: the art's shape grown, dark.
    grown = alpha.point(lambda v: 255 if v > 60 else 0).filter(ImageFilter.MaxFilter(spec['outline'] * 2 + 1)).filter(ImageFilter.GaussianBlur(1.5))
    # The shadow: the outline's shape, blurred, below.
    shadow = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    shadow.paste((0, 0, 0, 255), (0, spec['drop']), grown.filter(ImageFilter.GaussianBlur(spec['shadow'])))
    shadow.putalpha(shadow.getchannel('A').point(lambda v: int(v * 0.55)))
    canvas.alpha_composite(shadow)
    outline = Image.new('RGBA', (big, big), OUTLINE + (0,))
    outline.putalpha(grown)
    canvas.alpha_composite(outline)
    canvas.alpha_composite(placed)
    return canvas.resize((spec['size'], spec['size']), Image.LANCZOS)


for source, tool in ICONS.items():
    art = clean(Image.open(os.path.join(SRC, f'{source}.png')).convert('RGBA'))
    for suffix, spec in SIZES.items():
        framed(art, spec).save(os.path.join(OUT, f'hud_tool_{tool}{suffix}.png'))
    print(f'{source} -> hud_tool_{tool}.png, hud_tool_{tool}_s.png')
