"""
Compose the Christmas entrance film (web/public/themes/christmas/film, before cutting and encoding) from:
  - seg/a: original branches -> moon (Real-ESRGAN, motion-interpolated to 36 fps)
  - gem/up-sky.png: Gemini edit, clear sky (Santa's sleigh is animated across the moon here)
  - gem/up4-cabin.png: Gemini edit, cabin with Santa's sleigh parked at the right corner
  - seg/b: original door -> inside (Real-ESRGAN, 36 fps)
  - gem/up-room.png: Gemini edit, wider room, highlighted tree, lots of presents
Every join is a dissolve while the camera keeps moving, so the motion never stops or jumps.
Run from the folder holding seg/ and gem/ (kept outside the repo). Writes seg/out/f_0001.png ... f_0720.png;
then phone_cut.py makes the phone frames, and ffmpeg the cuts (settings in PROGRESS.md).
The sleigh flies in section 3 (frames 97 to 236).
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageChops, ImageFilter

W, H = 1920, 1080
OUT = 'seg/out'
os.makedirs(OUT, exist_ok=True)

def ease(t):  # smooth in-out
    t = min(1, max(0, t)); return t * t * (3 - 2 * t)
def ease_out(t):
    t = min(1, max(0, t)); return 1 - (1 - t) ** 3
def lerp(a, b, t): return a + (b - a) * t

def view(src, s, cx, cy):
    sw, sh = src.size
    vw, vh = sw / s, sh / s
    x0, y0 = cx * sw - vw / 2, cy * sh - vh / 2
    x0 = min(max(x0, 0), sw - vw); y0 = min(max(y0, 0), sh - vh)
    return src.transform((W, H), Image.AFFINE, (vw / W, 0, x0, 0, vh / H, y0), resample=Image.BICUBIC)

def load(p): return Image.open(p).convert('RGB')
sky = load('gem/up-sky-fixed.png')  # Gemini's clear sky, with the original moon put back in place
cabin = load('gem/up4-cabin.png')
room = load('gem/up-room.png')
skymask = Image.open('gem/sky-mask.png').convert('L')  # open sky only, so the sleigh passes behind the pines
segA = sorted(os.listdir('seg/a')); segB = sorted(os.listdir('seg/b'))
fa = lambda i: load(f'seg/a/{segA[i]}').resize((W, H), Image.LANCZOS)
fb = lambda i: load(f'seg/b/{segB[i]}').resize((W, H), Image.LANCZOS)

# Santa's sleigh sprite: a distant silhouette in the night-sky tone, softly blurred like the footage,
# with a faint cool moonlit rim
spr = Image.open('gem/sleigh.png').convert('RGBA')
def sleigh_layer(width_px, bob):
    h = int(spr.height * width_px / spr.width)
    a = spr.split()[3].resize((int(width_px), h), Image.LANCZOS)
    a = a.filter(ImageFilter.GaussianBlur(0.9))
    a = a.transform(a.size, Image.AFFINE, (1, 0, 0, 0, 1, bob), resample=Image.BICUBIC)
    pad = 24
    rim = Image.new('L', (a.width + pad * 2, a.height + pad * 2), 0); rim.paste(a, (pad, pad))
    rim = rim.filter(ImageFilter.GaussianBlur(6)).point(lambda v: int(v * 0.22))
    out = Image.merge('RGBA', (Image.new('L', rim.size, 170), Image.new('L', rim.size, 196), Image.new('L', rim.size, 235), rim))
    body = Image.merge('RGBA', (Image.new('L', a.size, 12), Image.new('L', a.size, 20), Image.new('L', a.size, 40), a.point(lambda v: int(v * 0.88))))
    out.alpha_composite(body, (pad, pad))
    return out

frames = []
n = 0
def emit(img):
    global n
    n += 1
    img.save(f'{OUT}/f_{n:04d}.png', compress_level=1)

# 1. original: branches part, the moon appears (seg/a 0..47)
for i in range(0, 48): emit(fa(i))

# 2. the forest opens: a long dissolve into the clear-sky still (same moon, same place and size),
#    while the original camera keeps moving; the trees in the sky fade away gradually
for k in range(48):
    t = k / 47
    a_img = fa(min(48 + k, len(segA) - 1))
    b_img = view(sky, lerp(1.0, 1.01, t), 0.5, 0.5)
    emit(Image.blend(a_img, b_img, ease(t)))

# 3. clear sky: slow push, Santa's sleigh flies across the top of the moon (moon centre in the fixed still (0.4588, 0.1320))
HOLD = 140
moon = (0.4588, 0.1320)
for k in range(HOLD):
    t = k / (HOLD - 1)
    s = lerp(1.02, 1.12, ease(t)); cx, cy = 0.5, lerp(0.5, 0.47, ease(t))
    img = view(sky, s, cx, cy).convert('RGBA')
    # moon position on screen
    mx = ((moon[0] - cx) * s + 0.5) * W; my = ((moon[1] - cy) * s + 0.5) * H
    p = (t - 0.12) / 0.76  # flight window
    if 0 <= p <= 1:
        sw = W * lerp(0.12, 0.14, p)  # far away, drawing slightly nearer
        x = lerp(0.16 * W, 0.8 * W, p)
        # out from behind the left pines, climbing gently across the lower half of the moon, then behind the
        # right pines; low enough to stay clear of the top bar on computers and phones
        y = my + lerp(0.06, 0.0, p) * H
        lay = sleigh_layer(sw, math.sin(k * 0.35) * 1.2)
        full = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        full.alpha_composite(lay, (int(x - lay.width / 2), int(y - lay.height / 2)))
        r, g, b_, al = full.split()
        al = ImageChops.multiply(al, view(skymask, s, cx, cy))
        img.alpha_composite(Image.merge('RGBA', (r, g, b_, al)))
    emit(img.convert('RGB'))

# 4. walk on: dissolve from the sky into the cabin clearing, both layers moving forward
for k in range(36):
    t = (k + 1) / 37
    a = view(sky, lerp(1.12, 1.4, ease(t)), 0.5, lerp(0.47, 0.6, ease(t)))
    b = view(cabin, lerp(1.0, 1.06, t), 0.5, 0.5)
    emit(Image.blend(a, b, ease(t)))

# 5. the cabin, Santa's sleigh parked at the right corner: slow push toward the door
#    end pose matches original frame 71 (s 2.31, centre 0.5134, 0.5774)
PUSH = 180
for k in range(PUSH):
    t = k / (PUSH - 1)
    e = ease(t)
    s = math.exp(lerp(math.log(1.06), math.log(2.31), e))
    emit(view(cabin, s, lerp(0.5, 0.5134, e), lerp(0.5, 0.5774, e)))

# 6. dissolve into the original door shot while both keep pushing (original measured: 1.0 -> 1.48 over 21 frames)
for j in range(22):
    t = j / 21
    rel = math.exp(math.log(1.48) * t)
    rx = lerp(0.5, 0.4933, t); ry = lerp(0.5, 0.5333, t)
    s = 2.31 * rel
    cx = 0.5134 + (rx - 0.5) / 2.31; cy = 0.5774 + (ry - 0.5) / 2.31
    a = view(cabin, s, cx, cy)
    emit(Image.blend(a, fb(j), ease(t)))

# 7. original: through the door into the warm room (seg/b 22..)
END = len(segB)
for j in range(22, END - 24): emit(fb(j))

# 8. dissolve into the wider room (matched at s 1.31, centre 0.6046, 0.4246), then pull back to show the presents
for j in range(END - 24, END):
    t = (j - (END - 24)) / 23
    emit(Image.blend(fb(j), view(room, 1.31, 0.6046, 0.4246), ease(t)))
PULL = 96
for k in range(PULL):
    t = ease_out(k / (PULL - 1))
    emit(view(room, lerp(1.31, 1.0, t), lerp(0.6046, 0.5, t), lerp(0.4246, 0.5, t)))
# 9. a short hold so the scroll can rest on the room
for k in range(24): emit(view(room, 1.0, 0.5, 0.5))
print('frames', n)
