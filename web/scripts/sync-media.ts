// Copy content/<slug>/media to public/personas/<slug>, so the web app can serve
// it. Ingest and `npm run build` both call this.
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Appearance } from "../src/lib/appearance";

export const CONTENT_DIR = resolve(process.env.CONTENT_DIR || join(__dirname, "..", "..", "content"));
const PUBLIC_DIR = join(__dirname, "..", "public", "personas");

export function syncMedia(slug: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) throw new Error(`Bad persona slug: ${slug}`);
  const from = join(CONTENT_DIR, slug, "media");
  const to = join(PUBLIC_DIR, slug);
  rmSync(to, { recursive: true, force: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

/** Turn file names in appearance.media into URLs; full URLs pass through. */
export function mediaUrls(slug: string, a: Appearance): Appearance {
  if (!a.media) return a;
  const media = Object.fromEntries(
    Object.entries(a.media).map(([kind, file]) => {
      if (/^https:\/\//.test(file)) return [kind, file];
      if (!existsSync(join(CONTENT_DIR, slug, "media", file))) {
        throw new Error(`${slug}: appearance.media.${kind} not found: content/${slug}/media/${file}`);
      }
      return [kind, `/personas/${slug}/${encodeURIComponent(file)}`];
    }),
  );
  return { ...a, media };
}

if (require.main === module) {
  if (existsSync(CONTENT_DIR)) {
    for (const d of readdirSync(CONTENT_DIR, { withFileTypes: true })) {
      if (d.isDirectory() && existsSync(join(CONTENT_DIR, d.name, "persona.json"))) syncMedia(d.name);
    }
  }
}
