"""Declarative base and shared column types.

``JSONType`` maps to PostgreSQL ``JSONB`` and to plain ``JSON`` on SQLite so the
same models work in production and in local development.
"""

from sqlalchemy import JSON
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase

JSONType = JSON().with_variant(JSONB(), "postgresql")


class Base(DeclarativeBase):
    pass
