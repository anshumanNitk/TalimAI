"""Smoke test for Sarvam Saaras v4 speech-to-text.

Transcribes the WAV produced by the TTS smoke test. Never prints the API key.
"""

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

AUDIO_PATH = Path(__file__).resolve().parent / "_smoke_tts.wav"
if not AUDIO_PATH.exists():
    print("FAIL: run sarvam_tts_smoke_test.py first to create _smoke_tts.wav")
    sys.exit(1)

try:
    client = SarvamAI(api_subscription_key=api_key)

    with AUDIO_PATH.open("rb") as audio_file:
        response = client.speech_to_text.transcribe(
            file=audio_file,
            model="saaras:v4",
            mode="transcribe",
            language_code="en-IN",
        )

    print("PASS: Saaras STT request succeeded.")
    print("Model: saaras:v4")
    print("Mode: transcribe")
    print("Language: en-IN")
    print("Transcript:", response.transcript)
    print("Detected language:", response.language_code)
    print("Request id:", response.request_id)

except Exception as exc:
    print("FAIL: Saaras STT request failed.")
    print(type(exc).__name__, str(exc))
    raise
