import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { downloadFilm, type FilmDownload } from "./film-download";
import type { FromWorker, ToWorker } from "./film-worker";

// The walk from the forest to the cabin: one 20-second video that scrolling moves
// back and forth. ScrollTrigger turns the scroll position into a place in the
// film, Lenis smooths the mouse wheel, and both run on GSAP's clock, so scroll and
// picture stay in step. Phones and tablets scroll natively (see below).
//
//
// Where WebCodecs is available (film-codec.ts) the film is decoded and drawn to a
// canvas, frame-accurately, so every screen refresh shows the frame for the scroll
// position: from a worker where the browser allows (film-worker.ts), else on the page. Otherwise a <video> plays it: the fragmented file streams in while it
// downloads, so the opening can be scrolled after the first few hundred KB, and a
// visitor who scrolls past what has arrived sees the film wait there and then catch
// up. Browsers without MediaSource fetch the plain file whole.

gsap.registerPlugin(ScrollTrigger);

const DIR = "/themes/christmas/film";
const FPS = 36;
const FRAMES = 720;
const DURATION = FRAMES / FPS;
const STILLS = 360; // seq/f000.jpg ... f359.jpg, every second frame of the phone cut (JPEG: phones decode it in hardware)
const MAX_STEP = 8 / FPS; // the most the film moves in one screen frame while catching up
const CHUNK = 256 * 1024;

export type Film = {
  /** Move the film to a place (0 to 1) by itself. */
  playTo(place: number, ms: number): Promise<void>;
  /** Let scrolling move the film, or hold it. */
  setScrolling(on: boolean): void;
  /** Put the download on hold, so that something more urgent gets the connection. */
  holdDownload(on: boolean): void;
  dispose(): void;
};

type MediaSourceClass = typeof MediaSource;
/** The frame-accurate player, in a worker or on the page. */
type Player = { show(frame: number): void; shown(): number; dispose(): void };

/**
 * The cut for this screen. Phones and portrait tablets get a tall cut (720x1560, about the shape of
 * a phone screen) in which the film is zoomed out to show 56% of its width, with a soft blurred
 * extension above and below; cover-fit then trims only those bands, never the film's sides.
 */
function pickCut() {
  const { innerWidth: w, innerHeight: h } = window;
  // soft: the small copy shown first (film-progressive.ts)
  const phone = { soft: `${DIR}/cabin-phone-lo-frag.mp4` };
  const wide = { soft: `${DIR}/cabin-lo-frag.mp4` };
  if (w / h < 0.8) return { base: `${DIR}/cabin-phone`, avc: "avc1.640028", w: 720, h: 1560, ...phone };
  if (w < 760 || Math.min(w, h) < 600)
    return { base: `${DIR}/cabin-1280`, avc: "avc1.640020", w: 1280, h: 720, ...wide };
  // big or sharp screens (a 1920 monitor, a laptop at 2x) get the full-HD cut, so the film isn't stretched
  if (w * Math.min(window.devicePixelRatio || 1, 2) > 1650)
    return { base: `${DIR}/cabin-1920`, avc: "avc1.640032", w: 1920, h: 1080, ...wide };
  return { base: `${DIR}/cabin-1600`, avc: "avc1.640028", w: 1600, h: 900, ...wide };
}

/** ?hud: a small readout of how the film plays (which player, which copy, how often a frame is late). */
function startHud() {
  const el = document.createElement("div");
  el.id = "film-hud";
  el.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:99;padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.75);" +
    "color:#fff;font:12px/1.3 ui-monospace,monospace;pointer-events:none";
  document.body.append(el);
  let get = () => "starting";
  const id = setInterval(() => (el.textContent = get()), 500);
  return {
    set: (g: () => string) => (get = g),
    stop() {
      clearInterval(id);
      el.remove();
    },
  };
}
const share = ([moving, late]: [number, number]) => (moving ? `${Math.round((100 * late) / moving)}%` : "-");

