// The film's download, which can be put on hold: while a call is being set up, the
// film's megabytes would keep the call waiting on an ordinary connection. Holding
// drops the request, and going on asks for the rest of the file.

export type FilmDownload = {
  /** The next piece of the file. Waits while the download is on hold. */
  read(): Promise<ReadableStreamReadResult<Uint8Array<ArrayBuffer>>>;
  hold(on: boolean): void;
  stop(): void;
};

export function downloadFilm(url: string): FilmDownload {
  let at = 0; // bytes handed out so far
  let held = false;
  let stopped = false;
  let wake: (() => void) | undefined;
  let request: AbortController | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>> | null = null;

  const open = async (signal: AbortSignal) => {
    const headers: HeadersInit = at ? { Range: `bytes=${at}-` } : {};
    const res = await fetch(url, { priority: "high", signal, headers });
    if (at && res.status === 416) return new Response("").body!.getReader(); // nothing was left
    // A server that ignores the range would send the start of the file again.
    if (!res.ok || !res.body || (at && res.status !== 206)) throw new Error(`film: HTTP ${res.status}`);
    return res.body.getReader();
  };
  const drop = () => {
    request?.abort();
    request = reader = null;
  };

  return {
    async read() {
      for (;;) {
        if (stopped) throw new Error("film: stopped");
        if (held) {
          await new Promise<void>((r) => (wake = r));
          continue;
        }
        const mine = (request ??= new AbortController());
        try {
          reader ??= await open(mine.signal);
          const piece = await reader.read();
          if (mine.signal.aborted) continue; // put on hold meanwhile: ask for this piece again
          if (piece.value) at += piece.value.length;
          return piece;
        } catch (e) {
          if (!mine.signal.aborted) throw e;
        }
      }
    },
    hold(on) {
      if (held === on) return;
      held = on;
      if (on) drop();
      else wake?.();
    },
    stop() {
      stopped = true;
      drop();
      wake?.();
    },
  };
}
