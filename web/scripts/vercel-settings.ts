// Give a Vercel project the settings the site needs. Run it yourself, when the site
// moves to a new project. From the repo root, linked to the project it runs on now:
//
//   vercel env run -e production -- npm --prefix web run vercel-settings -- <team>/<project> <login name>
//
// Only some of them, for example after a key changes (needs no `vercel env run`):
//
//   npm --prefix web run vercel-settings -- <team>/<project> <login name> ELEVEN_API_KEY
//
// The database address comes from the current project, everything else from
// web/.env.local. Values go straight to Vercel and are never printed. The sign-in
// for the new team is kept in a folder of that name in your user folder, made with
// vercel login --global-config <user folder>/<login name>
import "./load-env";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

const SECRET = ["DATABASE_URL", "BRAIN_API_KEY", "LLM_PRIMARY_API_KEY", "EMBED_API_KEY", "ELEVEN_API_KEY", "SHEET_WEBHOOK_URL"];
const CONFIG = [
  "PG_POOL_MAX",
  "LLM_PRIMARY_BASE_URL", "LLM_PRIMARY_MODEL", "LLM_PRIMARY_EXTRA_BODY", "LLM_PRIMARY_MAX_TOKENS_PARAM",
  "LLM_PRIMARY_PRICING", "LLM_PRIMARY_TIMEOUT_MS",
  "EMBED_BASE_URL", "EMBED_MODEL", "EMBED_DIM", "EMBED_PRICE_PER_MTOK", "EMBED_QUERY_TEMPLATE", "EMBED_DOC_TEMPLATE",
  "TEXT_MAX_TOKENS", "VOICE_MAX_TOKENS", "RETRIEVAL_TOP_K", "HISTORY_KEEP_TURNS", "HISTORY_FOLD_BLOCK",
  "SUMMARY_MAX_TOKENS", "CHAT_RATE_LIMIT_PER_MIN",
];

const [target = "", loginName = "", ...only] = process.argv.slice(2);
const names = only.length ? only : [...SECRET, ...CONFIG];
const login = join(homedir(), loginName);
const [team, project] = target.split("/");
const SAFE = /^[\w.-]+$/; // these go through a shell

function main() {
  if (!team || !project || !loginName || ![team, project, loginName].every((v) => SAFE.test(v))) {
    throw new Error("Usage: npm run vercel-settings -- <team>/<project> <login name> [names]");
  }
  const unknown = names.filter((n) => !SECRET.includes(n) && !CONFIG.includes(n));
  if (unknown.length) throw new Error(`Not a setting of the site: ${unknown.join(", ")}`);
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) throw new Error(`No value for: ${missing.join(", ")}`);
  if (names.includes("DATABASE_URL") && /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL!)) {
    throw new Error("DATABASE_URL is the one on this PC. Start this with `vercel env run -e production --`.");
  }

  // Without a sign-in the CLI would open a browser and wait, so ask for it first.
  if (!existsSync(join(login, "auth.json"))) {
    throw new Error(`Not signed in yet. Run: vercel login --global-config "${login}"`);
  }

  const dir = mkdtempSync(join(tmpdir(), "vercel-link-"));
  // The failing command's output could hold a value, so report only which step failed.
  const vercel = (step: string, args: string, input?: string) => {
    const r = spawnSync(`vercel ${args} --cwd "${dir}" --global-config "${login}"`, { shell: true, input, encoding: "utf8" });
    if (r.status !== 0) throw new Error(`Failed: ${step}. Is that login signed in to the new team?`);
  };
  try {
    vercel("finding the new project", `link --yes --project ${project} --scope ${team}`);
    for (const name of names) {
      const type = SECRET.includes(name) ? "secret" : "config";
      vercel(`storing ${name}`, `env add ${name} --environment production --type ${type} --force --yes`, process.env[name]);
      console.log(`${name}: stored (${type})`);
    }
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Windows may still hold it. It has a short-lived sign-in token in it.
      console.log(`Delete this folder yourself: ${dir}`);
    }
  }
  console.log(`Done. ${target} uses these from its next deployment.`);
}

try {
  main();
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
