# bake-hud.py
#
# Bakes the garage HUD's buttons and panels (raw-assets/images/ui{tps}/hud_*.png): chamfered shapes with depth, drawn
# in layers like the reference (car-cleanup-ui/mockup.png): a soft drop shadow, a dark outline, a bevel ring lit from
# above, a gradient face, a gloss on the bright ones, a glow round the picked one. Drawn 4x over and brought down, at 2x
# the size they're shown (sharp on phones); each with a margin round it for its shadow and glow (`pad`).
#
# Run: python games/clean/tools/bake-hud.py   (needs Pillow). Prints each one's nine-slice insets and pad for
# game/ui/hudArt.ts's SLICES (they're kept in step there by hand).

from PIL import Image, ImageChops, ImageDraw, ImageFilter
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'raw-assets', 'images', 'ui{tps}')
SS = 4  # drawn this many times over, then brought down


def hexc(c, a=255):
    c = c.lstrip('#')
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), a)


def chamfer(x0, y0, x1, y1, c):
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]


def pointy(x0, y0, x1, y1, p):
    m = (y0 + y1) / 2
    return [(x0 + p, y0), (x1 - p, y0), (x1, m), (x1 - p, y1), (x0 + p, y1), (x0, m)]


def mask_of(size, poly):
    m = Image.new('L', size, 0)
    ImageDraw.Draw(m).polygon(poly, fill=255)
    return m


def gradient(size, top, bottom, y0=0, y1=None):
    """A vertical gradient (top colour to bottom), from row y0 to y1 (flat beyond)."""
    w, h = size
    y1 = h if y1 is None else y1
    g = Image.new('RGBA', size)
    px = g.load()
    for y in range(h):
        t = min(1, max(0, (y - y0) / max(1, y1 - y0)))
        c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(4))
        for x in range(w):
            px[x, y] = c
    return g


def layer(base, size, poly, fill, clip=None):
    """`fill` (a colour or an image) inside `poly` (and inside `clip`, if given), over `base`."""
    m = mask_of(size, poly)
    if clip:
        m = ImageChops.multiply(m, mask_of(size, clip))
    src = Image.new('RGBA', size, fill) if isinstance(fill, tuple) else fill
    piece = Image.new('RGBA', size, (0, 0, 0, 0))
    piece.paste(src, (0, 0), m)
    base.alpha_composite(piece)


def soft(base, size, poly, color, blur, offset=(0, 0), grow=0):
    """A blurred copy of `poly` (a shadow, a glow) under what's drawn next."""
    m = mask_of(size, [(x + offset[0], y + offset[1]) for x, y in poly])
    if grow:
        m = m.filter(ImageFilter.MaxFilter(grow * 2 + 1))
    m = m.filter(ImageFilter.GaussianBlur(blur))
    piece = Image.new('RGBA', size, color[:3] + (0,))
    a = m.point(lambda v: int(v * color[3] / 255))
    piece.putalpha(a)
    base.alpha_composite(piece)


def inset(poly_fn, box, d, *args):
    x0, y0, x1, y1 = box
    return poly_fn(x0 + d, y0 + d, x1 - d, y1 - d, *args)


