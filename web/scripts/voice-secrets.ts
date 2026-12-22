// Store the keys that calls need. Run it yourself, once, and again after a key changes:
//
//   npm run voice-secrets
//
// - at ElevenLabs: the brain key, and the Vercel token that lets the agents past
//   the site's login
// - at Vercel: ELEVEN_API_KEY, so the site can start calls
//
// Values go straight from web/.env.local and Vercel into the two services. Nothing
// is printed. Needs a signed-in Vercel CLI and the repo linked with `vercel link`.
import "./load-env";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BRAIN_SECRET, BYPASS_SECRET, eleven, findSecrets } from "./elevenlabs";

const ROOT = join(__dirname, "..", "..");

async function store(name: string, value: string, id: string | null) {
  if (id) await eleven("PATCH", `/v1/convai/secrets/${id}`, { type: "update", name, value });
  else await eleven("POST", "/v1/convai/secrets", { type: "new", name, value });
  console.log(`ElevenLabs: ${name} ${id ? "updated" : "stored"}`);
}

function siteBypass(): string | null {
  const { projectId, orgId } = JSON.parse(readFileSync(join(ROOT, ".vercel", "project.json"), "utf8"));
  const out = execSync(`vercel api "/v9/projects/${projectId}?teamId=${orgId}" --raw`, {
    cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 20_000_000,
  });
  const project = JSON.parse(out.slice(out.indexOf("{")));
  return Object.keys(project.protectionBypass ?? {})[0] ?? null;
}

async function main() {
  const { BRAIN_API_KEY, ELEVEN_API_KEY } = process.env;
  if (!BRAIN_API_KEY || !ELEVEN_API_KEY) throw new Error("web/.env.local needs BRAIN_API_KEY and ELEVEN_API_KEY");

  const have = await findSecrets();
  await store(BRAIN_SECRET, BRAIN_API_KEY, have.brain);
  const bypass = siteBypass();
  if (bypass) await store(BYPASS_SECRET, bypass, have.bypass);
  else console.log("Vercel: no login bypass token found, so none was stored (fine if the site is public)");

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
