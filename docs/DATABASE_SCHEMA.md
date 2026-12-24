# RetentionIQ Database Schema & Migrations

## 1. Engine & Connection Configuration
- **Production**: PostgreSQL 16 (`DATABASE_URL=postgresql+psycopg2://...`) with SQLAlchemy connection pooling (`pool_size=10`, `max_overflow=20`, `pool_pre_ping=True`, `pool_recycle=1800`).
- **Local Development**: SQLite fallback (`backend/artifacts/retentioniq.db`) preserving full schema compatibility.
- **Migrations**: Managed with Alembic (`alembic.ini`, `alembic/env.py`, `alembic/versions/0001_enterprise_schema.py`).

## 2. Core Tables
1. `organizations`: Tenant workspaces (`id`, `name`, `slug` unique, `industry`, `created_at`).
2. `users`: Authenticated user accounts (`id`, `email` unique, `full_name`, `password_hash`, `is_active`, `created_at`).
3. `organization_memberships`: Many-to-many org membership + RBAC role (`admin`, `manager`, `analyst`, `viewer`), unique `(org_id, user_id)`.
4. `dataset_ingestions`: Tenant CSV upload & quality audit records (`org_id`, `filename`, `industry`, `row_count`, `duplicates_removed`, `missing_imputed`, `champion_model`, `baseline_churn_rate`).
5. `retention_campaigns`: Segment-targeted retention campaigns & projected ROI (`org_id`, `name`, `target_segment`, `offer_type`, `budget`, `target_count`, `projected_savings`, `status`).
6. `workflow_approvals`: LangGraph agent state, email drafts, n8n payload, `idempotency_key`, `execution_attempts`, `status`, `outcome`, `approved_by_user_id`.
7. `model_registry`: Versioned champion/challenger/archived models linked to MLflow run IDs (`org_id`, `model_name`, `version`, `stage`, `industry`, `metrics_json`, `mlflow_run_id`).
8. `integration_events`: Idempotent CRM, Email, and n8n dispatch log (`org_id`, `provider`, `event_type`, `idempotency_key`, `status`, `attempts`).
9. `audit_logs`: Correlation-ID-linked security audit trail (`org_id`, `user_id`, `action`, `resource_type`, `resource_id`, `correlation_id`).

## 3. Running Migrations
```bash
alembic upgrade head
```
