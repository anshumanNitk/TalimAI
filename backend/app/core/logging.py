"""Logging setup.

Logs request/agent metadata only. Never log API keys, credentials or raw
environment values.
"""

import logging


def configure_logging(debug: bool = False) -> None:
    level = logging.DEBUG if debug else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    # Keep third-party HTTP client logs quieter unless debugging.
    if not debug:
        logging.getLogger("httpx").setLevel(logging.WARNING)
