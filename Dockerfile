# Stage 1: Build Next.js Static Export
FROM node:22-alpine AS frontend-builder
WORKDIR /frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Production Python FastAPI + ML Runtime
FROM python:3.11-slim AS runtime
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends build-essential libgomp1 curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --shell /bin/bash retentioniq

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend ./backend
COPY alembic.ini ./alembic.ini
COPY alembic ./alembic
COPY 03_DATA_REFERENCE ./03_DATA_REFERENCE
COPY 02_ANALYSIS/supporting_analysis/pipeline_metrics.json ./02_ANALYSIS/supporting_analysis/pipeline_metrics.json
COPY run_app.py ./run_app.py
COPY --from=frontend-builder /frontend/out ./frontend/out

RUN chown -R retentioniq:retentioniq /app
USER retentioniq

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -f http://127.0.0.1:${PORT:-8000}/api/v1/health || exit 1

CMD ["sh", "-c", "alembic upgrade head && uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
