import { createCodecFilm, type CodecFilm } from "./film-codec";
import { downloadFilm, type FilmDownload } from "./film-download";

// The film in two steps, the way pages show a small soft picture first and the sharp one once it has
// arrived: a soft copy (about an eighth of the size) loads first, so the whole walk scrolls within a
// second or two even on slow mobile data; the full-quality film then downloads behind it and takes over
// once all of it is here. Without a soft copy (computers on a good line) the full film streams from the
// start. With stepDown (phones), a device that can't decode the full quality in time (the frame for the
// scroll position is often not ready) goes back to the soft copy for the rest of the visit; computers
// never do, since fast wheel scrolling alone looked like that and left them blurry. Used on the page and
// in film-worker.ts alike.

export type Quality = "soft" | "full";

export type ProgressiveFilm = {
  show(frame: number): void;
  shown(): number;
  resize(w: number, h: number): void;
  hold(on: boolean): void;
  quality(): Quality;
  /** Screen refreshes while the film moved, and those whose frame wasn't decoded yet (since the last change of quality). */
  late(): [number, number];
  dispose(): void;
};

type Options = {
  fps: number;
  budgetBytes: number;
  qa?: boolean;
  onFail: (why: unknown) => void;
  onDrawn?: (at: number) => void;
  onQuality?: (q: Quality) => void;
  stepDown?: boolean;
};

type Piece = Uint8Array<ArrayBuffer>;
const LATE_SHARE = 0.5; // more late refreshes than this, while moving, and the soft copy comes back
const LATE_WINDOW = 90; // judged over this many refreshes of movement

/** A download that keeps every piece it hands out. */
function keeping(file: FilmDownload, into: Piece[]): FilmDownload {
  return {
    async read() {
      const piece = await file.read();
      if (piece.value) into.push(piece.value);
      return piece;
    },
    hold: (on) => file.hold(on),
    stop: () => file.stop(),
  };
}

/** Pieces already here, handed out like a download. */
function fromMemory(pieces: Piece[]): FilmDownload {
  let i = 0;
  return {
    read: async () => (i < pieces.length ? { done: false, value: pieces[i++] } : { done: true, value: undefined }),
    hold() {},
    stop() {},
  };
}

export function createProgressiveFilm(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  urls: { soft?: string; full: string },
  o: Options,
): ProgressiveFilm {
  let dead = false;
  let held = false;
  let size: [number, number] = [canvas.width, canvas.height];
  let target = 0;
  let quality: Quality = urls.soft ? "soft" : "full";
  let watching: ReturnType<typeof setInterval> | undefined;
  const softPieces: Piece[] = [];
  let downloading: FilmDownload | null = downloadFilm(urls.soft ?? urls.full);

  const fail = (why: unknown) => {
    if (dead) return;
    dead = true;
    clearInterval(watching);
    downloading?.stop();
    o.onFail(why);
  };
  const start = (file: FilmDownload, onFail: (why: unknown) => void) => {
    const p = createCodecFilm(canvas, file, {
      fps: o.fps,
      budgetBytes: o.budgetBytes,
      qa: o.qa,
      onDrawn: o.onDrawn,
      onFail,
    });
    p.resize(...size);
    p.show(target);
    return p;
  };
  let player: CodecFilm = start(urls.soft ? keeping(downloading, softPieces) : downloading, fail);

  // The new player draws over the old one's last picture as soon as it has decoded a frame, so the
  // change shows as the picture sharpening (or softening), with no gap.
  const swap = (q: Quality, pieces: Piece[]) => {
    const old = player;
    player = start(fromMemory(pieces), q === "full" ? () => swap("soft", softPieces) : fail);
    old.dispose();
    quality = q;
    o.onQuality?.(q);
    clearInterval(watching);
    if (q === "full" && o.stepDown) watch();
  };

  // Full quality, once the soft copy is all here.
  const fetchFull = async () => {
    const pieces: Piece[] = [];
    const file = (downloading = downloadFilm(urls.full));
    file.hold(held);
    for (;;) {
      const { done, value } = await file.read();
      if (dead) return;
      if (done) break;
      pieces.push(value);
    }
    downloading = null;
    swap("full", pieces);
  };
  player.loaded
    .then(() => {
      downloading = null;
      if (!dead && urls.soft) return fetchFull();
    })
    .catch(() => {}); // the full film failing to arrive leaves the soft copy playing

  // Too many late frames at full quality: this device can't keep up, so the soft copy comes back.
  const watch = () => {
    let [m0, l0] = player.late();
    watching = setInterval(() => {
      const [m, l] = player.late();
      if (m - m0 < LATE_WINDOW) return;
      if ((l - l0) / (m - m0) > LATE_SHARE) swap("soft", softPieces);
      else [m0, l0] = [m, l];
    }, 1000);
  };

  return {
    show(frame) {
      target = frame;
      player.show(frame);
    },
    shown: () => player.shown(),
    resize(w, h) {
      size = [w, h];
      player.resize(w, h);
    },
    hold(on) {
      held = on;
      downloading?.hold(on);
    },
    quality: () => quality,
    late: () => player.late(),
    dispose() {
      dead = true;
      clearInterval(watching);
      downloading?.stop();
      player.dispose();
    },
  };
}
