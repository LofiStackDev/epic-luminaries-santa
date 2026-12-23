// The film as still pictures, for iPhones: Safari decodes pictures quickly and reliably, but turning
// decoded video frames into drawable pictures is slow there (WebKit bugs 234920 and 260460), which
// showed as the film sticking and frames overlapping while the page scrolled. Apple's own product pages
// animate on scroll this way: one still per step, drawn to a canvas.
//
// - 360 stills (every second frame of the film), fetched in an order that gives the whole walk early:
//   every 8th still first, then every 4th, every 2nd, then the rest. Stills near the playhead go first.
// - JPEG, which phones decode in hardware (several times faster than WebP here). Fetched stills are kept
//   compressed (about 10 MB in all). Those near the playhead are decoded to
//   ImageBitmaps, off the page's thread, and the rest are let go again.
// - Each screen refresh draws the nearest decoded still, whole: never two blended together.

export type FrameFilm = {
  show(frame: number): void; // the wanted place, in frames of the film
  shown(): number;
  resize(w: number, h: number): void;
  hold(on: boolean): void;
  /** Screen refreshes while the film moved, and those whose still wasn't decoded yet. */
  late(): [number, number];
  dispose(): void;
};

const KEEP = 10; // stills kept decoded on each side of the playhead
const FETCHES = 6; // downloads at once
const DECODES = 3; // decodes at once

export function createFrameFilm(
  canvas: HTMLCanvasElement,
  o: { url: (i: number) => string; count: number; step: number; onDrawn?: (at: number) => void },
): FrameFilm {
  const ctx = canvas.getContext("2d")!;
  const blobs: (Blob | undefined)[] = new Array(o.count);
  const bitmaps = new Map<number, ImageBitmap>();
  const loading = new Set<number>();
  const decoding = new Set<number>();
  const retryAt = new Map<number, number>(); // a failed download waits before trying again
  const gone = new AbortController();
  let target = 0; // in stills, fractional
  let drawn = -1;
  let held = false;
  let dead = false;
  let moving = 0;
  let late = 0;

  // the whole walk early: every 8th still, then every 4th, every 2nd, then the rest
  const order: number[] = [];
  const queued = new Set<number>();
  for (const stride of [8, 4, 2, 1]) {
    for (let i = 0; i < o.count; i += stride) {
      if (queued.has(i)) continue;
      queued.add(i);
      order.push(i);
    }
  }
  const fetchable = (i: number) =>
    i >= 0 && i < o.count && !blobs[i] && !loading.has(i) && (retryAt.get(i) ?? 0) <= performance.now();
  // the coarse set (every 8th still, about 0.9 MB) first, so every part of the walk has a picture
  // early; then the stills around the playhead; then the rest, coarse to fine
  const coarse = order.slice(0, Math.ceil(o.count / 8));
  const nextToFetch = () => {
    const first = coarse.find(fetchable);
    if (first !== undefined && coarse.filter((i) => loading.has(i)).length < FETCHES - 2) return first;
    const t = Math.round(target);
    for (let d = 0; d <= KEEP; d++) for (const i of [t + d, t - d]) if (fetchable(i)) return i;
    return order.find(fetchable);
  };

  function fetchMore() {
    while (!dead && !held && loading.size < FETCHES) {
      const i = nextToFetch();
      if (i === undefined) return;
      loading.add(i);
      fetch(o.url(i), { signal: gone.signal })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(
          (b) => (blobs[i] = b),
          () => {
            retryAt.set(i, performance.now() + 2000);
            setTimeout(fetchMore, 2100);
          },
        )
        .finally(() => {
          loading.delete(i);
          if (dead) return;
          fetchMore();
          decodeMore();
        });
    }
  }

  function decodeMore() {
    const t = Math.round(target);
    for (const [i, bm] of bitmaps) {
      if (Math.abs(i - t) <= KEEP + 4) continue;
      bm.close();
      bitmaps.delete(i);
    }
    for (let d = 0; d <= KEEP && decoding.size < DECODES; d++) {
      for (const i of [t + d, t - d]) {
        if (decoding.size >= DECODES) break;
        if (i < 0 || i >= o.count || !blobs[i] || bitmaps.has(i) || decoding.has(i)) continue;
        decoding.add(i);
        createImageBitmap(blobs[i]!).then(
          (bm) => {
            decoding.delete(i);
            if (dead || Math.abs(i - Math.round(target)) > KEEP + 4) return bm.close();
            bitmaps.set(i, bm);
            draw();
            decodeMore();
          },
          () => decoding.delete(i),
        );
      }
    }
  }

  function draw() {
    if (!canvas.width) return;
    const want = Math.round(target);
    let i = want;
    if (!bitmaps.has(i)) {
      // not decoded yet: hold the nearest still there is
      let bd = Infinity;
      i = -1;
      for (const k of bitmaps.keys()) {
        const d = Math.abs(k - want);
        if (d < bd) [bd, i] = [d, k];
      }
      if (i < 0) return;
    }
    if (i === drawn) return;
    const bm = bitmaps.get(i)!;
    const s = Math.max(canvas.width / bm.width, canvas.height / bm.height);
    const dw = bm.width * s;
    const dh = bm.height * s;
    ctx.drawImage(bm, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    drawn = i;
    o.onDrawn?.(i * o.step);
  }

  fetchMore();

  return {
    show(frame) {
      const t = Math.max(0, Math.min(o.count - 1, frame / o.step));
      if (Math.abs(t - target) > 0.25) {
        moving++;
        if (!bitmaps.has(Math.round(t))) late++;
      }
      if (t !== target) {
        target = t;
        decodeMore();
        fetchMore();
      }
      draw();
    },
    shown: () => Math.max(0, drawn) * o.step,
    resize(w, h) {
      if (!w || !h || (canvas.width === w && canvas.height === h)) return;
      canvas.width = w;
      canvas.height = h;
      ctx.imageSmoothingQuality = "high";
      drawn = -1;
      draw();
    },
    hold(on) {
      held = on;
      if (!on) fetchMore();
    },
    late: () => [moving, late],
    dispose() {
      dead = true;
      gone.abort();
      for (const bm of bitmaps.values()) bm.close();
      bitmaps.clear();
    },
  };
}
