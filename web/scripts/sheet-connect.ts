// Connect the site to a Google Sheet. Run it yourself, once:
//
//   Get-Clipboard | npm run sheet-connect
//
// It takes the web app address of the script in the sheet, checks it, and stores
// it in web/.env.local and at Vercel. The address works like a password, so it is
// never printed. Needs a signed-in Vercel CLI.
import "./load-env";
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { postToSheet } from "../src/lib/sheet";

const ROOT = join(__dirname, "..", "..");
const ENV = join(ROOT, "web", ".env.local");
const NAME = "SHEET_WEBHOOK_URL";

/** True when the sheet opens without signing in. */
async function isPublic(id: string) {
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/export?format=csv`);
  return res.ok && (res.headers.get("content-type") ?? "").includes("text/csv");
}

async function main() {
  // Piped in from the clipboard, the address would otherwise be echoed on screen.
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });
  const url = (await rl.question("Paste the web app URL (ends in /exec): ")).trim();
  rl.close();
  if (!/^https:\/\/script\.google\.com\/(a\/macros\/[^/\s]+|macros)\/s\/[\w-]+\/exec$/.test(url)) {
    throw new Error("That is not a web app URL. It starts with https://script.google.com/macros/s/ and ends in /exec.");
  }

  const { sheet, wishlist } = await postToSheet(url, { rows: [], wishlist: [] });
  if (!sheet || wishlist === undefined) throw new Error("The script answered, but not like ours. Paste the latest Code.gs and deploy again.");
  if (await isPublic(sheet)) {
    throw new Error("Not connected: anyone with the link can open this sheet. Set Share > General access to Restricted, then run this again.");
  }
  console.log("The sheet's script answers, and the sheet is private.");

  const env = existsSync(ENV) ? readFileSync(ENV, "utf8") : "";
  const kept = env.split(/\r?\n/).filter((l) => !l.startsWith(`${NAME}=`)).join("\n").replace(/\n*$/, "\n");
  writeFileSync(ENV, `${kept}${NAME}=${url}\n`);
  console.log("web/.env.local: saved");
  execSync(`vercel env add ${NAME} --environment production --type secret --force --yes`, {
    cwd: ROOT, input: url, stdio: ["pipe", "ignore", "ignore"],
  });
  console.log("Vercel: saved for production");
  console.log("Done.");
}

main().catch((e) => {
  // A failed command's message can hold its input, so say only which step failed.
  console.error(e?.status !== undefined ? "The Vercel command failed. Is the CLI signed in?" : (e as Error).message);
  process.exit(1);
});
