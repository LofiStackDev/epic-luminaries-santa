"""
Sharpen the soft stretches of the film (the original AI clip, upscaled from 480p) so they match the
sharp stills around them: frames 1-48 (forest), 453-600 (door, inside). The dissolves into and out of
them ramp the amount, so no step shows. One unsharp-mask pass (radius 2, 140%, threshold 2): the
same on every frame, so nothing shimmers when scrubbed. Works in place on seg/out (compose.py and
sky.py can render the originals again).
"""
import math
from PIL import Image, ImageFilter
def ease(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
FULL = 140
def amount(n):
    if 1 <= n <= 48: return FULL
    if 49 <= n <= 96: return FULL * (1 - ease((n - 49 + 1) / 49))   # forest dissolving into the sky still
    if 453 <= n <= 474: return FULL * ease((n - 453) / 21)          # cabin dissolving into the door shot
    if 475 <= n <= 576: return FULL
    if 577 <= n <= 600: return FULL * (1 - ease((n - 577) / 23))    # inside dissolving into the wide room
    return 0
done = 0
for n in range(1, 721):
    a = round(amount(n))
    if a < 8: continue
    p = f'seg/out/f_{n:04d}.png'
    Image.open(p).convert('RGB').filter(ImageFilter.UnsharpMask(radius=2, percent=a, threshold=2)).save(p, compress_level=1)
    done += 1
print('sharpened', done, 'frames')
