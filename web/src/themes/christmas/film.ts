import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

// The walk from the forest to the cabin: one 20-second video that scrolling moves
// back and forth. ScrollTrigger turns the scroll position into a place in the
// film, Lenis smooths the scrolling, and both run on GSAP's clock, so scroll and
// picture stay in step.
//
// The fragmented file streams in while it downloads, so the opening can be
// scrolled after the first few hundred KB. A visitor who scrolls past what has
// arrived sees the film wait there and then catch up. Browsers without
// MediaSource fetch the plain file whole.

gsap.registerPlugin(ScrollTrigger);

const DIR = "/themes/christmas/film";
const FPS = 36;
const DURATION = 720 / FPS;
const MAX_STEP = 8 / FPS; // the most the film moves in one screen frame while catching up
const CHUNK = 256 * 1024;

export type Film = {
  /** Move the film to a place (0 to 1) by itself. */
  playTo(place: number, ms: number): Promise<void>;
  /** Let scrolling move the film, or hold it. */
  setScrolling(on: boolean): void;
  dispose(): void;
};

type MediaSourceClass = typeof MediaSource;

/** The cut for this screen: tall phones get their own framing. */
function pickCut() {
  const { innerWidth: w, innerHeight: h } = window;
  if (w / h < 0.8) return { base: `${DIR}/cabin-portrait`, codec: 'video/mp4; codecs="avc1.640020"' };
  if (w < 760 || Math.min(w, h) < 600) return { base: `${DIR}/cabin-1280`, codec: 'video/mp4; codecs="avc1.640020"' };
  return { base: `${DIR}/cabin-1600`, codec: 'video/mp4; codecs="avc1.640028"' };
}

export function createFilm(
  video: HTMLVideoElement,
  opts: { story: HTMLElement; end: HTMLElement; onInside: (inside: boolean) => void },
): Film {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { base, codec } = pickCut();
  const gone = new AbortController();
  const { signal } = gone;
  let objectUrl = "";

  const head = { t: 0 }; // 0 to 1, where scrolling (or playTo) wants the film
  let loadedTo = 0; // seconds of film we can show
  let shown = 0; // seconds, the place last asked of the decoder
  let seeking = false;

  video.poster = `${base}.webp`;
  video.disableRemotePlayback = true; // Safari's ManagedMediaSource needs this

  // Every screen frame: move toward the wanted place, never past what has loaded,
  // and never ask for a frame before the last one is on screen.
  const tick = () => {
    if (!loadedTo || seeking) return;
    const want = Math.min(head.t * DURATION, Math.max(0, loadedTo - 1 / FPS), DURATION - 0.02);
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
    const res = await fetch(`${base}-frag.mp4`, { priority: "high", signal });
    if (!res.ok || !res.body) throw new Error(`film: HTTP ${res.status}`);
    const reader = res.body.getReader();
    let parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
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

  let lenis: Lenis | null = null;
  const smooth = (time: number) => lenis?.raf(time * 1000);
  if (!still) {
    lenis = new Lenis({ lerp: 0.08, wheelMultiplier: 0.9 });
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(smooth);
    gsap.ticker.lagSmoothing(0);
  }
  gsap.ticker.add(tick);

  return {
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
    dispose() {
      gone.abort();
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
}
