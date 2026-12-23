import { createFile, DataStream, Endianness, MP4BoxBuffer } from "mp4box";
import type { FilmDownload } from "./film-download";

// Frame-accurate playback of the film: WebCodecs decodes it and draws each frame to a <canvas>, so
// every screen refresh shows exactly the frame for the scroll position. A <video> has to seek for
// each new place and manages about 30 seeks a second, which shows as lag and stepping, worst on phones.
//
// It runs in a worker (film-worker.ts) drawing to an OffscreenCanvas where the browser allows, so the
// download, demuxing, decoding and the copy of each frame (slow on iPhones) never hold up the page;
// otherwise on the page itself. This file uses nothing from the page, so it works in both places.
//
// - The fragmented MP4 streams in and is split into frames with mp4box.js as it downloads.
// - GOPs (a keyframe and the frames after it) around the playhead stay decoded within a memory
//   budget: more ahead in the scroll direction, one behind.
// - The decoder is fed continuously and only flushed when idle; a jump drops the queued work.
// - Each decoded frame is copied out to an ImageBitmap and the decoder's own frame is released at
//   once, because hardware decoders stop when their small output pool is held.
// - On slow scrolls the next frame is blended in by the fractional position, so the picture glides.
// Anything that fails calls `onFail`, and film.ts falls back to the <video> path.

type Img = VideoFrame | ImageBitmap;

export type CodecFilm = {
  ready: Promise<void>; // the first frames are decoded and drawn
  loaded: Promise<void>; // the whole file has arrived
  frames: () => number; // frames downloaded so far
  shown: () => number; // the frame position last drawn (QA)
  late: () => [number, number]; // screen refreshes while moving, and those without the wanted frame decoded
  show: (frame: number) => void; // call every screen frame with the wanted position (fractional)
  resize: (w: number, h: number) => void; // the canvas size in real pixels
  dispose: () => void;
};

/** The canvas size for an element: the screen's real pixels, capped (1.5x on phones: in a moving
 * picture the extra detail can't be seen, and it is a third fewer pixels to draw). */
export function pixelSize(el: HTMLElement): [number, number] {
  const dpr = Math.min(window.devicePixelRatio || 1, window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2);
  let w = Math.round(el.clientWidth * dpr);
  let h = Math.round(el.clientHeight * dpr);
  const cap = Math.sqrt(4.2e6 / Math.max(1, w * h)); // at most ~4.2 Mpx of canvas
  if (cap < 1) {
    w = Math.round(w * cap);
    h = Math.round(h * cap);
  }
  return [w, h];
}

export async function codecSupported(codec: string, codedWidth: number, codedHeight: number) {
  if (!("VideoDecoder" in globalThis) || !("EncodedVideoChunk" in globalThis)) return false; // page or worker
  try {
    const r = await VideoDecoder.isConfigSupported({ codec, codedWidth, codedHeight });
    return r.supported === true;
  } catch {
    return false;
  }
}