export function createFilm(
  video: HTMLVideoElement,
  opts: { story: HTMLElement; end: HTMLElement; onInside: (inside: boolean) => void },
): Film {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cut = pickCut();
  const { base } = cut;
  const codec = `video/mp4; codecs="${cut.avc}"`;
  const gone = new AbortController();
  const { signal } = gone;
  let objectUrl = "";

  let file: Pick<FilmDownload, "hold" | "stop"> | null = null;
  let held = false;
  const download = () => {
    const d = downloadFilm(`${base}-frag.mp4`);
    d.hold(held);
    file = d;
    return d;
  };

  const head = { t: 0 }; // 0 to 1, where scrolling (or playTo) wants the film
  let loadedTo = 0; // seconds of film we can show
  let shown = 0; // seconds, the place last asked of the decoder
  let seeking = false;

  video.poster = `${base}.webp`;
  video.disableRemotePlayback = true; // Safari's ManagedMediaSource needs this

  // Every screen frame: move toward the wanted place, never past what has loaded,
  // and never ask for a frame before the last one is on screen.
  let codecFilm: Player | null = null;
  // Phones scroll natively, so a quick swipe jumps the scroll (and the film) many frames in one
  // refresh. There the film glides after the scroll (about 70 ms behind), playing the frames in between
  // instead of skipping them. Computers already have Lenis smoothing the wheel.
  const glide = window.matchMedia("(pointer: coarse)").matches;
  let view = 0;
  let lastTick = 0;
  const tick = () => {
    const now = performance.now();
    const dt = Math.min(64, now - lastTick || 16);
    lastTick = now;
    const gap = head.t - view;
    view = glide && !tween && Math.abs(gap) > 1e-4 ? view + gap * (1 - Math.exp(-dt / 70)) : head.t;
    if (codecFilm) return codecFilm.show(view * (FRAMES - 1));
    if (!loadedTo || seeking) return;
    const want = Math.min(view * DURATION, Math.max(0, loadedTo - 1 / FPS), DURATION - 0.02);
    const d = want - shown;
    if (Math.abs(d) < 1 / (FPS * 2.5)) return;
    shown += Math.max(-MAX_STEP, Math.min(MAX_STEP, d));
    seeking = true;
    video.currentTime = shown;
  };
  video.addEventListener("seeked", () => (seeking = false), { signal });

  const playWhole = (src: string) => {
    seeking = false;
    video.src = src;
    video.addEventListener("loadedmetadata", () => (loadedTo = DURATION), { once: true, signal });
  };

  const stream = async (source: MediaSource) => {
    const buffer = source.addSourceBuffer(codec);
    const append = (data: Uint8Array<ArrayBuffer>) =>
      new Promise<void>((resolve, reject) => {
        buffer.addEventListener("updateend", () => resolve(), { once: true });
        buffer.addEventListener("error", () => reject(new Error("film data")), { once: true });
        buffer.appendBuffer(data);
      });
    const film = download();
    let parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await film.read();
      if (value) {
        parts.push(value);
        size += value.length;
      }
      // Few, larger appends, but the opening is ready quickly.
      if (size && (done || size > CHUNK)) {
        const data = new Uint8Array(size);
        let at = 0;
        for (const p of parts) {
          data.set(p, at);
          at += p.length;
        }
        parts = [];
        size = 0;
        await append(data);
        if (signal.aborted) return;
        if (buffer.buffered.length) loadedTo = buffer.buffered.end(buffer.buffered.length - 1);
      }
      if (done) break;
    }
    if (source.readyState === "open") source.endOfStream();
  };

  const startVideo = () => {
    hud?.set(() => `video, ${loadedTo.toFixed(1)} of ${DURATION} s loaded`);
    const Source: MediaSourceClass | undefined =
      (window as unknown as { ManagedMediaSource?: MediaSourceClass }).ManagedMediaSource ?? window.MediaSource;
    if (Source?.isTypeSupported(codec)) {
      const source = new Source();
      source.addEventListener(
        "sourceopen",
        () => {
          source.duration = DURATION;
          stream(source).catch((e) => {
            if (signal.aborted) return;
            console.warn("Film: streaming failed, using the plain file.", e);
            loadedTo = 0;
            playWhole(`${base}.mp4`);
          });
        },
        { once: true, signal },
      );
      objectUrl = URL.createObjectURL(source);
      video.src = objectUrl;
    } else {
      // In memory, so that every jump is instant.
      fetch(`${base}.mp4`, { signal })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((b) => playWhole((objectUrl = URL.createObjectURL(b))))
        .catch(() => {
          if (!signal.aborted) playWhole(`${base}.mp4`);
        });
    }
  };

  // The frame-accurate player first: in a worker, else on the page; the <video> if WebCodecs is
  // missing or anything fails.
  const params = new URLSearchParams(location.search);
  const hud = params.has("hud") ? startHud() : null;
  const qa = params.has("filmqa") || !!hud;
  // The soft copy first on phones, and on computers only on a slow line: on a good one the full film
  // streams from the first frame, so the picture is the same quality from start to end.
  const phone = window.matchMedia("(pointer: coarse)").matches;
  const line = (navigator as Navigator & { connection?: { downlink?: number; saveData?: boolean } }).connection;
  const slow = !!line && (line.saveData === true || (line.downlink ?? 99) < 8);
  const urls = {
    soft: phone || slow ? new URL(cut.soft, location.href).href : undefined,
    full: new URL(`${base}-frag.mp4`, location.href).href,
  };
  // decoded frames kept near the playhead
  const budgetBytes = cut.w < cut.h || cut.w <= 1280 ? 110e6 : cut.w <= 1600 ? 220e6 : 300e6;
  let canvasEl: HTMLCanvasElement | null = null;
  const newCanvas = () => {
    const canvas = (canvasEl = document.createElement("canvas"));
    canvas.className = "film-video film-canvas";
    canvas.setAttribute("aria-hidden", "true");
    video.after(canvas);
    video.hidden = true;
    return canvas;
  };
  const toVideo = (canvas: HTMLCanvasElement, why: unknown) => {
    console.warn("Film: frame-accurate player stopped, using the video.", why);
    codecFilm?.dispose();
    codecFilm = null;
    canvas.remove();
    video.hidden = false;
    if (!signal.aborted) startVideo();
  };

  const startOnPage = async () => {
    const [{ pixelSize }, { createProgressiveFilm }] = await Promise.all([
      import("./film-codec"),
      import("./film-progressive"),
    ]);
    if (signal.aborted) return;
    const canvas = newCanvas();
    const player = createProgressiveFilm(canvas, urls, {
      fps: FPS,
      budgetBytes,
      qa,
      stepDown: phone,
      onFail: (why) => toVideo(canvas, why),
    });
    player.hold(held);
    const ro = new ResizeObserver(() => player.resize(...pixelSize(canvas)));
    ro.observe(canvas);
    file = { hold: (on) => player.hold(on), stop: () => player.dispose() };
    hud?.set(() => `page, ${player.quality()}, late ${share(player.late())}`);
    codecFilm = {
      show: player.show,
      shown: player.shown,
      dispose() {
        ro.disconnect();
        player.dispose();
      },
    };
  };

  const startInWorker = async () => {
    const { pixelSize } = await import("./film-codec");
    if (signal.aborted) return;
    const canvas = newCanvas();
    const worker = new Worker(new URL("./film-worker.ts", import.meta.url), { type: "module" });
    const send = (m: ToWorker, transfer: Transferable[] = []) => worker.postMessage(m, transfer);
    const ro = new ResizeObserver(() => send({ type: "size", size: pixelSize(canvas) }));
    let shownAt = 0;
    let asked = -1;
    let over = false;
    // if the worker hasn't drawn the first picture in 12 s, something is stuck there
    const watchdog = setTimeout(() => fallBack("no picture from the worker"), 12000);
    const end = () => {
      if (over) return;
      over = true;
      clearTimeout(watchdog);
      ro.disconnect();
      send({ type: "stop" });
      setTimeout(() => worker.terminate(), 1000);
    };
    // Anything wrong in the worker: try again on the page with a fresh canvas (this one now belongs
    // to the worker), and the video after that.
    const fallBack = (why: unknown) => {
      if (over) return;
      console.warn("Film: the worker player stopped, drawing on the page instead.", why);
      end();
      codecFilm = null;
      file = null;
      canvas.remove();
      if (!signal.aborted) startOnPage().catch((e) => toVideo(canvas, e));
    };
    let state = "worker, starting";
    hud?.set(() => state);
    worker.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === "drawn") shownAt = m.at;
      else if (m.type === "ready") clearTimeout(watchdog);
      else if (m.type === "quality") state = `worker, ${m.quality}, late ${share(m.late)}`;
      else fallBack(m.why);
    };
    worker.onerror = (e) => fallBack(e.message || "worker error");
    const off = canvas.transferControlToOffscreen();
    send(
      {
        type: "start",
        canvas: off,
        urls,
        avc: cut.avc,
        w: cut.w,
        h: cut.h,
        fps: FPS,
        budgetBytes,
        stepDown: phone,
        size: pixelSize(canvas),
        held,
        qa,
      },
      [off],
    );
    ro.observe(canvas);
    file = { hold: (on) => send({ type: "hold", on }), stop: end };
    codecFilm = {
      show(frame) {
        if (frame === asked) return;
        asked = frame;
        send({ type: "show", frame });
      },
      shown: () => shownAt,
      dispose: end,
    };
  };

  // iPhones: still pictures (film-frames.ts), since Safari is slow to turn decoded video into pictures.
  const startStills = async () => {
    const [{ pixelSize }, { createFrameFilm }] = await Promise.all([import("./film-codec"), import("./film-frames")]);
    if (signal.aborted) return;
    const canvas = newCanvas();
    let drew = false;
    const player = createFrameFilm(canvas, {
      url: (i) => `${DIR}/seq/f${String(i).padStart(3, "0")}.jpg`,
      count: STILLS,
      step: FRAMES / STILLS,
      onDrawn: () => (drew = true),
    });
    player.hold(held);
    const ro = new ResizeObserver(() => player.resize(...pixelSize(canvas)));
    ro.observe(canvas);
    const dispose = () => {
      clearTimeout(watchdog);
      ro.disconnect();
      player.dispose();
    };
    // nothing drawn in 15 s: the video instead
    const watchdog = setTimeout(() => {
      if (drew) return;
      codecFilm = file = null;
      dispose();
      toVideo(canvas, "no still drawn");
    }, 15000);
    file = { hold: (on) => player.hold(on), stop: dispose };
    hud?.set(() => `stills, late ${share(player.late())}`);
    codecFilm = { show: player.show, shown: player.shown, dispose };
  };

  const tryCodec = async () => {
    // a phone-shaped screen on an iPhone (or iPod; iPads report themselves as Macs with touch)
    const ios = /iP(hone|od|ad)/.test(navigator.userAgent);
    if (params.has("stills") || (ios && cut.w < cut.h && !params.has("nostills"))) return startStills();
    const { codecSupported } = await import("./film-codec");
    if (signal.aborted) return;
    if (params.has("nocodec") || !(await codecSupported(cut.avc, cut.w, cut.h))) return startVideo();
    // In a worker on phones and tablets, where copying each decoded frame on the page held up the
    // film (iPhones above all); computers draw on the page, a screen refresh sooner.
    const canWorker = typeof Worker !== "undefined" && "transferControlToOffscreen" in HTMLCanvasElement.prototype;
    return canWorker && (phone || params.has("worker")) && !params.has("noworker") ? startInWorker() : startOnPage();
  };
  tryCodec().catch(() => {
    if (!signal.aborted) startVideo();
  });
  if (qa) {
    // what the measuring scripts read: the frame wanted and the frame on screen
    const qa = window as unknown as { __filmWant: () => number; __film: () => number; __filmFps: number };
    qa.__filmFps = FPS;
    qa.__filmWant = () => head.t * (FRAMES - 1);
    qa.__film = () => (codecFilm ? codecFilm.shown() : video.currentTime * FPS);
  }

  let tween: gsap.core.Tween | null = null;
  let scrolling = true;
  const trigger = ScrollTrigger.create({
    trigger: opts.story,
    start: "top top",
    endTrigger: opts.end,
    end: "bottom bottom",
    onUpdate: (self) => {
      if (!tween && scrolling) head.t = self.progress;
    },
  });

  const atDoor = () => {
    const end = opts.end.offsetTop + opts.end.offsetHeight - window.innerHeight;
    opts.onInside(window.scrollY > end - window.innerHeight * 0.35);
  };
  window.addEventListener("scroll", atDoor, { passive: true, signal });
  window.addEventListener("resize", atDoor, { signal });
  atDoor();

  // While the page moves, the small looping animations (music bars, live dot, scroll hint) hold
  // still: each one has the browser restyle the page every frame, time a phone needs for the film.
  const root = document.documentElement;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const moving = () => {
    root.classList.add("xmas-moving");
    clearTimeout(settle);
    settle = setTimeout(() => root.classList.remove("xmas-moving"), 200);
  };
  window.addEventListener("scroll", moving, { passive: true, signal });
  signal.addEventListener("abort", () => {
    clearTimeout(settle);
    root.classList.remove("xmas-moving");
  });

  let lenis: Lenis | null = null;
  const smooth = (time: number) => lenis?.raf(time * 1000);
  // Lenis only where there is a mouse or trackpad. Its touch listeners can't be passive, so on a
  // phone every finger move would wait for this page's script before the page could scroll.
  if (!still && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    lenis = new Lenis({ lerp: 0.08, wheelMultiplier: 0.9 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(smooth);
  }
  if (!still) gsap.ticker.lagSmoothing(0);
  gsap.ticker.add(tick);

  const api: Film = {
    playTo(place, ms) {
      tween?.kill();
      if (still) {
        head.t = place;
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        tween = gsap.to(head, {
          t: place,
          duration: ms / 1000,
          ease: "power2.inOut",
          onInterrupt: resolve,
          onComplete: () => {
            tween = null;
            resolve();
          },
        });
      });
    },
    setScrolling(on) {
      scrolling = on;
      if (on) lenis?.start();
      else lenis?.stop();
    },
    holdDownload(on) {
      held = on;
      file?.hold(on);
    },
    dispose() {
      gone.abort();
      hud?.stop();
      file?.stop();
      codecFilm?.dispose();
      codecFilm = null;
      canvasEl?.remove();
      trigger.kill();
      tween?.kill();
      gsap.ticker.remove(tick);
      gsap.ticker.remove(smooth);
      gsap.ticker.lagSmoothing(500, 33);
      lenis?.destroy();
      video.removeAttribute("src");
      video.load();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
  if (new URLSearchParams(location.search).has("filmqa")) {
    (window as unknown as { __filmPlayTo: Film["playTo"] }).__filmPlayTo = (p, ms) => api.playTo(p, ms);
  }
  return api;
}
