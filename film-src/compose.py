"""
Compose the version-3 entrance film from:
  - seg/a: original branches -> moon (Real-ESRGAN, motion-interpolated to 36 fps)
  - gem/up-sky.png: Gemini edit, clear sky (Santa's sleigh is animated across the moon here)
  - gem/up4-cabin.png: Gemini edit, cabin with Santa's sleigh parked at the right corner
  - seg/b: original door -> inside (Real-ESRGAN, 36 fps)
  - gem/up-room.png: Gemini edit, wider room, highlighted tree, lots of presents
Every join is a dissolve while the camera keeps moving, so the motion never stops or jumps.
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageFilter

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
sky = load('gem/up-sky.png')
cabin = load('gem/up4-cabin.png')
room = load('gem/up-room.png')
segA = sorted(os.listdir('seg/a')); segB = sorted(os.listdir('seg/b'))
fa = lambda i: load(f'seg/a/{segA[i]}').resize((W, H), Image.LANCZOS)
fb = lambda i: load(f'seg/b/{segB[i]}').resize((W, H), Image.LANCZOS)

# Santa's sleigh sprite: dark silhouette with a faint warm glow so it reads against the night sky
spr = Image.open('gem/sleigh.png').convert('RGBA')
def sleigh_layer(width_px):
    h = int(spr.height * width_px / spr.width)
    s = spr.resize((int(width_px), h), Image.LANCZOS)
    a = s.split()[3]
    glow = Image.new('RGBA', (s.width + 40, s.height + 40), (0, 0, 0, 0))
    ga = Image.new('L', glow.size, 0); ga.paste(a, (20, 20)); ga = ga.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.55))
    glow = Image.merge('RGBA', (Image.new('L', glow.size, 255), Image.new('L', glow.size, 214), Image.new('L', glow.size, 140), ga))
    glow.alpha_composite(s, (20, 20))
    return glow

frames = []
n = 0
def emit(img):
    global n
    n += 1
    img.save(f'{OUT}/f_{n:04d}.png', compress_level=1)

# 1. original: branches part, the moon appears (seg/a 0..65)
for i in range(0, 66): emit(fa(i))

# 2. dissolve into the clear-sky still while the camera keeps drifting forward
for k in range(18):
    t = (k + 1) / 19
    a = fa(min(66 + k // 2, len(segA) - 1))
    b = view(sky, lerp(1.0, 1.02, t), 0.5, 0.5)
    emit(Image.blend(a, b, ease(t)))

# 3. clear sky: slow push, Santa's sleigh flies across the moon (moon centre in the still ~ (0.415, 0.145))
HOLD = 140
moon = (0.415, 0.145)
for k in range(HOLD):
    t = k / (HOLD - 1)
    s = lerp(1.02, 1.12, ease(t)); cx, cy = 0.5, lerp(0.5, 0.47, ease(t))
    img = view(sky, s, cx, cy).convert('RGBA')
    # moon position on screen
    mx = ((moon[0] - cx) * s + 0.5) * W; my = ((moon[1] - cy) * s + 0.5) * H
    p = (t - 0.12) / 0.78  # flight window
    if 0 <= p <= 1:
        sw = W * 0.26
        x = lerp(-0.25 * W, 1.12 * W, p)
        y = my + (x - mx) ** 2 / (W * 4.5) - H * 0.02  # gentle arc, crossing the moon
        lay = sleigh_layer(sw)
        img.alpha_composite(lay, (int(x - lay.width / 2), int(y - lay.height / 2)))
        # a fading trail of gold sparkle behind the sleigh
        dots = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dp = dots.load()
        rng = np.random.default_rng(k)
        for d in range(40):
            dx = x - sw * 0.5 - d * 9 - rng.uniform(0, 6); dy = y + sw * 0.04 + rng.uniform(-10, 10) + (dx - mx) * 0
            al = int(220 * (1 - d / 40) * rng.uniform(0.4, 1))
            if 0 <= dx < W - 2 and 0 <= dy < H - 2:
                for ox in range(2):
                    for oy in range(2): dp[int(dx) + ox, int(dy) + oy] = (255, 214, 140, al)
        img.alpha_composite(dots.filter(ImageFilter.GaussianBlur(0.8)))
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
