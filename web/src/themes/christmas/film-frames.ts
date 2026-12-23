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
// - A new still dissolves in over a few screen refreshes (each draws it at 40% over the last picture,
//   the last one in full), so steps between stills read as motion; at rest it is always one clean still.

export type FrameFilm = {
  show(frame: number): void; // the wanted place, in frames of the film
  shown(): number;
  resize(w: number, h: number): void;
  hold(on: boolean): void;
  /** Screen refreshes while the film moved, and those whose still wasn't decoded yet. */
  late(): [number, number];
  dispose(): void;
};

const AHEAD = 14; // stills kept decoded ahead of the playhead, in the direction it moves
const BEHIND = 4; // and behind it
const DISSOLVE = 4; // screen refreshes a new still takes to come in (the last one draws it in full)
const DISSOLVE_ALPHA = 0.4;
const FETCHES = 6; // downloads at once
const DECODES = 4; // decodes at once (several at once decode faster in Safari)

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
  let dir = 1; // the way the playhead last moved
  // the stills worth having now: ahead of the playhead first, nearest first, then a few behind
  const near = () => {
    const t = Math.round(target);
    const list: number[] = [];
    for (let d = 0; d <= AHEAD; d++) list.push(t + dir * d);
    for (let d = 1; d <= BEHIND; d++) list.push(t - dir * d);
    return list.filter((i) => i >= 0 && i < o.count);
  };
  const kept = (i: number) => {
    const d = (i - Math.round(target)) * dir;
    return d >= -BEHIND - 2 && d <= AHEAD + 2;
  };
  let drawn = -1;
  let dissolving = 0; // refreshes left in the dissolve to the still last chosen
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
    return near().find(fetchable) ?? order.find(fetchable);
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
    for (const [i, bm] of bitmaps) {
      if (kept(i)) continue;
      bm.close();
      bitmaps.delete(i);
    }
    for (const i of near()) {
      if (decoding.size >= DECODES) break;
      if (!blobs[i] || bitmaps.has(i) || decoding.has(i)) continue;
      decoding.add(i);
      createImageBitmap(blobs[i]!).then(
        (bm) => {
          decoding.delete(i);
          if (dead || !kept(i)) return bm.close();
          bitmaps.set(i, bm);
          draw();
          decodeMore();
        },
        () => decoding.delete(i),
      );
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
    if (i !== drawn) {
      // a new still: dissolve to it, unless nothing is on the canvas yet
      dissolving = drawn < 0 ? 1 : DISSOLVE;
      drawn = i;
      o.onDrawn?.(i * o.step);
    }
    if (!dissolving) return;
    const bm = bitmaps.get(i)!;
    const s = Math.max(canvas.width / bm.width, canvas.height / bm.height);
    const dw = bm.width * s;
    const dh = bm.height * s;
    ctx.globalAlpha = dissolving > 1 ? DISSOLVE_ALPHA : 1;
    ctx.drawImage(bm, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    ctx.globalAlpha = 1;
    dissolving--;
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
        if (Math.abs(t - target) > 0.01) dir = t > target ? 1 : -1;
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
