// Check that a voice works over the API on this ElevenLabs plan, and show voice slots.
//   npx tsx scripts/dev/voice-access.ts <voice_id> [more ids]
// Cost: about 5 credits per voice ("Hello.." is 10 characters or fewer).
import "../load-env";

async function main() {
  const key = process.env.ELEVEN_API_KEY;
  if (!key) throw new Error("ELEVEN_API_KEY is empty in web/.env.local");
  const headers = { "Content-Type": "application/json", "xi-api-key": key };

  const sub = await fetch("https://api.elevenlabs.io/v1/user/subscription", { headers });
  if (sub.ok) {
    const s = await sub.json();
    console.log(`plan ${s.tier}, credits ${s.character_count}/${s.character_limit}, voice slots ${s.voice_slots_used}/${s.voice_limit}`);
  } else {
    console.log(`subscription HTTP ${sub.status}: ${(await sub.text()).slice(0, 250)}`);
  }

  for (const id of process.argv.slice(2)) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${id}?output_format=mp3_44100_128`, {
      method: "POST",
      headers,
      body: JSON.stringify({ text: "Hello.", model_id: "eleven_flash_v2_5" }),
    });
    if (res.ok) console.log(`${id}: OK, ${(await res.arrayBuffer()).byteLength} bytes of audio`);
    else console.log(`${id}: HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exitCode = 1;
});
