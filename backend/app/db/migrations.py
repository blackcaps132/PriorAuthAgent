"""Lightweight SQLite schema migrations for the PoC database.

SQLAlchemy's ``create_all`` only creates missing tables, so an existing
``app.db`` keeps its old column layout. These helpers bring such a database up
to date without requiring the user to delete and reseed it.
"""

import logging
from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

# table -> (column name, SQLite column definition)
ADDITIVE_COLUMNS = {
    "cases": [
        ("member_id", "VARCHAR"),
        ("provider_name", "VARCHAR"),
        ("provider_npi", "VARCHAR"),
    ],
    "appeals": [
        ("cycle_count", "INTEGER DEFAULT 0"),
    ],
    "cost_estimates": [
        ("authorization_number", "VARCHAR"),
        ("estimated_at", "VARCHAR"),
    ],
    "documents": [
        ("requirement_id", "VARCHAR"),
        ("document_date", "VARCHAR"),
        ("body_part", "VARCHAR"),
    ],
}


def _existing_columns(inspector, table: str):
    try:
        return {c["name"]: c for c in inspector.get_columns(table)}
    except Exception:
        return {}


def _add_missing_columns(engine: Engine) -> None:
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    with engine.begin() as conn:
        for table, columns in ADDITIVE_COLUMNS.items():
            if table not in tables:
                continue
            existing = _existing_columns(inspector, table)
            for name, ddl in columns:
                if name in existing:
                    continue
                logger.info("Migrating %s: adding column %s", table, name)
                conn.execute(text(f'ALTER TABLE "{table}" ADD COLUMN "{name}" {ddl}'))


def _relax_case_procedure_not_null(engine: Engine) -> None:
    """Rebuild ``cases`` when ``procedure_id`` is still declared NOT NULL.

    The procedure is optional on the case form because it may only be known
    from the clinical note, so the column has to accept NULL.
    """
    inspector = inspect(engine)
    if "cases" not in inspector.get_table_names():
        return

    columns = inspector.get_columns("cases")
    procedure_col = next((c for c in columns if c["name"] == "procedure_id"), None)
    if procedure_col is None or procedure_col.get("nullable", True):
        return

    column_names = [c["name"] for c in columns]
    column_list = ", ".join(f'"{name}"' for name in column_names)

    logger.info("Migrating cases: relaxing procedure_id NOT NULL constraint")
    # SQLite cannot drop a NOT NULL constraint in place, so the table is rebuilt.
    # AUTOCOMMIT is required because PRAGMA statements cannot run inside the
    # transaction SQLAlchemy would otherwise open automatically.
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        conn.execute(text("PRAGMA foreign_keys=OFF"))
        try:
            conn.execute(text('ALTER TABLE "cases" RENAME TO "cases_legacy"'))
            conn.execute(text(
                """
                CREATE TABLE "cases" (
                    id VARCHAR NOT NULL PRIMARY KEY,
                    created_at DATETIME,
                    updated_at DATETIME,
                    patient_id VARCHAR NOT NULL REFERENCES patients(id),
                    payer_id VARCHAR NOT NULL REFERENCES payers(id),
                    procedure_id VARCHAR REFERENCES procedures(id),
                    member_id VARCHAR,
                    provider_name VARCHAR,
                    provider_npi VARCHAR,
                    status VARCHAR NOT NULL
                )
                """
            ))
            conn.execute(text(
                f'INSERT INTO "cases" ({column_list}) SELECT {column_list} FROM "cases_legacy"'
            ))
            conn.execute(text('DROP TABLE "cases_legacy"'))
            conn.execute(text('CREATE INDEX IF NOT EXISTS ix_cases_id ON "cases" (id)'))
        except Exception:
            logger.exception("Failed to relax cases.procedure_id constraint; restoring the original table")
            # Put the original table back so the application still starts.
            try:
                conn.execute(text('DROP TABLE IF EXISTS "cases"'))
                conn.execute(text('ALTER TABLE "cases_legacy" RENAME TO "cases"'))
            except Exception:
                logger.exception("Could not restore the original cases table")
            raise
        finally:
            conn.execute(text("PRAGMA foreign_keys=ON"))


def run_migrations(engine: Engine) -> None:
    """Apply all pending schema migrations. Safe to call on every startup."""
    try:
        _relax_case_procedure_not_null(engine)
        _add_missing_columns(engine)
    except Exception:
        logger.exception("Database migration failed; continuing with existing schema")
