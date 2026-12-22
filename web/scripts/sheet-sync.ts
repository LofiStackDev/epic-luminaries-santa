// Send any rows the Google Sheet is missing. The site does this by itself after
// every email or signup; this is for the first copy and for catching up by hand.
// Usage: npm run sheet-sync
import "./load-env";
import { db } from "../src/lib/db";
import { syncSheet } from "../src/lib/sheet";

async function main() {
  if (!process.env.SHEET_WEBHOOK_URL) throw new Error("No sheet is connected. Run `npm run sheet-connect` first.");
  console.log(`Sent ${await syncSheet()} row(s) to the sheet.`);
  await db().end();
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
