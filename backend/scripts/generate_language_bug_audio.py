"""Generate the 'language mixing' bug audio for reference.

This reproduces the old behaviour where Sage spoke the ENTIRE explanation in
the target language (Kannada) instead of keeping explanations in English and
only the phrase/manuscript in Kannada.

It writes a WAV clip to scripts/_bug_language_mixing.wav. It does NOT change
any application code — it only calls Sarvam Bulbul directly, the same way the
old lesson prompt produced speech.

Run from the backend folder:
    .venv\\Scripts\\python.exe scripts\\generate_language_bug_audio.py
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

OUT_PATH = Path(__file__).resolve().parent / "_bug_language_mixing.wav"

# The bug: the whole explanation is in Kannada, not just the phrase.
BUG_TEXT = (
    "ಇಂದು ನಾವು ಕನ್ನಡದಲ್ಲಿ ಅಭಿನಂದನೆಗಳನ್ನು ಕಲಿಯುತ್ತೇವೆ. "
    "ನಮಸ್ಕಾರ ಎಂದರೆ ಹಲೋ. "
    "ನೀವು ಯಾರನ್ನಾದರೂ ಭೇಟಿಯಾದಾಗ ನಮಸ್ಕಾರ ಎಂದು ಹೇಳಿ."
)

# The voice used for Kannada lessons.
LANGUAGE_CODE = "kn-IN"
SPEAKER = "chaitra_kn_conversation"
MODEL = "bulbul:v4-flash"

try:
    client = SarvamAI(api_subscription_key=api_key)

    response = client.text_to_speech.convert(
        text=BUG_TEXT,
        language_code=LANGUAGE_CODE,
        speaker=SPEAKER,
        model=MODEL,
        output_audio_codec="wav",
    )

    if not response.audios:
        raise RuntimeError("TTS returned no audio.")

    audio_bytes = base64.b64decode(response.audios[0])
    OUT_PATH.write_bytes(audio_bytes)

    print("PASS: bug audio generated.")
    print("Model:", MODEL)
    print("Speaker:", SPEAKER)
    print("Language:", LANGUAGE_CODE)
    print("Audio bytes:", len(audio_bytes))
    print("Saved to:", OUT_PATH)
    print("Request id:", response.request_id)

except Exception as exc:
    print("FAIL: TTS request failed.")
    print(type(exc).__name__, str(exc))
    raise
