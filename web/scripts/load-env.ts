// Scripts run outside Next.js, so load web/.env.local (then web/.env) here.
import { config } from "dotenv";
import { join } from "node:path";

// `vercel env run` passes Secrets as empty strings, because their values can't be
// read back. Drop those, so the local files can fill them in.
for (const name of Object.keys(process.env)) {
  if (process.env[name] === "") delete process.env[name];
}

config({ path: join(__dirname, "..", ".env.local"), quiet: true });
config({ path: join(__dirname, "..", ".env"), quiet: true });
