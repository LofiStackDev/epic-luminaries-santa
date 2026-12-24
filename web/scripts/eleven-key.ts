// Move calls to another ElevenLabs workspace or key. Run it yourself:
//
//   npm run eleven-key -- <team>/<project> <login name>
//
// It takes the key you copied, without showing it, checks it, puts it in web/.env.local (the
// one before stays there as ELEVEN_API_KEY_OLD), and then runs `voice-secrets` and
// `vercel-settings` with it. The site uses it from its next deployment.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eleven } from "./elevenlabs";

const WEB = join(__dirname, "..");
const ENV_FILE = join(WEB, ".env.local");
const SAFE = /^[\w.-]+$/; // these go through a shell

/** The settings file with the new key in it, and the one before as ELEVEN_API_KEY_OLD. */
export function swapKey(text: string, key: string): string {
  const old = /^ELEVEN_API_KEY=(.*)$/m.exec(text)?.[1].trim() ?? "";
  if (old === key) return text;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const kept = text.split(/\r?\n/).filter((l) => !/^ELEVEN_API_KEY_OLD=/.test(l));
  const lines = [`ELEVEN_API_KEY=${key}`, ...(old ? [`ELEVEN_API_KEY_OLD=${old}`] : [])];
  const at = kept.findIndex((l) => /^ELEVEN_API_KEY=/.test(l));
  if (at < 0) kept.push(...lines);
  else kept.splice(at, 1, ...lines);
  return kept.join(eol);
}

/** What was copied last. Used only when the person presses Enter or Ctrl+V at the question. */
function clipboard(): string {
  if (process.platform !== "win32") return "";
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "Get-Clipboard -Raw"], { encoding: "utf8" });
  return (r.stdout ?? "").trim();
}

/** Shows a star for each character. Some terminals pass Ctrl+V on instead of pasting. */
export function askHidden(question: string, copied = clipboard, stdin: NodeJS.ReadStream = process.stdin): Promise<string> {
  process.stdout.write(question);
  if (stdin.isTTY) stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let typed = "";
    let over = false;
    const add = (s: string) => {
      typed += s;
      process.stdout.write("*".repeat(s.length));
    };
    const done = (entered: boolean) => {
      if (over) return;
      over = true;
      if (entered && !typed) add(copied());
      if (stdin.isTTY) stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
      resolve(typed.trim());
    };
    stdin.on("end", () => done(false));
    stdin.on("data", (chunk) => {
      // Without the marks around a paste, and without arrow keys and the like
      for (const c of String(chunk).replace(/\x1b\[[\d;]*[~A-Za-z]/g, "")) {
        if (c === "\u0003") process.exit(1); // Ctrl+C
        if (c === "\r" || c === "\n") return done(true);
        if (c === "\u0016") add(copied()); // Ctrl+V
        else if (c === "\b" || c === "\u007f") {
          if (typed) process.stdout.write("\b \b");
          typed = typed.slice(0, -1);
        } else if (c >= " ") add(c);
      }
    });
  });
}

async function check() {
  const needs: [string, string][] = [
    ["User (read)", "/v1/user/subscription"],
    ["Voices", "/v2/voices?page_size=1"],
    ["Agents", "/v1/convai/agents?page_size=1"],
    ["Agents: secrets", "/v1/convai/secrets?page_size=1"],
  ];
  const got = await Promise.allSettled(needs.map(([, path]) => eleven("GET", path)));
  const refused = got.flatMap((r, i) => (r.status === "rejected" ? [`${needs[i][0]}: ${/HTTP \d+/.exec(String(r.reason))?.[0] ?? "no answer"}`] : []));
  if (refused.length) throw new Error(`ElevenLabs refused this key. Nothing was changed.\n  ${refused.join("\n  ")}`);
  const plan = (got[0] as PromiseFulfilledResult<{ tier: string; character_limit: number; character_count: number }>).value;
  const left = plan.character_limit - plan.character_count;
  console.log(`The key works. Plan: ${plan.tier}. Credits left: ${left} of ${plan.character_limit}.`);
  if (left < 1000) throw new Error("That workspace has too few credits for calls. Nothing was changed.");
}

async function main() {
  const [target = "", loginName = ""] = process.argv.slice(2);
  if (target.split("/").length !== 2 || ![...target.split("/"), loginName].every((v) => SAFE.test(v))) {
    throw new Error("Usage: npm run eleven-key -- <team>/<project> <login name>");
  }
  const key = await askHidden("Copy the ElevenLabs API key, then click here and press Enter (no need to paste): ");
  if (!/^\w{20,}$/.test(key)) throw new Error("That doesn't look like an API key. Nothing was changed.");
  process.env.ELEVEN_API_KEY = key; // also what the two commands below use
  await check();
  writeFileSync(ENV_FILE, swapKey(readFileSync(ENV_FILE, "utf8"), key));
  console.log("Saved in web/.env.local.");
  for (const command of [`voice-secrets -- ${target} ${loginName}`, `vercel-settings -- ${target} ${loginName} ELEVEN_API_KEY`]) {
    const r = spawnSync(`npm run --silent ${command}`, { cwd: WEB, shell: true, stdio: "inherit" });
    if (r.status !== 0) throw new Error(`This step failed: npm run ${command}`);
  }
  console.log("All set.");
}

if (require.main === module) {
  main().catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  });
}