def bake(name, face_w, face_h, pad, shape, corner, look):
    """One button or panel: `face` its size (at 2x), `pad` its margin, `shape` chamfer or pointy, `corner` its cut."""
    W, H = (face_w + pad * 2) * SS, (face_h + pad * 2) * SS
    size = (W, H)
    img = Image.new('RGBA', size, (0, 0, 0, 0))
    s = SS
    box = (pad * s, pad * s, (pad + face_w) * s, (pad + face_h) * s)
    fn = chamfer if shape == 'chamfer' else pointy
    c = corner * s
    outer = fn(*box, c)
    # Glow (picked), drop shadow.
    if look.get('glow'):
        soft(img, size, outer, hexc(look['glow'], 200), 10 * s, grow=3 * s)
    soft(img, size, outer, (0, 0, 0, look.get('shadow', 150)), 5 * s, offset=(0, 6 * s))
    # Outline, bevel ring (lit from above), the face (its own gradient), a thin rim inside it.
    layer(img, size, outer, hexc(look['outline']))
    ring = inset(fn, box, look.get('outlineW', 6) * s, max(1, c - 1 * s))
    layer(img, size, ring, gradient(size, hexc(look['ringTop']), hexc(look['ringBottom']), box[1], box[3]))
    face_d = (look.get('outlineW', 6) + look.get('ringW', 5)) * s
    face = inset(fn, box, face_d, max(1, c - 2 * s))
    layer(img, size, face, gradient(size, hexc(look['faceTop']), hexc(look['faceBottom']), box[1] + face_d, box[3] - face_d))
    if look.get('rim'):
        rim_outer = face
        rim_inner = inset(fn, box, face_d + 2 * s, max(1, c - 3 * s))
        m = Image.new('L', size, 0)
        ImageDraw.Draw(m).polygon(rim_outer, fill=255)
        ImageDraw.Draw(m).polygon(rim_inner, fill=0)
        piece = Image.new('RGBA', size, hexc(look['rim'], look.get('rimA', 120)))
        piece.putalpha(m.point(lambda v: int(v * look.get('rimA', 120) / 255)))
        img.alpha_composite(piece)
    # Gloss: a light band over the face's top part (bright buttons), a lip of shade along its foot.
    if look.get('gloss'):
        fx0, fy0, fx1, fy1 = box[0] + face_d, box[1] + face_d, box[2] - face_d, box[3] - face_d
        top_half = [(fx0, fy0), (fx1, fy0), (fx1, fy0 + (fy1 - fy0) * 0.5), (fx0, fy0 + (fy1 - fy0) * 0.5)]
        layer(img, size, top_half, gradient(size, (255, 255, 255, look['gloss']), (255, 255, 255, 0), fy0, fy0 + (fy1 - fy0) * 0.5), clip=face)
    if look.get('lip'):
        fx0, fy0, fx1, fy1 = box[0] + face_d, box[1] + face_d, box[2] - face_d, box[3] - face_d
        band = [(fx0, fy1 - 10 * s), (fx1, fy1 - 10 * s), (fx1, fy1), (fx0, fy1)]
        layer(img, size, band, hexc(look['lip'], look.get('lipA', 110)), clip=face)
    out = img.resize((W // SS, H // SS), Image.LANCZOS)
    out.save(os.path.join(OUT, f'hud_{name}.png'))
    edge = pad + corner + look.get('outlineW', 6) + look.get('ringW', 5) + 4
    tall = edge if shape == 'chamfer' else pad + look.get('outlineW', 6) + look.get('ringW', 5) + 4
    print(f'{name}: {out.size[0]}x{out.size[1]} pad {pad} insets [{edge}, {tall}, {edge}, {tall}]')


BUTTON = (152, 132, 22, 'chamfer', 26)
IDLE = dict(outline='#060e1a', ringTop='#7d9cc8', ringBottom='#24395a', faceTop='#3f5c86', faceBottom='#25395a', rim='#0d1a2e', rimA=90, lip='#0d1a2e', lipA=70)
bake('slot_idle', *BUTTON, IDLE)
bake('slot_selected', *BUTTON, dict(glow='#ffd84b', outline='#4a2a00', ringTop='#fff8c8', ringBottom='#ffb400', ringW=6,
                                   faceTop='#ffd94a', faceBottom='#f2a200', gloss=110, rim='#b86e00', rimA=150, lip='#c07400', lipA=150))
bake('slot_locked', *BUTTON, dict(outline='#07080c', ringTop='#7b8290', ringBottom='#3a3f4a', faceTop='#454b57', faceBottom='#2e333c', rim='#16191f', rimA=90))
bake('button_green', *BUTTON, dict(outline='#04301a', ringTop='#b6ffcb', ringBottom='#0a8f3d', faceTop='#3fe27a', faceBottom='#0ba548', gloss=95, lip='#066b2c', lipA=150))
bake('button_blue', *BUTTON, dict(outline='#071a3c', ringTop='#c2e6ff', ringBottom='#1a5bc9', faceTop='#56b8ff', faceBottom='#1f6ee0', gloss=90, lip='#123f94', lipA=150))
bake('button_yellow', *BUTTON, dict(outline='#4a2a00', ringTop='#fff6bf', ringBottom='#e69500', faceTop='#ffd84b', faceBottom='#f5a500', gloss=90, lip='#b06a00', lipA=140))
PANEL = dict(outline='#040a14', outlineW=6, ringTop='#93b8dd', ringBottom='#2b4466', ringW=3, faceTop='#1f3858', faceBottom='#12253d', rim='#0a1628', rimA=110, shadow=170)
bake('panel', 240, 180, 18, 'chamfer', 30, PANEL)
bake('dock', 240, 180, 18, 'chamfer', 30, dict(PANEL, outlineW=8, ringW=4))
bake('hint', 220, 64, 20, 'pointy', 26, dict(glow='#ffd04b', outline='#3a2300', ringTop='#fff1a0', ringBottom='#e89a00', ringW=4,
                                            faceTop='#294672', faceBottom='#152a46', rim='#0b1830', rimA=110))
bake('title', 200, 64, 14, 'chamfer', 14, dict(outline='#1a1206', outlineW=6, ringTop='#fff6c0', ringBottom='#f0a500', ringW=4,
                                              faceTop='#ffe066', faceBottom='#f5b400', gloss=90, lip='#c98a00', lipA=120, shadow=120))
