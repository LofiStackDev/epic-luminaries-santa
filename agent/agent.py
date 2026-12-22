"""Epic Luminaries voice agent (LiveKit Agents worker).

Persona-agnostic: the persona comes from the dispatch (job) metadata, or from
the caller's participant attributes, and voice_id / tts_model are loaded from
the personas table. There is no persona-specific code here.

Pipeline: Silero VAD + LiveKit turn detector -> ElevenLabs Scribe realtime
(STT) -> the brain endpoint as the LLM (model "persona:<slug>:voice") ->
ElevenLabs TTS.

Run:  uv run agent.py download-files   (once)
      uv run agent.py dev              (development)
      uv run agent.py start            (production)
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import ssl
import time
from pathlib import Path

import aiohttp
import asyncpg
from dotenv import load_dotenv

HERE = Path(__file__).resolve().parent
# agent/.env wins; otherwise share web/.env.local so one file drives local dev.
load_dotenv(HERE / ".env")
load_dotenv(HERE.parent / "web" / ".env.local")

from livekit.agents import (  # noqa: E402
    NOT_GIVEN,
    Agent,
    AgentServer,
    AgentSession,
    APIConnectOptions,
    CloseEvent,
    ConversationItemAddedEvent,
    JobContext,
    JobProcess,
    SessionConnectOptions,
    TurnHandlingOptions,
    UserStateChangedEvent,
    cli,
    inference,
    llm,
)
from livekit.plugins import elevenlabs, openai, silero  # noqa: E402

logger = logging.getLogger("luminary-agent")
logger.setLevel(logging.INFO)

AGENT_NAME = os.getenv("LIVEKIT_AGENT_NAME", "luminary-voice")
BRAIN_BASE_URL = os.getenv("BRAIN_BASE_URL", "http://localhost:3000/api/brain/v1")
BRAIN_API_KEY = os.getenv("BRAIN_API_KEY", "")
# Lets the worker through the login page of a protected Vercel site.
VERCEL_BYPASS = os.getenv("VERCEL_PROTECTION_BYPASS", "")
DATABASE_URL = os.getenv("DATABASE_URL", "")
STT_MODEL = os.getenv("STT_MODEL", "scribe_v3_live")
DEFAULT_TTS_MODEL = "eleven_flash_v2_5"
IDLE_TIMEOUT_S = float(os.getenv("VOICE_IDLE_TIMEOUT_S", "30"))
PREEMPTIVE = os.getenv("VOICE_PREEMPTIVE_GENERATION", "0") == "1"
STT_PRICE_PER_HOUR = float(os.getenv("STT_PRICE_PER_HOUR", "0.22"))
TTS_PRICE_PER_1K_CHARS = float(os.getenv("TTS_PRICE_PER_1K_CHARS", "0.04"))

STAGES = ("transcription_delay", "end_of_turn_delay", "llm_node_ttft", "llm_node_ttfs", "tts_node_ttfb", "e2e_latency")

# The web page sends the conversation so far on this topic when a call starts.
HISTORY_TOPIC = "luminary.history"
HISTORY_MAX = 60  # messages
HISTORY_CHARS = 1000  # per message
HISTORY_BYTES = 300_000  # give up on anything larger

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,62}$")


async def _db_connect() -> asyncpg.Connection:
    # asyncpg wants postgresql://; strip query params it does not know.
    dsn = DATABASE_URL.replace("postgres://", "postgresql://", 1).split("?")[0]
    return await asyncpg.connect(
        dsn,
        # The query string held sslmode, so ask for verified TLS here instead.
        ssl=ssl.create_default_context() if "sslmode=" in DATABASE_URL else None,
        # Hosted poolers (Neon, Supabase) don't keep prepared statements.
        statement_cache_size=0,
        timeout=15,
    )


async def load_persona(conn: asyncpg.Connection, persona_id: str | None, slug: str | None):
    # Metadata is client-influenced: validate before it touches SQL.
    if persona_id and UUID_RE.match(persona_id):
        row = await conn.fetchrow(
            "SELECT id, slug, name, language, greeting, voice_id, tts_model FROM personas WHERE id = $1",
            persona_id,
        )
        if row:
            return row
    if slug and SLUG_RE.match(slug):
        return await conn.fetchrow(
            "SELECT id, slug, name, language, greeting, voice_id, tts_model FROM personas WHERE slug = $1",
            slug,
        )
    return None


async def warm_brain(slug: str, history: list[dict] | None = None) -> None:
    """Wake the brain while the greeting plays, so the first answer isn't slowed
    by a sleeping site or database, or by an uncached prompt. Costs one tiny reply.
    With history, a long one also gets its summary made before the caller speaks."""
    started = time.monotonic()
    headers = {"Authorization": f"Bearer {BRAIN_API_KEY}"}
    if VERCEL_BYPASS:
        headers["x-vercel-protection-bypass"] = VERCEL_BYPASS
    body = {
        "model": f"persona:{slug}:voice",
        # A real question, so the knowledge search is woken too.
        "messages": [*(history or []), {"role": "user", "content": "What stories can you tell me?"}],
        "max_tokens": 16,
    }
    try:
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=20)) as http:
            async with http.post(f"{BRAIN_BASE_URL}/chat/completions", json=body, headers=headers) as res:
                await res.read()
                logger.info("brain warm-up: HTTP %d in %.2fs", res.status, time.monotonic() - started)
    except Exception as e:
        logger.warning("brain warm-up failed: %s", type(e).__name__)


def _parse_meta(raw: str | None) -> dict:
    try:
        return json.loads(raw) if raw else {}
    except json.JSONDecodeError:
        return {}


def parse_history(raw: str) -> list[dict]:
    """The page's earlier messages, cleaned. They come from the browser, so keep
    only the two chat roles and cap the size, as the text chat does."""
    try:
        items = json.loads(raw)
    except json.JSONDecodeError:
        return []
    if not isinstance(items, list):
        return []
    out = []
    for m in items[-HISTORY_MAX:]:
        if not isinstance(m, dict) or m.get("role") not in ("user", "assistant"):
            continue
        content = m.get("content")
        if isinstance(content, str) and content.strip():
            out.append({"role": m["role"], "content": content.strip()[:HISTORY_CHARS]})
    return out


async def add_history(agent: Agent, history: list[dict]) -> None:
    """Put earlier messages in front of what has been said in this call."""
    chat_ctx = agent.chat_ctx.copy()
    # Messages are ordered by time, so date these before anything in the call.
    start = min((i.created_at for i in chat_ctx.items), default=time.time()) - 3600
    for n, m in enumerate(history):
        chat_ctx.insert(llm.ChatMessage(role=m["role"], content=[m["content"]], created_at=start + n))
    await agent.update_chat_ctx(chat_ctx)


def prewarm(proc: JobProcess) -> None:
    proc.userdata["vad"] = silero.VAD.load()


server = AgentServer()
server.setup_fnc = prewarm


@server.rtc_session(agent_name=AGENT_NAME)
async def entrypoint(ctx: JobContext) -> None:
    # The brain owns the persona prompt; these instructions are not used by it.
    agent = Agent(instructions="Persona instructions are supplied by the brain endpoint.")
    background: set[asyncio.Task] = set()
    persona = None

    def in_background(coro) -> None:
        task = asyncio.create_task(coro)
        background.add(task)
        task.add_done_callback(background.discard)

    async def receive_history(reader) -> None:
        raw = ""
        async for part in reader:
            raw += part
            if len(raw) > HISTORY_BYTES:
                logger.warning("earlier conversation ignored: too long")
                return
        history = parse_history(raw)
        if not history:
            return
        await add_history(agent, history)
        # Count only: never log the words.
        logger.info("earlier conversation added: %d messages", len(history))
        if persona:
            await warm_brain(persona["slug"], history)

    # Listen before joining, so nothing the page sends is missed.
    ctx.room.register_text_stream_handler(HISTORY_TOPIC, lambda reader, _who: in_background(receive_history(reader)))
    await ctx.connect()
    participant = await ctx.wait_for_participant()

    # Persona: dispatch metadata first, then the caller's attributes/metadata.
    meta = _parse_meta(ctx.job.metadata)
    pmeta = _parse_meta(participant.metadata)
    persona_id = meta.get("persona_id") or participant.attributes.get("persona_id") or pmeta.get("persona_id")
    slug = meta.get("slug") or participant.attributes.get("persona_slug") or pmeta.get("slug")

    # Don't hold a connection during the call: a hosted database may go to sleep.
    conn = await _db_connect()
    try:
        persona = await load_persona(conn, persona_id, slug)
    finally:
        await conn.close()
    if not persona or not persona["voice_id"]:
        logger.error("no usable persona for job (persona_id=%s slug=%s)", persona_id, slug)
        ctx.shutdown(reason="unknown persona")
        return

    logger.info("call started: persona=%s room=%s", persona["slug"], ctx.room.name)
    # "multi" lets the speech recognizer work out the language of every sentence.
    in_background(warm_brain(persona["slug"]))
    language = (persona["language"] or "en").split("-")[0]
    multilingual = language == "multi"

    session = AgentSession(
        vad=ctx.proc.userdata["vad"],
        stt=elevenlabs.STT(
            model=STT_MODEL,
            language_code=NOT_GIVEN if multilingual else language,
            # Without this, Spanish after Bengali was once written in Bengali letters.
            multilang_mode=True if multilingual and STT_MODEL == "scribe_v3_live" else NOT_GIVEN,
        ),
        llm=openai.LLM(
            model=f"persona:{persona['slug']}:voice",
            base_url=BRAIN_BASE_URL,
            api_key=BRAIN_API_KEY,
            max_retries=0,
            extra_headers={"x-vercel-protection-bypass": VERCEL_BYPASS} if VERCEL_BYPASS else {},
        ),
        tts=elevenlabs.TTS(voice_id=persona["voice_id"], model=persona["tts_model"] or DEFAULT_TTS_MODEL),
        turn_handling=TurnHandlingOptions(
            turn_detection=inference.TurnDetector(),
            interruption={"enabled": True},
            # Speculative LLM calls would hit the brain (and usage_log) twice.
            preemptive_generation={"enabled": PREEMPTIVE},
        ),
        # "away" fires after this long with neither side speaking.
        user_away_timeout=IDLE_TIMEOUT_S,
        # The brain does retrieval first; give it room and don't
        # retry (a retry is a second billed request).
        conn_options=SessionConnectOptions(llm_conn_options=APIConnectOptions(timeout=25.0, max_retry=1)),
    )

    started_at = time.monotonic()
    ended_at: float | None = None
    ended = asyncio.Event()

    async def hang_up(reason: str) -> None:
        if ended.is_set():
            return
        ended.set()
        logger.info("ending call: %s", reason)
        session.shutdown(drain=False)
        try:
            await ctx.delete_room()
        except Exception as e:  # room may already be gone
            logger.warning("delete_room failed: %s", e)

    @session.on("conversation_item_added")
    def _on_item(ev: ConversationItemAddedEvent) -> None:
        # Seconds per stage, so a slow answer can be traced. Never log the words.
        metrics = getattr(ev.item, "metrics", None) or {}
        stages = {k: round(metrics[k], 2) for k in STAGES if isinstance(metrics.get(k), (int, float))}
        if stages:
            logger.info("timing %s: %s", ev.item.role, json.dumps(stages))

    @session.on("user_state_changed")
    def _on_user_state(ev: UserStateChangedEvent) -> None:
        if ev.new_state == "away":
            asyncio.create_task(hang_up(f"{IDLE_TIMEOUT_S:.0f}s of silence"))

    @session.on("close")
    def _on_close(_ev: CloseEvent) -> None:
        # When the caller hangs up, finish now instead of waiting about 20 s for
        # the empty room to close, which would also inflate the logged duration.
        nonlocal ended_at
        ended_at = time.monotonic()
        if not ended.is_set():
            ctx.shutdown(reason="call ended")

    async def log_call() -> None:
        seconds = round((ended_at or time.monotonic()) - started_at, 2)
        tts_chars = 0
        stt_seconds = 0.0
        try:
            for u in session.usage.model_usage:
                tts_chars += int(getattr(u, "characters_count", 0) or 0)
                if type(u).__name__ == "STTModelUsage":
                    stt_seconds += float(getattr(u, "audio_duration", 0) or 0)
        except Exception as e:
            logger.warning("could not read session usage: %s", e)
        stt_basis = stt_seconds or seconds
        cost = stt_basis / 3600 * STT_PRICE_PER_HOUR + tts_chars / 1000 * TTS_PRICE_PER_1K_CHARS
        conn = await _db_connect()
        try:
            await conn.execute(
                """INSERT INTO usage_log (persona_id, channel, kind, model, voice_seconds, est_cost_usd, meta)
                   VALUES ($1, 'voice', 'voice_call', $2, $3, $4, $5)""",
                persona["id"],
                f"{STT_MODEL}+{persona['tts_model'] or DEFAULT_TTS_MODEL}",
                seconds,
                cost,
                json.dumps({"room": ctx.room.name, "tts_chars": tts_chars, "stt_seconds": stt_seconds,
                            "note": "LLM tokens are logged per turn by the brain"}),
            )
            logger.info("logged call: %.1fs, %d TTS chars, est $%.5f (voice only)", seconds, tts_chars, cost)
        finally:
            await conn.close()

    async def stop_background() -> None:
        for task in list(background):
            task.cancel()

    ctx.add_shutdown_callback(stop_background)
    ctx.add_shutdown_callback(log_call)

    await session.start(
        room=ctx.room,
        agent=agent,
        # Callers may be children: never upload call audio, transcripts or logs
        # to LiveKit Cloud, whatever the project's recording setting says.
        record=False,
    )
    await session.say(persona["greeting"], allow_interruptions=True)


if __name__ == "__main__":
    cli.run_app(server)
