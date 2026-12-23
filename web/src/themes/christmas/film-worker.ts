// The film player in a worker (see film-codec.ts): it downloads, demuxes, decodes and draws the film
// to an OffscreenCanvas, so none of that work holds up the page. The page only says which frame
// to show, the canvas size, and when to hold or stop the download.

import { codecSupported } from "./film-codec";
import { createProgressiveFilm, type ProgressiveFilm, type Quality } from "./film-progressive";

export type ToWorker =
  | {
      type: "start";
      canvas: OffscreenCanvas;
      urls: { soft?: string; full: string }; // absolute: a worker resolves relative addresses against its own script
      avc: string;
      w: number;
      h: number;
      fps: number;
      budgetBytes: number;
      stepDown: boolean;
      size: [number, number];
      held: boolean;
      qa: boolean;
    }
  | { type: "show"; frame: number }
  | { type: "size"; size: [number, number] }
  | { type: "hold"; on: boolean }
  | { type: "stop" };

export type FromWorker =
  | { type: "fail"; why: string }
  | { type: "ready" }
  | { type: "drawn"; at: number }
  | { type: "quality"; quality: Quality; late: [number, number] };

const post = (m: FromWorker) => postMessage(m);
let film: ProgressiveFilm | null = null;

onmessage = (e: MessageEvent<ToWorker>) => {
  handle(e.data).catch((why) => post({ type: "fail", why: String(why) }));
};

let ready = false;
async function handle(m: ToWorker) {
  if (m.type === "start") {
    if (typeof OffscreenCanvas === "undefined" || !(await codecSupported(m.avc, m.w, m.h))) {
      return post({ type: "fail", why: "no WebCodecs in a worker" });
    }
    const report = () => film && post({ type: "quality", quality: film.quality(), late: film.late() });
    film = createProgressiveFilm(m.canvas, m.urls, {
      fps: m.fps,
      budgetBytes: m.budgetBytes,
      stepDown: m.stepDown,
      qa: m.qa,
      onFail: (why) => post({ type: "fail", why: String(why) }),
      onQuality: report,
      onDrawn: (at) => {
        if (!ready) post({ type: "ready" });
        ready = true;
        if (m.qa) post({ type: "drawn", at });
      },
    });
    film.hold(m.held);
    film.resize(...m.size);
    if (m.qa) setInterval(report, 1000);
  } else if (m.type === "show") film?.show(m.frame);
  else if (m.type === "size") film?.resize(...m.size);
  else if (m.type === "hold") film?.hold(m.on);
  else if (m.type === "stop") {
    film?.dispose();
    film = null;
    close();
  }
}
