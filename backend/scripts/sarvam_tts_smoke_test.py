"""Smoke test for Sarvam Bulbul v4 Flash text-to-speech.

Generates a short WAV clip and writes it to scripts/_smoke_tts.wav so the STT
smoke test can reuse it. Never prints the API key.
"""

import base64
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from sarvamai import SarvamAI

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(ROOT_ENV)

api_key = os.getenv("SARVAM_API_KEY")
if not api_key:
    print("FAIL: SARVAM_API_KEY is not configured.")
    sys.exit(1)

OUT_PATH = Path(__file__).resolve().parent / "_smoke_tts.wav"

try:
    client = SarvamAI(api_subscription_key=api_key)

    response = client.text_to_speech.convert(
        text="Hello, this is a short test of the Talim voice.",
        language_code="en-IN",
        speaker="shubh_en_ads",
        model="bulbul:v4-flash",
        output_audio_codec="wav",
    )

    if not response.audios:
        raise RuntimeError("TTS returned no audio.")

    audio_bytes = base64.b64decode(response.audios[0])
    OUT_PATH.write_bytes(audio_bytes)

    print("PASS: Bulbul TTS request succeeded.")
    print("Model: bulbul:v4-flash")
    print("Speaker: shubh_en_ads")
    print("Language: en-IN")
    print("Audio bytes:", len(audio_bytes))
    print("Saved to:", OUT_PATH.name)
    print("Request id:", response.request_id)

except Exception as exc:
    print("FAIL: Bulbul TTS request failed.")
    print(type(exc).__name__, str(exc))
    raise
