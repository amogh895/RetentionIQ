---
title: RetentionIQ
emoji: 📊
colorFrom: indigo
colorTo: purple
sdk: docker
app_port: 8000
pinned: false
---

# RetentionIQ — Enterprise AI-Powered Customer Retention & Intelligence Platform

RetentionIQ is a multi-tenant, full-stack AI-powered Customer Retention & Intelligence Platform that combines **Supervised Machine Learning**, **Deep Learning (PyTorch TabularResNet & Autoencoder)**, **Unsupervised Learning (K-Means, PCA, Isolation Forest)**, **Explainable AI (SHAP & Integrated Gradients)**, **Survival Analysis & CLV Intelligence**, **T-Learner Uplift Modelling**, and **LangGraph Agentic Automation** behind a unified Next.js 15 business dashboard and FastAPI backend.

---

## Key Capabilities

- **Multi-Tenant Security & RBAC**: JWT authentication (`PyJWT` + `bcrypt`), organization memberships (`admin`, `manager`, `analyst`, `viewer`), sliding-window rate limiting, audit logging, and PostgreSQL Row-Level Security (RLS) policies.
- **Multi-Industry Data Ingestion & Adapters**: Schema validation, cleaning, and feature engineering for `Telecom`, `SaaS`, `E-commerce`, `Banking`, and `EdTech` datasets.
- **ML Intelligence Engine & Lifecycle (MLflow)**:
  - Automated champion selection across Logistic Regression, Random Forest, XGBoost, LightGBM, and PyTorch `TabularResNet` (with early stopping and class-imbalance weighting).
  - MLflow experiment tracking, `model_registry` versioning, champion/challenger promotion, rollback, PSI feature/prediction drift monitoring, and controlled retraining.
- **Explainable AI & Predictive Analytics**:
  - Customer-level SHAP / Integrated Gradients risk drivers, Kaplan-Meier survival curves, 24-month CLV & revenue-at-risk estimates, T-Learner uplift evaluation (Qini & AUUC), cohort retention, and 6-month retention/revenue forecasting.
- **Agentic AI & Workflow Automation**:
  - 5-node LangGraph workflow with prompt-injection sanitization, structured output validation, idempotency keys, human-in-the-loop approval, and HMAC-SHA256 signed n8n / CRM / Email integration dispatchers (with local mock fallback).
- **8-Module Interactive Business Dashboard** (`Next.js 15` + `TypeScript` + `Tailwind CSS` + `Apache ECharts` + `TanStack Table` + `Motion`).

---

## Project Structure

```text
RetentionIQ/
├── alembic/                    # Alembic database migrations & PostgreSQL RLS policies
├── backend/
│   ├── adapters.py             # Multi-industry schema contracts & feature adapters
│   ├── agents.py               # 5-node LangGraph retention workflow & sanitization
│   ├── analytics_engine.py     # Survival, CLV, T-Learner uplift, cohorts & forecasting
│   ├── config.py               # Paths & application configuration
│   ├── database.py             # SQLAlchemy engine, pooling & RLS session context
│   ├── db_models.py            # Multi-tenant ORM models & indexes
│   ├── dl_model.py             # PyTorch TabularResNet & Autoencoder
│   ├── integrations.py         # n8n / CRM / Email dispatchers with HMAC-SHA256
│   ├── main.py                 # FastAPI app (/api/v1 & static Next.js export)
│   ├── ml_engine.py            # Per-tenant ML orchestration & controlled retraining
│   ├── mlops.py                # MLflow tracking, registry, rollback & PSI drift
│   ├── observability.py        # JSON structured logging, correlation IDs & metrics
│   ├── schemas.py              # Pydantic request/response schemas
│   └── security.py             # bcrypt, PyJWT, RBAC, rate limiting & audit logs
├── docs/                       # Security, Schema, ML Lifecycle, Deployment, Testing docs
├── frontend/                   # Next.js 15 TypeScript dashboard & AuthGate
├── tests/                      # Pytest security, ML/analytics & agent workflow suites
├── 03_DATA_REFERENCE/          # Default IBM Telco reference dataset & data dictionary
├── Dockerfile                  # Multi-stage non-root production container
├── docker-compose.yml          # PostgreSQL 16 + RetentionIQ stack
└── .github/workflows/ci.yml    # CI pipeline (pytest, Next.js build, Trivy/Docker)
```

---

## Quick Start

### Local Development
```bash
alembic upgrade head
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
Open `http://127.0.0.1:8000/` and sign in with the seeded demo admin (`admin@retentioniq.ai` / `RetentionIQ!2026`).

### Docker Compose (PostgreSQL + App)
```bash
cp .env.example .env
# Set strong JWT_SECRET_KEY, POSTGRES_PASSWORD, and WEBHOOK_SIGNING_SECRET in .env
docker compose up --build -d
```

### Running Tests & Frontend Build
```bash
pytest -v tests/
cd frontend && npm run build
```

---

## Documentation
- [Security & Multi-Tenancy](docs/SECURITY.md)
- [Database Schema & Migrations](docs/DATABASE_SCHEMA.md)
- [ML Model Lifecycle & Monitoring](docs/ML_MODEL_LIFECYCLE.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Testing Guide](docs/TESTING.md)
- [Enterprise Readiness Report](docs/ENTERPRISE_READINESS_REPORT.md)
