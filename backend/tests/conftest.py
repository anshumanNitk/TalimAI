"""Shared pytest fixtures."""

import pytest

from app.core.config import get_settings


@pytest.fixture
def enable_auth(monkeypatch):
    """Enable real authentication for tests that exercise auth behaviour.

    Auth is disabled by default for the POC (every request resolves to a demo
    learner). Tests that verify login/token/ownership behaviour opt in here.
    """
    monkeypatch.setenv("AUTH_ENABLED", "true")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()
