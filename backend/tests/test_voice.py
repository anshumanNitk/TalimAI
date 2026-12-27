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
