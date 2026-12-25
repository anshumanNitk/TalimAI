import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from langchain_sarvam import ChatSarvam

# Load the workspace-root .env (never print its contents).
ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(ROOT_ENV)

api_key = os.getenv("SARVAM_API_KEY")
if not api_key:
    print("FAIL: SARVAM_API_KEY is not configured.")
    sys.exit(1)

try:
    llm = ChatSarvam(
        model="sarvam-105b",
        max_tokens=256,
    )

    response = llm.invoke(
        [
            (
                "system",
                "You are a concise test assistant. Reply in one sentence.",
            ),
            (
                "human",
                "In one simple sentence, explain what a learning objective is.",
            ),
        ]
    )

    print("PASS: Sarvam chat request succeeded.")
    print("Response:", response.content)
    print("Finish reason:", response.response_metadata.get("finish_reason"))
    print("Usage metadata available:", bool(response.usage_metadata))

except Exception as exc:
    # Do not print environment variables or credentials.
    print("FAIL: Sarvam chat request failed.")
    print(type(exc).__name__, str(exc))
    raise
