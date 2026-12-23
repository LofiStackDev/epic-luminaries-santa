"""
Phone cut of the Christmas film: a tall frame (864x1872, about 9:19.5 like modern phones) in which
the 16:9 film sits zoomed out, showing VIS of its width, and a soft, blurred, darker extension of the
same picture fills above and below, feathered so the join can't be seen. Because the frame is as
tall as a phone screen, the browser's cover-fit trims only the blurred bands on shorter phones,
never the sides of the film.
usage: python phone_cut.py SRC_DIR OUT_DIR 0.56 0.47      (SRC_DIR: the film as 1920x1080 frames f_0001.png...)
then:  ffmpeg -framerate 36 -i OUT_DIR/f_%04d.jpg -vf scale=720:1560:flags=lanczos -c:v libx264 -profile:v high -preset slow
         -crf 28 -g 12 -bf 0 -sc_threshold 0 -x264-params open-gop=0:aq-mode=3 -pix_fmt yuv420p -an -movflags +faststart cabin-phone.mp4
       ffmpeg -i cabin-phone.mp4 -c copy -movflags frag_keyframe+empty_moov+default_base_moof cabin-phone-frag.mp4
       (720x1560 is what the site uses: 4.9 MB, and on a phone screen it looks the same as 864x1872 at 14 MB.)
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

PW, PH = 864, 1872
FEATHER = 150
# horizontal centre of the window through the film, by frame (1-based), eased between keys
KEYS = [(1, 0.5), (60, 0.5), (130, 0.47), (200, 0.52), (330, 0.53), (470, 0.53), (520, 0.5), (720, 0.5)]

def centre(n):
    for (a, ca), (b, cb) in zip(KEYS, KEYS[1:]):
        if a <= n <= b:
            t = (n - a) / (b - a); t = t * t * (3 - 2 * t)
            return ca + (cb - ca) * t
    return 0.5

def make(src, vis, cy, n):
    fg_w = int(round(PW / vis)); fg_h = int(round(fg_w * 9 / 16))
    # background: the same frame covering the whole tall frame, heavily blurred and darkened
    bw = int(PH * 16 / 9)
    small = src.resize((bw // 10, PH // 10), Image.BILINEAR).filter(ImageFilter.GaussianBlur(6))
    bg = small.resize((bw, PH), Image.BICUBIC)
    x0 = int((bw - PW) * centre(n))
    bg = bg.crop((x0, 0, x0 + PW, PH)).point(lambda v: int(v * 0.55))
    # foreground: the film, zoomed out, cut to the frame width around the shot's centre
    fg = src.resize((fg_w, fg_h), Image.LANCZOS)
    fx = int((fg_w - PW) * centre(n))
    fg = fg.crop((fx, 0, fx + PW, fg_h))
    ramp = np.ones(fg_h, np.float32)
    f = np.linspace(0, 1, FEATHER, dtype=np.float32); f = f * f * (3 - 2 * f)
    ramp[:FEATHER] = f; ramp[-FEATHER:] = f[::-1]
    mask = Image.fromarray((np.repeat(ramp[:, None], PW, 1) * 255).astype(np.uint8))
    bg.paste(fg, (0, int(PH * cy - fg_h / 2)), mask)
    return bg

if __name__ == '__main__':
    src_dir, out_dir, vis, cy = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
    os.makedirs(out_dir, exist_ok=True)
    frames = [int(a) for a in sys.argv[5:]] or range(1, len(os.listdir(src_dir)) + 1)
    for n in frames:
        make(Image.open(f'{src_dir}/f_{n:04d}.png').convert('RGB'), vis, cy, n).save(f'{out_dir}/f_{n:04d}.jpg', quality=96, subsampling=0)
    print('portrait frames', len(frames))
