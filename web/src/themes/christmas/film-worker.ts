// The film player in a worker (see film-codec.ts): it downloads, demuxes, decodes and draws the film
// to an OffscreenCanvas, so none of that work holds up the page. The page only says which frame
// to show, the canvas size, and when to hold or stop the download.

import { codecSupported, createCodecFilm, type CodecFilm } from "./film-codec";
import { downloadFilm, type FilmDownload } from "./film-download";

export type ToWorker =
  | {
      type: "start";
      canvas: OffscreenCanvas;
      url: string; // absolute: a worker resolves relative addresses against its own script
      avc: string;
      w: number;
      h: number;
      fps: number;
      budgetBytes: number;
      size: [number, number];
      held: boolean;
      qa: boolean;
    }
  | { type: "show"; frame: number }
  | { type: "size"; size: [number, number] }
  | { type: "hold"; on: boolean }
  | { type: "stop" };

export type FromWorker = { type: "fail"; why: string } | { type: "ready" } | { type: "drawn"; at: number };

const post = (m: FromWorker) => postMessage(m);
let film: CodecFilm | null = null;
let file: FilmDownload | null = null;

onmessage = (e: MessageEvent<ToWorker>) => {
  handle(e.data).catch((why) => post({ type: "fail", why: String(why) }));
};

let ready = false;
async function handle(m: ToWorker) {
  if (m.type === "start") {
    if (typeof OffscreenCanvas === "undefined" || !(await codecSupported(m.avc, m.w, m.h))) {
      return post({ type: "fail", why: "no WebCodecs in a worker" });
    }
    file = downloadFilm(m.url);
    file.hold(m.held);
    film = createCodecFilm(m.canvas, file, {
      fps: m.fps,
      budgetBytes: m.budgetBytes,
      qa: m.qa,
      onFail: (why) => post({ type: "fail", why: String(why) }),
      onDrawn: (at) => {
        if (!ready) post({ type: "ready" });
        ready = true;
        if (m.qa) post({ type: "drawn", at });
      },
    });
    film.resize(...m.size);
  } else if (m.type === "show") film?.show(m.frame);
  else if (m.type === "size") film?.resize(...m.size);
  else if (m.type === "hold") file?.hold(m.on);
  else if (m.type === "stop") {
    film?.dispose();
    file?.stop();
    film = file = null;
    close();
  }
}
