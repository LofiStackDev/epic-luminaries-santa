"""Live end-to-end call test, with a scripted caller instead of a microphone.

Needs the web app and the agent worker running. Checks: greeting, a question
and spoken answer, interrupting the agent, and the hang-up after silence.

    uv run python tests/live_call.py [persona-slug] [mixed]

With "mixed" the caller asks in Bengali and interrupts in Spanish.

Cost: a few cents at most (about 75 s of STT plus the spoken replies). The
caller's lines are generated once and cached in tests/.audio/.
"""

from __future__ import annotations

import array
import asyncio
import json
import math
import os
import sys
import time
import urllib.request
import wave
from pathlib import Path

from dotenv import load_dotenv
from livekit import rtc

HERE = Path(__file__).resolve().parent
load_dotenv(HERE.parent / ".env")
load_dotenv(HERE.parent.parent / "web" / ".env.local")

SLUG = sys.argv[1] if len(sys.argv) > 1 else "santa"
WEB = os.getenv("WEB_URL", "http://localhost:3000")
IDLE = float(os.getenv("VOICE_IDLE_TIMEOUT_S", "30"))
CALLER_VOICE = "cgSgspJ2msm6clMCkdW9"  # ElevenLabs stock voice "Jessica"
RATE = 16000
FRAME = RATE // 50  # 20 ms
MIXED = sys.argv[2:3] == ["mixed"]
LINES = {
    "question_bn": "তোমার হরিণদের নাম কী? আমাকে তাদের একটা গল্প বলো।",
    "interrupt_es": "Espera, espera, para por favor. ¿Cuál es tu galleta favorita?",
} if MIXED else {
    "question": "Hi! Can you tell me the names of your reindeer, and a story about them?",
    "interrupt": "Wait, wait, stop please. What is your favorite cookie?",
}


def line_audio(name: str) -> bytes:
    path = HERE / ".audio" / f"{name}.wav"
    if not path.exists():
        path.parent.mkdir(exist_ok=True)
        req = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{CALLER_VOICE}?output_format=pcm_16000",
            data=json.dumps({"text": LINES[name], "model_id": "eleven_v4_turbo"}).encode(),
            headers={"Content-Type": "application/json", "xi-api-key": os.environ["ELEVEN_API_KEY"]},
        )
        pcm = urllib.request.urlopen(req, timeout=30).read()
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(pcm)
    with wave.open(str(path), "rb") as r:
        return r.readframes(r.getnframes())


def rms(data) -> float:
    a = array.array("h", bytes(data))
    return math.sqrt(sum(x * x for x in a) / len(a)) if a else 0.0


class Caller:
    def __init__(self) -> None:
        self.room = rtc.Room()
        self.queue = bytearray()
        self.spoke_until = 0.0
        self.loud_at = 0.0  # last time the agent's audio was audible
        self.closed = asyncio.Event()
        self.closed_at = 0.0
        self.transcript: list[tuple[str, str]] = []
        self.tasks: list[asyncio.Task] = []

    async def microphone(self, source: rtc.AudioSource) -> None:
        size = FRAME * 2
        while not self.closed.is_set():
            chunk = bytes(self.queue[:size])
            del self.queue[:size]
            if chunk:
                self.spoke_until = time.monotonic()
            chunk = chunk.ljust(size, b"\0")
            await source.capture_frame(rtc.AudioFrame(chunk, RATE, 1, FRAME))

    async def listen(self, track: rtc.Track) -> None:
        async for ev in rtc.AudioStream(track, sample_rate=RATE, num_channels=1):
            if rms(ev.frame.data) > 200:
                self.loud_at = time.monotonic()

    async def read_text(self, reader, identity: str) -> None:
        text = (await reader.read_all()).strip()
        final = reader.info.attributes.get("lk.transcription_final", "true") == "true"
        if text and final:
            who = "caller" if identity == self.room.local_participant.identity else "agent"
            self.transcript.append((who, text))
            print(f"   [{who}] {text}")

    async def wait_loud(self, after: float, timeout: float) -> float:
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if self.loud_at > after:
                return self.loud_at
            await asyncio.sleep(0.01)
        raise TimeoutError("agent stayed silent")

    async def wait_quiet(self, quiet_s: float, timeout: float) -> float:
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if time.monotonic() - self.loud_at > quiet_s:
                return self.loud_at
            await asyncio.sleep(0.02)
        raise TimeoutError("agent never stopped talking")

    async def say(self, name: str) -> None:
        self.queue += line_audio(name)
        while self.queue:
            await asyncio.sleep(0.01)


