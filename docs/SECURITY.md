# RetentionIQ Security Architecture

## 1. Authentication & Session Management
- **Password Hashing**: `bcrypt` per-user salted hashing (`backend/security.py`).
- **Token Sessions**: Signed `HS256` JWTs (`PyJWT`) containing `sub` (user_id), `email`, `org_id`, `role`, `iat`, and `exp` (configurable via `RETENTIONIQ_JWT_SECRET` and `RETENTIONIQ_JWT_EXPIRE_MINUTES`).
- **Session Expiration**: Expired or invalid Bearer tokens return `HTTP 401`, triggering automatic client-side token clearing and re-authentication in `AuthGate`.

## 2. Multi-Tenant Isolation & RBAC
- **Roles**: `admin`, `manager`, `analyst`, `viewer`.
  - `viewer`: Read-only access to dashboards, customer directory, analytics, and predictions.
  - `analyst`: Upload/score datasets, create campaigns, generate LangGraph retention workflows, record outcomes.
  - `manager`: All analyst capabilities plus approving/declining external workflows and promoting/rolling back champion models.
  - `admin`: Full workspace administration including adding/managing organization members (`POST /api/v1/orgs/members`).
- **API & Engine Isolation**: Every tenant-scoped endpoint resolves `org_id` exclusively from the verified JWT (`get_current_context`). Spoofed `X-Organization-ID` headers are rejected with `HTTP 403`. Each organization receives an isolated `RetentionIQEngine` instance (`get_engine(org_id)`).
- **PostgreSQL Row-Level Security (RLS)**: Alembic migration `0001_enterprise_schema` enables `ROW LEVEL SECURITY` and creates `tenant_isolation` policies on all tenant-scoped tables using `app.current_org_id` set per-request via `set_tenant_rls_context()`.

## 3. Rate Limiting, Headers & Auditability
- **Rate Limiting**: Sliding-window limiters on `/api/v1/auth/*` (30 req/min/IP) and authenticated API routes (240 req/min/org-user).
- **Security Headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.
- **PII-Safe Audit Logging**: Security-sensitive actions (`auth.login`, `org.register`, `dataset.upload`, `workflow.approve`, `mlops.rollback`) are persisted in `audit_logs` with `X-Correlation-ID` and stripped of secrets/passwords.
- **Prompt Injection Protection**: `sanitize_untrusted_text()` strips control characters and instruction-override patterns before LangGraph agents process customer fields.
- **Webhook Signing**: Outbound n8n, CRM, and email webhooks are signed with `HMAC-SHA256` (`X-RetentionIQ-Signature`) and `X-Idempotency-Key`.
