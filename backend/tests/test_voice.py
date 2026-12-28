"""Step 13 checks: Sarvam voice service (STT + TTS) and voice endpoints."""

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.core.config import Settings
from app.main import app
from app.services.voice_service import VoiceConfigurationError, VoiceService


def test_missing_key_raises():
    svc = VoiceService(Settings(sarvam_api_key=None))
    with pytest.raises(VoiceConfigurationError):
        svc.transcribe(b"x")


@pytest.mark.live
def test_live_tts_and_stt_roundtrip(tmp_path):
    settings = Settings(audio_artifact_dir=str(tmp_path))
    svc = VoiceService(settings)

    tts = svc.synthesize("Hello, this is a short Talim voice test.", language_code="en-IN")
    assert tts["audio_ref"].startswith("audio/")
    assert len(tts["audio_bytes"]) > 1000

    # Artifact resolves to a real file
    path = svc.artifact_path(tts["audio_ref"])
    assert path is not None and path.exists()

    # Round-trip: transcribe the generated audio
    stt = svc.transcribe(tts["audio_bytes"], language_code="en-IN")
    assert stt["transcript"]
    assert "talim" in stt["transcript"].lower() or "hello" in stt["transcript"].lower()


@pytest.mark.live
def test_live_kannada_roundtrip(tmp_path):
    settings = Settings(audio_artifact_dir=str(tmp_path))
    svc = VoiceService(settings)
    tts = svc.synthesize("ನಮಸ್ಕಾರ, ಇದು ತಾಲೀಮ್ ಧ್ವನಿ ಪರೀಕ್ಷೆ.", language_code="kn-IN")
    stt = svc.transcribe(tts["audio_bytes"], language_code="kn-IN")
    assert stt["transcript"]


def test_artifact_path_blocks_traversal(tmp_path):
    svc = VoiceService(Settings(audio_artifact_dir=str(tmp_path)))
    assert svc.artifact_path("audio/../../etc/passwd") is None
    assert svc.artifact_path("not-a-ref") is None


def _auth_headers(user_id: str) -> dict[str, str]:
    from app.services.auth_service import get_auth_service

    return {"Authorization": f"Bearer {get_auth_service().create_token(user_id)}"}


@pytest.mark.asyncio
async def test_voice_speak_endpoint_requires_text():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        r = await c.post(
            "/api/voice/speak",
            json={"text": "   "},
            headers=_auth_headers("voice-user"),
        )
        assert r.status_code == 400


@pytest.mark.asyncio
async def test_voice_audio_missing_returns_404():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        r = await c.get("/api/voice/audio/does-not-exist.wav")
        assert r.status_code == 404


def test_live_voice_relays_audio_and_partial_then_final_transcript(monkeypatch):
    import asyncio
    import base64
    from contextlib import asynccontextmanager
    from fastapi.testclient import TestClient
    import sarvamai
    from app.api import routes

    received = []

    class Upstream:
        def __init__(self):
            self.events = asyncio.Queue()
            self.events.put_nowait({"event": "session.begin"})

        def __aiter__(self):
            return self

        async def __anext__(self):
            return await self.events.get()

        async def send_realtime_audio_input(self, message):
            received.append(base64.b64decode(message.audio))
            await self.events.put({"event": "transcript.partial", "text": "hello"})
            await self.events.put({"event": "transcript.final", "text": "hello Sage"})

    class FakeClient:
        def __init__(self, **kwargs):
            self.speech_to_text_realtime_streaming = self

        @asynccontextmanager
        async def connect(self, **kwargs):
            assert kwargs["encoding"] == "linear16"
            yield Upstream()

    monkeypatch.setattr(sarvamai, "AsyncSarvamAI", FakeClient)
    monkeypatch.setattr(routes, "get_settings", lambda: Settings(sarvam_api_key="test-key", auth_enabled=False))
    with TestClient(app) as client:
        with client.websocket_connect("/api/voice/listen") as websocket:
            websocket.send_json({"language_code": "en-IN"})
            assert websocket.receive_json()["event"] == "session.begin"
            websocket.send_bytes(b"\x01\x02\x03\x04")
            assert websocket.receive_json()["text"] == "hello"
            assert websocket.receive_json()["text"] == "hello Sage"
    assert received == [b"\x01\x02\x03\x04"]


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_realtime_voice_session_connects():
    import asyncio
    from sarvamai import AsyncSarvamAI
    from app.core.config import get_settings

    settings = get_settings()
    if not settings.has_sarvam_key:
        pytest.skip("Sarvam API key is not configured")
    assert settings.sarvam_api_key is not None
    client = AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key.get_secret_value())
    async with client.speech_to_text_realtime_streaming.connect(
        language_code="en-IN", model="saaras:v4", stream_type="fast",
        encoding="linear16", sample_rate="16000", endpointing="vad",
        silence_duration_ms="1000",
    ) as upstream:
        message = await asyncio.wait_for(upstream.recv(), timeout=15)
        assert getattr(message, "event", None) == "session.begin"


@pytest.mark.live
def test_live_realtime_voice_transcribes_spoken_audio(tmp_path):
    import io
    import struct
    import time
    import wave
    from fastapi.testclient import TestClient

    from app.core.config import get_settings

    settings = get_settings()
    if not settings.has_sarvam_key:
        pytest.skip("Sarvam API key is not configured")
    voice = VoiceService(Settings(audio_artifact_dir=str(tmp_path)))
    audio = voice.synthesize("Hello Sage, I want to learn Tamil.", language_code="en-IN")
    with wave.open(io.BytesIO(audio["audio_bytes"]), "rb") as wav:
        assert wav.getsampwidth() == 2
        channels, sample_rate = wav.getnchannels(), wav.getframerate()
        raw = wav.readframes(wav.getnframes())
    source = struct.unpack(f"<{len(raw) // 2}h", raw)[::channels]
    samples = [source[int(i * sample_rate / 16000)] for i in range(int(len(source) * 16000 / sample_rate))]
    samples.extend([0] * 32000)
    with TestClient(app) as client:
        with client.websocket_connect("/api/voice/listen") as websocket:
            websocket.send_json({"language_code": "en-IN"})
            assert websocket.receive_json()["event"] == "session.begin"
            for offset in range(0, len(samples), 3200):
                chunk = samples[offset:offset + 3200]
                websocket.send_bytes(struct.pack(f"<{len(chunk)}h", *chunk))
                time.sleep(len(chunk) / 16000)
            for _ in range(30):
                event = websocket.receive_json()
                assert event["event"] != "error", event
                if event["event"] == "transcript.final":
                    assert event["text"].strip()
                    break
            else:
                pytest.fail("No final transcript received")
