// Small helper for the ElevenLabs agents API.
export const BRAIN_SECRET = "epic_luminaries_brain_key";
export const BYPASS_SECRET = "epic_luminaries_site_bypass";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function eleven(method: string, path: string, body?: unknown): Promise<any> {
  const key = process.env.ELEVEN_API_KEY;
  if (!key) throw new Error("Missing env var ELEVEN_API_KEY");
  const res = await fetch(`https://api.elevenlabs.io${path}`, {
    method,
    headers: { "xi-api-key": key, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`ElevenLabs ${method} ${path.split("?")[0]}: HTTP ${res.status} ${(await res.text()).slice(0, 600)}`);
  return res.status === 204 ? null : res.json();
}

/** False when the agent isn't in the workspace the key belongs to. */
export async function hasAgent(id: string): Promise<boolean> {
  try {
    await eleven("GET", `/v1/convai/agents/${id}`);
    return true;
  } catch (e) {
    if (/: HTTP 404 /.test((e as Error).message)) return false;
    throw e;
  }
}

/** Goes through every agent: the API's own name search returned nothing for exact names. */
export async function findAgent(name: string): Promise<string | null> {
  for (let cursor = ""; ; ) {
    const page = await eleven("GET", `/v1/convai/agents?page_size=100${cursor && `&cursor=${encodeURIComponent(cursor)}`}`);
    const hit = page.agents.find((a: { name: string; agent_id: string }) => a.name === name);
    if (hit) return hit.agent_id;
    if (!page.has_more || !page.next_cursor) return null;
    cursor = page.next_cursor;
  }
}

export async function findSecrets() {
  const { secrets } = await eleven("GET", "/v1/convai/secrets?page_size=100&search=epic_luminaries_");
  const id = (name: string): string | null =>
    secrets.find((s: { name: string; secret_id: string }) => s.name === name)?.secret_id ?? null;
  return { brain: id(BRAIN_SECRET), bypass: id(BYPASS_SECRET) };
}
