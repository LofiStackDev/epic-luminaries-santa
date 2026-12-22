// Store the keys that calls need. Run it yourself, once, and again after a key changes:
//
//   npm run voice-secrets                                  (the project this repo is linked to)
//   npm run voice-secrets -- <team>/<project> <login name>  (another one, see vercel-settings.ts)
//
// - at ElevenLabs: the brain key, and the Vercel token that lets the agents past
//   the site's login. Vercel makes that token if the project has none yet
// - at Vercel: ELEVEN_API_KEY, so the site can start calls
//
// Values go straight from web/.env.local and Vercel into the two services. Nothing
// is printed. Needs a signed-in Vercel CLI. For another project, `vercel-settings` stores
// ELEVEN_API_KEY, so this skips it.
import "./load-env";
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { BRAIN_SECRET, BYPASS_SECRET, eleven, findSecrets } from "./elevenlabs";

const ROOT = join(__dirname, "..", "..");

async function store(name: string, value: string, id: string | null) {
  if (id) await eleven("PATCH", `/v1/convai/secrets/${id}`, { type: "update", name, value });
  else await eleven("POST", "/v1/convai/secrets", { type: "new", name, value });
  console.log(`ElevenLabs: ${name} ${id ? "updated" : "stored"}`);
}

const [target, loginName] = process.argv.slice(2);
const SAFE = /^[\w.-]+$/; // these go through a shell

/** The project's address in Vercel's API, and which team and sign-in to use. */
function project(): { path: string; query: string; login: string } {
  if (!target) {
    const { projectId, orgId } = JSON.parse(readFileSync(join(ROOT, ".vercel", "project.json"), "utf8"));
    return { path: projectId, query: `teamId=${orgId}`, login: "" };
  }
  const [team, name] = target.split("/");
  if (![team, name, loginName].every((v) => v && SAFE.test(v))) {
    throw new Error("Usage: npm run voice-secrets -- <team>/<project> <login name>");
  }
  const folder = join(homedir(), loginName);
  if (!existsSync(join(folder, "auth.json"))) {
    throw new Error(`Not signed in yet. Run: vercel login --global-config "${folder}"`);
  }
  return { path: name, query: `slug=${team}`, login: ` --scope ${team} --global-config "${folder}"` };
}

function siteBypass(): string | null {
  const { path, query, login } = project();
  const api = (endpoint: string, options = "", input?: string) => {
    const out = execSync(`vercel api "${endpoint}?${query}" --raw${options}${login}`, {
      cwd: ROOT, encoding: "utf8", input, stdio: ["pipe", "pipe", "ignore"], maxBuffer: 20_000_000,
    });
    return JSON.parse(out.slice(out.indexOf("{")));
  };
  const token = (p: { protectionBypass?: Record<string, unknown> }) => Object.keys(p.protectionBypass ?? {})[0] ?? null;

  const site = api(`/v9/projects/${path}`);
  if (!site.id) throw new Error("Vercel did not return the project");
  if (token(site) || !site.ssoProtection) return token(site);
  const made = token(api(`/v1/projects/${site.id}/protection-bypass`, " -X PATCH --input -", JSON.stringify({ generate: {} })));
  if (!made) throw new Error("Vercel made no login bypass token");
  console.log("Vercel: login bypass token made");
  return made;
}

async function main() {
  const { BRAIN_API_KEY, ELEVEN_API_KEY } = process.env;
  if (!BRAIN_API_KEY || !ELEVEN_API_KEY) throw new Error("web/.env.local needs BRAIN_API_KEY and ELEVEN_API_KEY");

  // First, so that a problem at Vercel changes nothing at ElevenLabs.
  const bypass = siteBypass();
  const have = await findSecrets();
  await store(BRAIN_SECRET, BRAIN_API_KEY, have.brain);
  if (bypass) await store(BYPASS_SECRET, bypass, have.bypass);
  else console.log("Vercel: no login bypass token found, so none was stored (fine if the site is public)");

  if (target) return console.log("Done.");
  execSync("vercel env add ELEVEN_API_KEY --environment production --type secret --force --yes", {
    cwd: ROOT, input: ELEVEN_API_KEY, stdio: ["pipe", "ignore", "ignore"],
  });
  console.log("Vercel: ELEVEN_API_KEY stored for production");
  console.log("Done.");
}

main().catch((e) => {
  // A failed command's message can hold its output, so say only which step failed.
  console.error(e?.status !== undefined ? "A Vercel command failed. Is the CLI signed in?" : (e as Error).message);
  process.exit(1);
});
