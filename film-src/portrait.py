"""
Portrait (phone) cut of the version-3 film, from seg/out (1920x1080).
A phone screen would otherwise crop the 16:9 film to about a quarter of its width. Here the film
sits a little zoomed out in a 720x1280 frame, and the space above and below is filled with a soft,
blurred, darker extension of the same frame, feathered so the join can't be seen. The crop follows
what matters in each shot (the moon and sleigh, the parked sleigh by the cabin, the tree).
usage: python portrait.py [frame ...]   (no arguments renders every frame to seg/portrait)
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

PW, PH = 720, 1280
FG_H = int(PH * 0.70)  # the film's height in the portrait frame
FG_W = int(FG_H * 16 / 9)
FG_CY = 0.46  # its centre, a little above the middle (the copy sits low on the screen)
FEATHER = 130
SRC, OUT = 'seg/out', 'seg/portrait'

# horizontal centre of the crop through the film (frame number, centre 0..1), eased between keys
KEYS = [(1, 0.5), (96, 0.5), (236, 0.47), (300, 0.6), (400, 0.56), (480, 0.52), (540, 0.5), (720, 0.5)]
def centre(n):
    for (a, ca), (b, cb) in zip(KEYS, KEYS[1:]):
        if a <= n <= b:
            t = (n - a) / (b - a); t = t * t * (3 - 2 * t)
            return ca + (cb - ca) * t
    return 0.5

# feather mask: opaque film, fading into the blurred extension at its top and bottom
ramp = np.ones(FG_H, np.float32)
f = np.linspace(0, 1, FEATHER, dtype=np.float32); f = f * f * (3 - 2 * f)
ramp[:FEATHER] = f; ramp[-FEATHER:] = f[::-1]
MASK = Image.fromarray((np.repeat(ramp[:, None], PW, 1) * 255).astype(np.uint8))

def portrait(n):
    src = Image.open(f'{SRC}/f_{n:04d}.png').convert('RGB')
    # background: the same frame covering the portrait, blurred (at low resolution) and darkened
    bw = int(PH * 16 / 9)
    small = src.resize((bw // 8, PH // 8), Image.BILINEAR).filter(ImageFilter.GaussianBlur(5))
    bg = small.resize((bw, PH), Image.BICUBIC)
    x0 = int((bw - PW) * centre(n))
    bg = bg.crop((x0, 0, x0 + PW, PH)).point(lambda v: int(v * 0.62))
    # foreground: the film, zoomed out, cropped to the portrait width around the shot's centre
    fg = src.resize((FG_W, FG_H), Image.LANCZOS)
    fx = int((FG_W - PW) * centre(n))
    fg = fg.crop((fx, 0, fx + PW, FG_H))
    y0 = int(PH * FG_CY - FG_H / 2)
    bg.paste(fg, (0, y0), MASK)
    return bg

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    frames = [int(a) for a in sys.argv[1:]] or range(1, len(os.listdir(SRC)) + 1)
    for n in frames:
        portrait(n).save(f'{OUT}/f_{n:04d}.png', compress_level=1)
    print('portrait frames', len(frames))
