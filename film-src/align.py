import sys, numpy as np
from PIL import Image
def g(p, w=384):
    im = Image.open(p).convert('L'); return im
def crop_view(src, s, cx, cy, W=384, H=216):
    # view of src at zoom s centred on (cx,cy) in normalised coords, output WxH
    sw, sh = src.size
    vw, vh = sw / s, sh / s
    x0, y0 = cx * sw - vw / 2, cy * sh - vh / 2
    return np.asarray(src.transform((W, H), Image.AFFINE, (vw / W, 0, x0, 0, vh / H, y0), resample=Image.BILINEAR), np.float32)
def ncc(a, b):
    a = a - a.mean(); b = b - b.mean()
    return float((a * b).sum() / (np.sqrt((a * a).sum() * (b * b).sum()) + 1e-6))
src = g(sys.argv[1]).resize((1344, 756))
tgt = np.asarray(g(sys.argv[2]).resize((384, 216)), np.float32)
best = (-2, None)
for s in np.arange(1.0, float(sys.argv[3]) if len(sys.argv) > 3 else 3.0, 0.05):
    half_w, half_h = 0.5 / s, 0.5 / s
    for cx in np.arange(half_w, 1 - half_w + 1e-6, 0.02):
        for cy in np.arange(half_h, 1 - half_h + 1e-6, 0.02):
            v = ncc(crop_view(src, s, cx, cy), tgt)
            if v > best[0]: best = (v, (s, cx, cy))
v, (s, cx, cy) = best
# refine
for s2 in np.arange(s - 0.05, s + 0.051, 0.01):
    for cx2 in np.arange(cx - 0.02, cx + 0.021, 0.004):
        for cy2 in np.arange(cy - 0.02, cy + 0.021, 0.004):
            if cx2 - 0.5 / s2 < 0 or cx2 + 0.5 / s2 > 1 or cy2 - 0.5 / s2 < 0 or cy2 + 0.5 / s2 > 1: continue
            vv = ncc(crop_view(src, s2, cx2, cy2), tgt)
            if vv > best[0]: best = (vv, (s2, cx2, cy2))
print(round(best[0], 3), [round(x, 4) for x in best[1]])
