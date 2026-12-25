import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from langchain_core.tools import tool
from langchain_sarvam import ChatSarvam

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"
load_dotenv(ROOT_ENV)

if not os.getenv("SARVAM_API_KEY"):
    print("FAIL: SARVAM_API_KEY is not configured.")
    sys.exit(1)


@tool
def lookup_demo_topic(topic: str) -> str:
    """Return a fixed demo description for a learning topic."""
    return f"Demo topic received: {topic}"


llm = ChatSarvam(model="sarvam-105b", max_tokens=256)
model_with_tool = llm.bind_tools([lookup_demo_topic], tool_choice="required")

result = model_with_tool.invoke(
    "Use the lookup_demo_topic tool for the topic 'quadratic functions'."
)

if not result.tool_calls:
    raise RuntimeError("Sarvam returned no tool call in the tool-calling smoke test.")

print("PASS: tool-call request produced:", result.tool_calls[0]["name"])
print("Tool args:", result.tool_calls[0].get("args"))
