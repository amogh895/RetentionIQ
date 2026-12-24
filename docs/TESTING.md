# RetentionIQ Testing & QA Guide

## 1. Backend Test Suite (`pytest`)
Test suites located in `tests/`:
- `tests/test_security_and_multitenancy.py`: Unauthenticated rejection (`401`), multi-tenant registration/login, cross-organization campaign isolation, `X-Organization-ID` spoofing rejection (`403`), and RBAC enforcement (`viewer` blocked from mutations).
- `tests/test_ml_and_analytics.py`: All 5 industry adapters (`Telecom`, `SaaS`, `E-commerce`, `Banking`, `EdTech`), PyTorch reproducibility & early stopping, T-Learner uplift Qini/AUUC evaluation, and MLOps monitoring/registry endpoints.
- `tests/test_agents_and_integrations.py`: Prompt-injection sanitization, 5-node LangGraph workflow generation, human approval enforcement, idempotent CRM/Email/n8n mock execution, and outcome tracking.

Run all backend tests:
```bash
pytest -v tests/
```

## 2. Frontend Typecheck & Production Build
```bash
cd frontend
npx tsc --noEmit
npm run build
```

## 3. CI/CD Pipeline
`.github/workflows/ci.yml` executes Alembic migrations, `pytest -v tests/`, `tsc --noEmit`, and `npm run build` on pushes and pull requests to `main`.
