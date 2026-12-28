"""Streaming text-to-speech over the Sarvam Bulbul WebSocket.

The backend owns the Sarvam connection (the API key never reaches the browser).
Text is buffered until a sentence/phrase boundary, then sent to Bulbul in small
chunks; audio chunks are forwarded to the caller as soon as they arrive.

Audio is requested as raw PCM (``linear16``) so each chunk is a slice of one
continuous stream — the browser can queue and play them back-to-back without
container headers. The complete-file TTS path in ``voice_service`` remains the
fallback when streaming fails.
"""

from __future__ import annotations

import asyncio
import base64
import logging
import re
import time
from typing import AsyncIterator

from sarvamai import AsyncSarvamAI

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)

# Sentence/phrase boundaries for buffering streamed LLM text.
_SENTENCE_END = re.compile(r"[.!?।॥\n]+")
_CLAUSE_END = re.compile(r"[,;:—–-]+")
_MAX_CHUNK_CHARS = 480  # Sarvam recommends < 500 chars per message


class TTSStreamError(RuntimeError):
    """Raised when the streaming TTS connection fails."""


class SentenceBuffer:
    """Accumulates streamed text and emits speakable chunks at boundaries."""

    def __init__(self, *, min_chars: int = 24, max_chars: int = _MAX_CHUNK_CHARS) -> None:
        self._buf = ""
        self._min_chars = min_chars
        self._max_chars = max_chars

    def push(self, text: str) -> list[str]:
        """Add text and return any complete chunks ready to synthesize."""
        self._buf += text
        return self._drain(final=False)

    def flush(self) -> list[str]:
        """Return whatever remains in the buffer."""
        return self._drain(final=True)

    def _drain(self, *, final: bool) -> list[str]:
        out: list[str] = []
        while True:
            chunk = self._next_chunk(final=final)
            if not chunk:
                break
            out.append(chunk)
        return out

    def _next_chunk(self, *, final: bool) -> str | None:
        buf = self._buf
        if not buf.strip():
            if final:
                self._buf = ""
            return None

        # Prefer a sentence boundary once we have enough text.
        if len(buf) >= self._min_chars or final:
            match = _SENTENCE_END.search(buf)
            if match and (match.end() >= self._min_chars or final):
                chunk = buf[: match.end()].strip()
                self._buf = buf[match.end() :]
                return chunk or None

        # Otherwise split on a clause boundary if the buffer is getting long.
        if len(buf) >= self._max_chars:
            match = _CLAUSE_END.search(buf)
            if match:
                chunk = buf[: match.end()].strip()
                self._buf = buf[match.end() :]
                return chunk or None
            chunk = buf[: self._max_chars].strip()
            self._buf = buf[self._max_chars :]
            return chunk or None

        if final:
            chunk = buf.strip()
            self._buf = ""
            return chunk or None
        return None


