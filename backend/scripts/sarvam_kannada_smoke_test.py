"""Smoke test for Kannada (kn-IN) Bulbul TTS + Saaras STT round-trip."""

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

OUT_PATH = Path(__file__).resolve().parent / "_smoke_tts_kn.wav"

try:
    client = SarvamAI(api_subscription_key=api_key)

    tts = client.text_to_speech.convert(
        text="ನಮಸ್ಕಾರ, ಇದು ತಾಲೀಮ್ ಧ್ವನಿ ಪರೀಕ್ಷೆ.",
        language_code="kn-IN",
        speaker="shubh_en_ads",
        model="bulbul:v4-flash",
        output_audio_codec="wav",
    )
    audio_bytes = base64.b64decode(tts.audios[0])
    OUT_PATH.write_bytes(audio_bytes)
    print("PASS: Kannada TTS succeeded. Audio bytes:", len(audio_bytes))

    with OUT_PATH.open("rb") as audio_file:
        stt = client.speech_to_text.transcribe(
            file=audio_file,
            model="saaras:v4",
            mode="transcribe",
            language_code="kn-IN",
        )
    print("PASS: Kannada STT succeeded.")
    print("Transcript:", stt.transcript)
    print("Detected language:", stt.language_code)

except Exception as exc:
    print("FAIL: Kannada voice smoke test failed.")
    print(type(exc).__name__, str(exc))
    raise
