from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Generator

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.config import ARTIFACTS_DIR

ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
DEFAULT_SQLITE_URL = f"sqlite:///{(ARTIFACTS_DIR / 'retentioniq_enterprise.db').as_posix()}"
_RAW_DB_URL = os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL).strip()
if _RAW_DB_URL.startswith("postgres://"):
    DATABASE_URL = _RAW_DB_URL.replace("postgres://", "postgresql+psycopg2://", 1)
elif _RAW_DB_URL.startswith("postgresql://") and "+psycopg" not in _RAW_DB_URL:
    DATABASE_URL = _RAW_DB_URL.replace("postgresql://", "postgresql+psycopg2://", 1)
else:
    DATABASE_URL = _RAW_DB_URL

IS_SQLITE = DATABASE_URL.startswith("sqlite")
connect_args = {"check_same_thread": False} if IS_SQLITE else {}

engine_kwargs: dict = {
    "connect_args": connect_args,
    "future": True,
    "pool_pre_ping": True,
}
if not IS_SQLITE:
    engine_kwargs.update(
        {
            "pool_size": int(os.getenv("DB_POOL_SIZE", "10")),
            "max_overflow": int(os.getenv("DB_MAX_OVERFLOW", "20")),
            "pool_recycle": 1800,
        }
    )

engine = create_engine(DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def init_db() -> None:
    from backend import db_models  # noqa: F401
    from sqlalchemy import inspect

    Base.metadata.create_all(bind=engine)
    # Safe additive column migration for existing SQLite / PostgreSQL databases
    insp = inspect(engine)
    if insp.has_table("organizations"):
        cols = {c["name"] for c in insp.get_columns("organizations")}
        if "currency_code" not in cols:
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE organizations ADD COLUMN currency_code VARCHAR(8)"))


def set_tenant_rls_context(db: Session, org_id: int) -> None:
    """Bind current tenant org_id for PostgreSQL Row-Level Security policies."""
    if not IS_SQLITE:
        db.execute(text("SELECT set_config('app.current_org_id', :oid, true)"), {"oid": str(int(org_id))})


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def transaction_scope(org_id: int | None = None) -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        if org_id is not None:
            set_tenant_rls_context(db, org_id)
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
