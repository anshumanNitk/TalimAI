"""FastAPI application entry point."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import router as api_router
from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db import orm_models  # noqa: F401 - register models on Base.metadata
from app.db.base import Base
from app.db.session import engine

logger = logging.getLogger(__name__)

settings = get_settings()
configure_logging(settings.debug)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Ensure the database schema exists on startup (idempotent)."""
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        logger.info("db_schema_ready")
    except Exception as exc:  # noqa: BLE001 - never block startup on DB init
        logger.warning("db_schema_init_failed error=%s", exc)
    yield


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.frontend_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Return a JSON 500 that still carries CORS headers.

    Starlette's ServerErrorMiddleware builds the 500 response outside the CORS
    middleware, so without this the browser reports a CORS error instead of the
    real server error.
    """
    logger.exception("unhandled_error path=%s", request.url.path)
    origin = request.headers.get("origin")
    headers: dict[str, str] = {}
    if origin and origin in settings.frontend_origins:
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
        headers=headers,
    )


@app.get("/health")
async def health() -> dict:
    """Liveness check. Reports whether the Sarvam key is configured, never its value."""
    return {
        "status": "ok",
        "app": settings.app_name,
        "environment": settings.environment,
        "sarvam_configured": settings.has_sarvam_key,
    }