export function createCodecFilm(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  file: FilmDownload,
  o: {
    fps: number;
    budgetBytes: number;
    onFail: (why: unknown) => void;
    /** Called after each draw with the frame position drawn (QA). */
    onDrawn?: (at: number) => void;
    qa?: boolean;
  },
): CodecFilm {
  // transparent until the first frame, so the poster behind it (CSS background) shows meanwhile
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  ctx.imageSmoothingQuality = "high";
  const US = 1e6 / o.fps; // chunk timestamps in microseconds, recovered as frame indices
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const keys: number[] = []; // chunk indices of the keyframes, in order
  let finished = false;
  let vw = 0;
  let vh = 0;
  let decoder: VideoDecoder | null = null;
  let config: VideoDecoderConfig | null = null;
  const cache = new Map<number, Img>();
  let keepFrames = false; // fallback: keep VideoFrames (no ImageBitmap support)
  let busy = false;
  let dead = false;
  let target = 0;
  let dir = 1;
  let speed = 0; // frames moved since the last refresh
  let drawn = "";
  let shownAt = 0;
  let moving = 0;
  let late = 0;
  let resolveReady!: () => void;
  let resolveLoaded!: () => void;
  const readyP = new Promise<void>((r) => (resolveReady = r));
  const loadedP = new Promise<void>((r) => (resolveLoaded = r));
  // the size frames are kept at: the film's own size (copying without a resize is twice as fast),
  // unless this screen shows it at under 60%, then as drawn
  const keepSize = () => {
    const s = Math.min(1, Math.max(canvas.width / vw, canvas.height / vh) || 1);
    return s >= 0.6 ? [vw, vh] : [Math.max(2, Math.round(vw * s)), Math.max(2, Math.round(vh * s))];
  };
  // how many GOPs fit the memory budget (ImageBitmaps are 4 bytes a pixel)
  const budgetGops = () => {
    const [w, h] = keepSize();
    const perFrame = keepFrames ? vw * vh * 1.5 : w * h * 4;
    return keepFrames ? 2 : Math.max(3, Math.floor(o.budgetBytes / (perFrame || 8e6) / Math.max(1, keys[1] ?? 6)));
  };

  const fail = (why: unknown) => {
    if (dead) return;
    dispose();
    o.onFail(why);
  };

  // ---------- canvas size (set by the page), redrawn after any change ----------
  const resize = (w: number, h: number) => {
    if (w && h && (canvas.width !== w || canvas.height !== h)) {
      canvas.width = w;
      canvas.height = h;
      ctx.imageSmoothingQuality = "high";
      drawn = "";
      draw();
    }
  };

  // ---------- demux ----------
  const mp4 = createFile();
  mp4.onError = (_m: string, e: string) => fail(e);
  mp4.onReady = (info) => {
    const t = info.videoTracks[0];
    if (!t) return fail("no video track");
    vw = t.video?.width ?? t.track_width;
    vh = t.video?.height ?? t.track_height;
    config = { codec: t.codec, codedWidth: vw, codedHeight: vh, description: avcc(t.id), optimizeForLatency: true };
    decoder = new VideoDecoder({ output: onFrame, error: fail });
    decoder.configure(config);
    mp4.setExtractionOptions(t.id, null, { nbSamples: 48 });
    mp4.start();
    drawn = "";
    draw();
  };
  mp4.onSamples = (id, _u, samples) => {
    for (const s of samples) {
      if (s.is_sync) keys.push(chunks.length);
      chunks.push(s.data!);
    }
    mp4.releaseUsedSamples(id, samples[samples.length - 1].number + 1);
    pump();
  };
  function avcc(id: number) {
    for (const e of mp4.getTrackById(id).mdia.minf.stbl.stsd.entries) {
      const box = (e as unknown as { avcC?: { write: (s: DataStream) => void } }).avcC;
      if (box) {
        const s = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
        box.write(s);
        return new Uint8Array(s.buffer, 8); // without the box header
      }
    }
    return undefined;
  }
  (async () => {
    let at = 0;
    for (;;) {
      const { done, value } = await file.read();
      if (dead) return;
      if (done) break;
      const ab = value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
      mp4.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, at));
      at += value.byteLength;
    }
    mp4.flush();
    finished = true;
    resolveLoaded();
    pump();
  })().catch(fail);

  // ---------- decode ----------
  const gopOf = (i: number) => {
    let lo = 0;
    let hi = keys.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (keys[m] <= i) lo = m;
      else hi = m - 1;
    }
    return lo;
  };
  // [first, end) of a GOP, or null while it hasn't fully downloaded
  const range = (g: number): [number, number] | null => {
    const end = keys[g + 1] ?? (finished ? chunks.length : -1);
    return end < 0 ? null : [keys[g], end];
  };
  const wanted = () => {
    if (!keys.length) return [];
    const g0 = gopOf(Math.min(Math.round(target), chunks.length - 1));
    const list = [g0];
    const ahead = budgetGops() - 2;
    for (let k = 1; k <= ahead; k++) list.push(g0 + dir * k);
    list.push(g0 - dir);
    return list.filter((g) => g >= 0 && g < keys.length);
  };
  const evict = (keep: number[]) => {
    for (const g of [...fed]) {
      if (keep.includes(g)) continue;
      const r = range(g);
      if (r) for (let i = r[0]; i < r[1]; i++) drop(i);
      fed.delete(g);
    }
  };
  const drop = (i: number) => {
    cache.get(i)?.close();
    cache.delete(i);
  };

  // The decoder is fed continuously: each GOP starts with a keyframe, so GOPs can follow each other in
  // any order without a flush. It is only flushed (drained) when nothing is left to decode, so the
  // last frames come out; waiting on a flush between GOPs would leave it idle.
  const fed = new Set<number>(); // GOPs given to the decoder since the last eviction of them
  let pending = false; // fed since the last flush
  async function pump() {
    if (busy || dead || !decoder) return;
    busy = true;
    try {
      for (;;) {
        if (dead) break;
        const want = wanted();
        evict(want);
        const g = want.find((x) => !fed.has(x) && range(x));
        if (g === undefined) {
          if (pending) {
            pending = false;
            await drain();
            continue;
          }
          break;
        }
        // the scroll jumped past what is queued: drop the queue (it would only decode frames
        // nobody will see) and start at the new position
        if (g === want[0] && decoder.decodeQueueSize > 2) restart();
        const [a, b] = range(g)!;
        const t0 = performance.now();
        for (let i = a; i < b; i++) {
          decoder.decode(
            new EncodedVideoChunk({ type: i === a ? "key" : "delta", timestamp: Math.round(i * US), data: chunks[i] }),
          );
        }
        fed.add(g);
        pending = true;
        stats.frames += b - a;
        // keep a short queue: enough to keep the decoder busy, short enough to follow the scroll
        const since = performance.now();
        while (decoder.decodeQueueSize > 8 && !dead) {
          await Promise.race([new Promise((r) => decoder!.addEventListener("dequeue", r, { once: true })), sleep(250)]);
          if (performance.now() - since > 4000) throw new Error("decoder stalled");
        }
        stats.ms += performance.now() - t0;
      }
    } catch (e) {
      fail(e);
    }
    busy = false;
  }

  function restart() {
    decoder!.reset();
    decoder!.configure(config!);
    pending = false;
    // GOPs that didn't finish decoding are decoded again when wanted
    for (const g of [...fed]) {
      const r = range(g);
      let whole = !!r;
      if (r) for (let i = r[0]; i < r[1] && whole; i++) whole = cache.has(i);
      if (!whole) fed.delete(g);
    }
    stats.restarts++;
  }

  async function drain() {
    if (!(await within(decoder!.flush(), 5000))) throw new Error("decoder stalled");
  }
  const stats = { frames: 0, ms: 0, keepFrames: false, restarts: 0 }; // decode speed, for ?filmqa
  if (o.qa) (globalThis as unknown as { __codecStats: typeof stats }).__codecStats = stats;
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const within = (p: Promise<unknown>, ms: number) =>
    Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

  function onFrame(f: VideoFrame) {
    const i = Math.round(f.timestamp / US);
    if (dead || cache.has(i) || !fed.has(gopOf(i))) return f.close();
    resolveReady(); // the first decoded frame, wherever the page opened
    if (keepFrames) {
      cache.set(i, f);
      return arrived();
    }
    const [w, h] = keepSize();
    createImageBitmap(f, w === vw ? {} : { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" }).then(
      (bm) => {
        f.close();
        if (dead || cache.has(i) || !fed.has(gopOf(i))) return bm.close();
        cache.set(i, bm);
        arrived();
      },
      () => {
        // no ImageBitmap from a VideoFrame here: keep the frames themselves (a small window)
        keepFrames = stats.keepFrames = true;
        if (dead || cache.has(i)) return f.close();
        cache.set(i, f);
        arrived();
      },
    );
  }
  const arrived = () => {
    drawn = "";
    draw();
  };

  // ---------- draw ----------
  function draw() {
    if (!vw || !canvas.width) return;
    const i0 = Math.floor(target);
    const fr = target - i0;
    let a = cache.get(i0);
    let ia = i0;
    // blend in the next frame only when moving slowly (under a frame per refresh): fast moves already
    // change the picture every refresh, and the second draw costs fill rate
    let b = fr > 0.03 && speed < 1 ? cache.get(i0 + 1) : undefined;
    if (!a) {
      // not decoded yet: hold the nearest frame we have
      let best = -1;
      let bd = Infinity;
      for (const k of cache.keys()) {
        const d = Math.abs(k - target);
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      if (best < 0) return;
      a = cache.get(best)!;
      ia = best;
      b = undefined;
    }
    const key = `${ia}|${b ? Math.round(fr * 24) : 0}|${canvas.width}x${canvas.height}`;
    if (key === drawn) return;
    drawn = key;
    shownAt = ia + (b ? fr : 0);
    const s = Math.max(canvas.width / vw, canvas.height / vh);
    const dw = vw * s;
    const dh = vh * s;
    const x = (canvas.width - dw) / 2;
    const y = (canvas.height - dh) / 2;
    ctx.globalAlpha = 1;
    ctx.drawImage(a, x, y, dw, dh);
    if (b) {
      ctx.globalAlpha = Math.round(fr * 24) / 24;
      ctx.drawImage(b, x, y, dw, dh);
      ctx.globalAlpha = 1;
    }
    o.onDrawn?.(shownAt);
  }

  function show(frame: number) {
    if (dead) return;
    const t = Math.max(0, Math.min(frame, Math.max(0, chunks.length - 1)));
    speed = Math.abs(t - target);
    if (speed > 0.5) {
      // a screen refresh while the film moves: is the frame it wants decoded?
      moving++;
      if (!cache.has(Math.floor(t))) late++;
    }
    if (t !== target) {
      if (Math.abs(t - target) > 0.01) dir = t > target ? 1 : -1;
      target = t;
      pump();
    }
    draw();
  }

  function dispose() {
    dead = true;
    file.stop();
    for (const img of cache.values()) img.close();
    cache.clear();
    try {
      if (decoder && decoder.state !== "closed") decoder.close();
    } catch {
      /* already closed */
    }
  }

  return {
    ready: readyP,
    loaded: loadedP,
    frames: () => chunks.length,
    shown: () => shownAt,
    late: () => [moving, late],
    show,
    resize,
    dispose,
  };
}