async def main() -> int:
    for name in LINES:
        line_audio(name)
    req = urllib.request.Request(f"{WEB}/api/voice/token?slug={SLUG}", method="POST")
    grant = json.loads(urllib.request.urlopen(req, timeout=20).read())
    print(f"room {grant['room_name']}")

    c = Caller()
    room = c.room

    @room.on("track_subscribed")
    def _track(track, _pub, _participant):
        if track.kind == rtc.TrackKind.KIND_AUDIO:
            c.tasks.append(asyncio.create_task(c.listen(track)))

    @room.on("disconnected")
    def _gone(*_):
        c.closed_at = time.monotonic()
        c.closed.set()

    room.register_text_stream_handler(
        "lk.transcription", lambda r, who: c.tasks.append(asyncio.create_task(c.read_text(r, who)))
    )

    failures = []

    def check(ok: bool, label: str) -> None:
        print(("PASS " if ok else "FAIL ") + label)
        if not ok:
            failures.append(label)

    t0 = time.monotonic()
    await room.connect(grant["server_url"], grant["participant_token"])
    source = rtc.AudioSource(RATE, 1, queue_size_ms=100)
    mic = rtc.LocalAudioTrack.create_audio_track("mic", source)
    await room.local_participant.publish_track(
        mic, rtc.TrackPublishOptions(source=rtc.TrackSource.SOURCE_MICROPHONE)
    )
    c.tasks.append(asyncio.create_task(c.microphone(source)))

    try:
        t = await c.wait_loud(t0, 25)
        check(True, f"greeting heard {t - t0:.1f}s after joining")
        await c.wait_quiet(1.5, 40)

        await c.say("question_bn" if MIXED else "question")
        asked = c.spoke_until
        t = await c.wait_loud(asked, 20)
        check(t - asked < 4, f"answer started {t - asked:.2f}s after the question ended")

        await asyncio.sleep(2.0)
        check(time.monotonic() - c.loud_at < 1, "agent still talking when interrupted")
        began = time.monotonic()
        await c.say("interrupt_es" if MIXED else "interrupt")
        # The agent has to go quiet while the caller is talking or right after.
        quiet_from = await c.wait_quiet(0.4, 10)
        check(quiet_from - began < 2.5, f"agent stopped {quiet_from - began:.2f}s after the interruption began")
        asked = c.spoke_until
        t = await c.wait_loud(max(asked, quiet_from + 0.3), 20)
        check(True, f"second answer started {t - asked:.2f}s after the caller finished")
        last = await c.wait_quiet(3, 60)

        print(f"   staying silent, expecting a hang-up after about {IDLE:.0f}s")
        await asyncio.wait_for(c.closed.wait(), IDLE + 15)
        gap = c.closed_at - last
        check(abs(gap - IDLE) < 6, f"call ended {gap:.1f}s after the last word")
    except (TimeoutError, asyncio.TimeoutError) as e:
        check(False, f"timed out: {e or 'no hang-up'}")
    finally:
        c.closed.set()
        await room.disconnect()
        for task in c.tasks:
            task.cancel()

    heard = " ".join(x for who, x in c.transcript if who == "caller").lower()
    words = ("হরিণ", "galleta") if MIXED else ("reindeer", "cookie")
    check(all(w in heard for w in words), "caller's speech transcribed")
    check(any(who == "agent" for who, _ in c.transcript), "agent's speech transcribed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
