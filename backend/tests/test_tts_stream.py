"""Tests for streaming TTS: sentence buffering and the Bulbul WebSocket path."""

import pytest

from app.core.config import Settings
from app.services.tts_stream_service import (
    SentenceBuffer,
    TTSStreamError,
    TTSStreamService,
)


def test_sentence_buffer_emits_on_sentence_boundary():
    buf = SentenceBuffer(min_chars=10)
    assert buf.push("Hello there") == []
    chunks = buf.push(". How are you?")
    assert chunks == ["Hello there.", "How are you?"]
    assert buf.flush() == []


def test_sentence_buffer_splits_long_text_on_clause():
    buf = SentenceBuffer(min_chars=10, max_chars=40)
    text = "one two three four five, six seven eight nine ten eleven twelve"
    chunks = buf.push(text)
    assert chunks
    assert all(len(c) <= 40 for c in chunks)
    rest = buf.flush()
    # All words are preserved (whitespace at split points is trimmed).
    assert " ".join(" ".join(chunks + rest).split()) == " ".join(text.split())


def test_sentence_buffer_flush_returns_remainder():
    buf = SentenceBuffer(min_chars=50)
    assert buf.push("short") == []
    assert buf.flush() == ["short"]
    assert buf.flush() == []


def test_missing_key_raises():
    svc = TTSStreamService(Settings(sarvam_api_key=None))

    async def _gen():
        yield "hello"

    import asyncio

    async def _run():
        async for _ in svc.stream(_gen()):
            pass

    with pytest.raises(TTSStreamError):
        asyncio.run(_run())


@pytest.mark.live
@pytest.mark.asyncio
async def test_live_streaming_tts_emits_audio_chunks():
    svc = TTSStreamService()

    async def _text():
        yield "Hello! This is Sage."
        yield " Let us learn something new today."

    chunks = 0
    done = None
    async for event in svc.stream(_text(), language_code="en-IN"):
        if event["type"] == "audio":
            chunks += 1
            assert event["content_type"] == "audio/pcm"
            assert event["data"]
        elif event["type"] == "done":
            done = event
    assert chunks > 0
    assert done is not None
    assert done["chunks"] == chunks
    assert done["first_chunk_ms"] is not None
