# RetentionIQ Deployment Guide

## 1. Environment Variables
Copy `.env.example` to `.env` and configure:
- `RETENTIONIQ_JWT_SECRET`: 32+ character random signing key (required in production).
- `DATABASE_URL`: PostgreSQL connection string (`postgresql+psycopg2://user:pass@host:5432/retentioniq`). Leave unset for local SQLite.
- `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, `CRM_WEBHOOK_URL`, `CRM_WEBHOOK_SECRET`, `EMAIL_WEBHOOK_URL`, `EMAIL_WEBHOOK_SECRET`: Optional external endpoints (mock adapters run locally when unset).

## 2. Local Single-Server Run
```bash
pip install -r backend/requirements.txt
alembic upgrade head
cd frontend && npm ci && npm run build && cd ..
python run_app.py
```
Open `http://127.0.0.1:8000/`. Demo Admin credentials: `admin@retentioniq.ai` / `RetentionIQ!2026`.

## 3. Docker Compose (PostgreSQL 16 + FastAPI + Next.js + n8n)
```bash
docker compose up --build -d
```
- The multi-stage `Dockerfile` builds the Next.js static export, installs Python dependencies, switches to non-root user `retentioniq`, runs `alembic upgrade head`, and starts Uvicorn with a `/api/v1/health` `HEALTHCHECK`.

## 4. Backup & Recovery (PostgreSQL)
```bash
# Backup
docker compose exec postgres pg_dump -U retentioniq retentioniq > retentioniq_backup.sql

# Restore
cat retentioniq_backup.sql | docker compose exec -T postgres psql -U retentioniq retentioniq
```
