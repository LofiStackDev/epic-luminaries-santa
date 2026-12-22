// Scripts run outside Next.js, so load web/.env.local (then web/.env) here.
import { config } from "dotenv";
import { join } from "node:path";

config({ path: join(__dirname, "..", ".env.local"), quiet: true });
config({ path: join(__dirname, "..", ".env"), quiet: true });