class TTSStreamService:
    """Manages a Bulbul WebSocket session for one utterance stream."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def _require_key(self) -> str:
        if not self._settings.has_sarvam_key:
            raise TTSStreamError("SARVAM_API_KEY is not configured.")
        assert self._settings.sarvam_api_key is not None
        return self._settings.sarvam_api_key.get_secret_value()

    async def stream(
        self,
        text_chunks: AsyncIterator[str],
        *,
        language_code: str | None = None,
        speaker: str | None = None,
    ) -> AsyncIterator[dict]:
        """Stream audio for a stream of text chunks.

        Yields dicts:
          {"type": "audio", "data": <base64 pcm>, "content_type": "audio/pcm"}
          {"type": "done", "chunks": n, "first_chunk_ms": ms, "total_ms": ms}
        Raises ``TTSStreamError`` on connection/API failure so the caller can
        fall back to complete-file TTS.
        """
        key = self._require_key()
        settings = self._settings
        client = AsyncSarvamAI(api_subscription_key=key)
        audio_queue: asyncio.Queue[dict | None] = asyncio.Queue()
        started = time.perf_counter()
        first_chunk_ms: float | None = None
        chunk_count = 0
        error: BaseException | None = None

        async with client.text_to_speech_streaming.connect(
            model=settings.sarvam_tts_model,
            send_completion_event="true",
        ) as ws:
            logger.info("tts_stream_connected model=%s", settings.sarvam_tts_model)
            flushed = asyncio.Event()

            async def reader() -> None:
                nonlocal first_chunk_ms, chunk_count, error
                try:
                    async for msg in ws:
                        mtype = getattr(msg, "type", None)
                        if mtype == "audio":
                            data = msg.data
                            if first_chunk_ms is None:
                                first_chunk_ms = (time.perf_counter() - started) * 1000
                                logger.info(
                                    "tts_stream_first_chunk ms=%.0f", first_chunk_ms
                                )
                            chunk_count += 1
                            await audio_queue.put(
                                {
                                    "type": "audio",
                                    "data": data.audio,
                                    "content_type": data.content_type,
                                }
                            )
                        elif mtype == "event":
                            event_type = getattr(msg.data, "event_type", "?")
                            logger.info("tts_stream_event type=%s", event_type)
                            # The server keeps the socket open after the final
                            # audio chunk; stop once our flush has completed.
                            if event_type == "final" and flushed.is_set():
                                break
                        elif mtype == "error":
                            error = TTSStreamError(
                                f"Bulbul error: {getattr(msg.data, 'message', 'unknown')}"
                            )
                            logger.warning("tts_stream_error message=%s", error)
                            break
                except Exception as exc:  # noqa: BLE001
                    error = exc
                    logger.warning("tts_stream_reader_failed error=%s", exc)
                finally:
                    await audio_queue.put(None)

            reader_task = asyncio.create_task(reader())

            async def sender() -> None:
                try:
                    lang = language_code or settings.sarvam_tts_language
                    resolved_speaker = speaker or settings.sarvam_tts_speaker_by_language.get(
                        lang, settings.sarvam_tts_speaker
                    )
                    await ws.configure(
                        target_language_code=lang,
                        speaker=resolved_speaker,
                        output_audio_codec=settings.sarvam_tts_stream_codec,
                        speech_sample_rate=settings.sarvam_tts_stream_sample_rate,
                        min_buffer_size=settings.sarvam_tts_stream_min_buffer_size,
                        max_chunk_length=settings.sarvam_tts_stream_max_chunk_length,
                        pace=settings.sarvam_tts_pace,
                        pitch=settings.sarvam_tts_pitch,
                        loudness=settings.sarvam_tts_loudness,
                        temperature=settings.sarvam_tts_temperature,
                    )
                    # Send the whole utterance in ONE convert() call. Splitting a
                    # single sentence into several convert() calls makes Bulbul
                    # restart its prosody per chunk, which sounds like the pace
                    # speeding up mid-sentence. One call keeps the pace steady.
                    full_text = ""
                    async for text in text_chunks:
                        full_text += text
                    full_text = full_text.strip()
                    if full_text:
                        await ws.convert(full_text)
                    await ws.flush()
                    flushed.set()
                except Exception as exc:  # noqa: BLE001
                    logger.warning("tts_stream_sender_failed error=%s", exc)
                    flushed.set()

            sender_task = asyncio.create_task(sender())

            try:
                while True:
                    item = await audio_queue.get()
                    if item is None:
                        break
                    yield item
            finally:
                sender_task.cancel()
                reader_task.cancel()
                await asyncio.gather(sender_task, reader_task, return_exceptions=True)

        if error is not None:
            raise TTSStreamError(str(error))

        total_ms = (time.perf_counter() - started) * 1000
        logger.info(
            "tts_stream_done chunks=%s first_chunk_ms=%s total_ms=%.0f",
            chunk_count,
            f"{first_chunk_ms:.0f}" if first_chunk_ms is not None else "n/a",
            total_ms,
        )
        yield {
            "type": "done",
            "chunks": chunk_count,
            "first_chunk_ms": first_chunk_ms,
            "total_ms": total_ms,
        }


def get_tts_stream_service() -> TTSStreamService:
    return TTSStreamService()
