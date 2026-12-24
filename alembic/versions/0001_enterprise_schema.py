"""Enterprise multi-tenant schema with indexes and PostgreSQL RLS policies.

Revision ID: 0001_enterprise_schema
Revises:
Create Date: 2026-12-25 01:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_enterprise_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TENANT_TABLES = [
    "organization_memberships",
    "dataset_ingestions",
    "retention_campaigns",
    "workflow_approvals",
    "audit_logs",
    "model_registry",
    "integration_events",
]


def upgrade() -> None:
    bind = op.get_bind()
    from backend.database import Base
    from backend import db_models  # noqa: F401

    Base.metadata.create_all(bind=bind)

    if bind.dialect.name == "postgresql":
        for tbl in TENANT_TABLES:
            op.execute(sa.text(f"ALTER TABLE {tbl} ENABLE ROW LEVEL SECURITY"))
            op.execute(
                sa.text(
                    f"CREATE POLICY {tbl}_tenant_isolation ON {tbl} "
                    f"USING (org_id = NULLIF(current_setting('app.current_org_id', true), '')::int)"
                )
            )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for tbl in TENANT_TABLES:
            op.execute(sa.text(f"DROP POLICY IF EXISTS {tbl}_tenant_isolation ON {tbl}"))
            op.execute(sa.text(f"ALTER TABLE {tbl} DISABLE ROW LEVEL SECURITY"))

    from backend.database import Base
    from backend import db_models  # noqa: F401

    Base.metadata.drop_all(bind=bind)
