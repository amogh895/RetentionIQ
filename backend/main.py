import io
import json
import re
from contextlib import asynccontextmanager
from typing import List, Optional

import pandas as pd
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc, select, text
from sqlalchemy.orm import Session

from backend.agents import run_retention_agent_workflow
from backend.config import FEATURES, FRONTEND_DIST_DIR, LEGACY_FRONTEND_DIST_DIR
from backend.database import SessionLocal, get_db, init_db
from backend.db_models import (
    AuditLog,
    DatasetIngestion,
    ModelRegistryRecord,
    Organization,
    OrganizationMembership,
    RetentionCampaign,
    User,
    WorkflowApproval,
)
from backend.integrations import integration_dispatcher, list_org_integration_events
from backend.ml_engine import engineer_features, get_engine
from backend.mlops import promote_or_rollback_model, register_model_version
from backend.observability import ObservabilityAndSecurityMiddleware, metrics_collector
from backend.data_quality import CURRENCY_CATALOG
from backend.schemas import (
    CampaignCreate,
    CustomerInput,
    DynamicPredictRequest,
    LoginRequest,
    MembershipCreateRequest,
    OrgCurrencyUpdateRequest,
    PredictionResponse,
    RegisterRequest,
    RemapDatasetRequest,
    SampleDatasetRequest,
    SimulationRequest,
    SimulationResponse,
    SwitchOrgRequest,
    WorkflowDecisionRequest,
    WorkflowOutcomeRequest,
)
from backend.security import (
    TenantContext,
    check_auth_rate_limit,
    create_access_token,
    get_current_context,
    hash_password,
    record_audit_log,
    require_roles,
    verify_password,
)


def _slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return base[:80]


def _seed_initial_records() -> None:
    engine = get_engine(org_id=1)
    with SessionLocal() as db:
        org = db.execute(select(Organization).where(Organization.id == 1)).scalar_one_or_none()
        if org is None:
            org = Organization(
                id=1,
                name="RetentionIQ Enterprise Workspace",
                slug="retentioniq-enterprise",
                industry="Telecom",
            )
            db.add(org)
            db.commit()

        # Seed demo admin user for local/UI sign-in
        demo_user = db.execute(select(User).where(User.email == "admin@retentioniq.ai")).scalar_one_or_none()
        if demo_user is None:
            demo_user = User(
                email="admin@retentioniq.ai",
                full_name="Enterprise Admin",
                password_hash=hash_password("RetentionIQ!2026"),
                is_active=True,
            )
            db.add(demo_user)
            db.commit()
            db.refresh(demo_user)

        mem = db.execute(
            select(OrganizationMembership).where(
                OrganizationMembership.org_id == 1,
                OrganizationMembership.user_id == demo_user.id,
            )
        ).scalar_one_or_none()
        if mem is None:
            db.add(OrganizationMembership(org_id=1, user_id=demo_user.id, role="admin"))
            db.commit()

        has_ingestion = db.execute(
            select(DatasetIngestion).where(DatasetIngestion.org_id == 1).limit(1)
        ).scalar_one_or_none()
        if has_ingestion is None:
            ov = engine.get_overview()
            dq = ov.get("data_quality", {})
            db.add(
                DatasetIngestion(
                    org_id=1,
                    filename=ov["dataset"],
                    industry=ov["industry"],
                    row_count=ov["sample_size_total"],
                    duplicates_removed=dq.get("duplicates_removed", 0),
                    missing_imputed=dq.get("missing_imputed", 0),
                    champion_model=ov["best_model"],
                    baseline_churn_rate=ov["baseline_churn_rate"],
                )
            )
            db.commit()

        has_reg = db.execute(
            select(ModelRegistryRecord).where(ModelRegistryRecord.org_id == 1).limit(1)
        ).scalar_one_or_none()
        if has_reg is None:
            ov = engine.get_overview()
            best_m = ov["best_model"]
            register_model_version(
                db=db,
                org_id=1,
                model_name=best_m,
                industry=ov["industry"],
                metrics=engine.bundle["test_evaluations"].get(best_m, {}),
                stage="champion",
                user_id=demo_user.id,
            )

        has_campaign = db.execute(
            select(RetentionCampaign).where(RetentionCampaign.org_id == 1).limit(1)
        ).scalar_one_or_none()
        if has_campaign is None:
            db.add_all(
                [
                    RetentionCampaign(
                        org_id=1,
                        name="Annual Plan Conversion Sprint",
                        target_segment="New & Vulnerable",
                        offer_type="15% 1-Year Loyalty Lock-In",
                        budget=4200.0,
                        target_count=185,
                        projected_savings=28450.0,
                        status="Active",
                    ),
                    RetentionCampaign(
                        org_id=1,
                        name="Security Bundle Stickiness Drive",
                        target_segment="Price-Sensitive High Spenders",
                        offer_type="3-Month Free Online Security + Tech Support",
                        budget=2800.0,
                        target_count=124,
                        projected_savings=19320.0,
                        status="Active",
                    ),
                ]
            )
            db.commit()

        has_wf = db.execute(
            select(WorkflowApproval).where(WorkflowApproval.org_id == 1).limit(1)
        ).scalar_one_or_none()
        if has_wf is None:
            top_custs = engine.get_customers(page=1, page_size=2)["items"]
            for c in top_custs:
                rec = engine.get_customer_record(c["customerID"])
                if rec:
                    raw_a = rec.get("raw_attributes", {})
                    top_d = [f"{k}: {v}" for k, v in list(raw_a.items())[:3]]
                    agent_out = run_retention_agent_workflow(
                        rec,
                        industry=engine.bundle.get("industry", "Telecom"),
                        top_drivers=top_d,
                        org_id=1,
                        dataset_id=(engine.bundle.get("dataset_profile") or {}).get("dataset_id", ""),
                        currency_symbol=(engine.bundle.get("currency") or {}).get("symbol", "$"),
                        has_ground_truth=bool(engine.bundle.get("has_ground_truth", True)),
                    )
                    db.add(
                        WorkflowApproval(
                            org_id=1,
                            customer_id=rec["customerID"],
                            industry=engine.bundle.get("industry", "Telecom"),
                            risk_score=rec["churn_probability"],
                            clv_at_risk=rec["revenue_at_risk"],
                            segment_name=rec["segment_name"],
                            risk_summary=agent_out["risk_summary"],
                            recommended_strategy=agent_out["recommended_strategy"],
                            draft_subject=agent_out["draft_subject"],
                            draft_message=agent_out["draft_message"],
                            n8n_payload_json=agent_out["n8n_payload_json"],
                            agent_trace_json=json.dumps(agent_out.get("agent_trace", [])),
                            idempotency_key=agent_out["idempotency_key"],
                            status="pending_approval",
                            outcome="pending",
                        )
                    )
            db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    get_engine(org_id=1)
    _seed_initial_records()
    yield


app = FastAPI(
    title="RetentionIQ Enterprise AI Platform API",
    description="Multi-Tenant Enterprise AI Customer Retention, Deep Learning, MLOps & LangGraph Automation API",
    version="2.1.0",
    lifespan=lifespan,
)

app.add_middleware(ObservabilityAndSecurityMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _record_ingestion(db: Session, org_id: int, ov: dict) -> None:
    dq = ov.get("data_quality", {})
    db.add(
        DatasetIngestion(
            org_id=org_id,
            filename=ov["dataset"],
            industry=ov["industry"],
            row_count=ov["sample_size_total"],
            duplicates_removed=dq.get("duplicates_removed", 0),
            missing_imputed=dq.get("missing_imputed", 0),
            champion_model=ov["best_model"],
            baseline_churn_rate=ov["baseline_churn_rate"],
        )
    )
    db.commit()


api_router = APIRouter()


@api_router.get("/health")
def health_check(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    engine = get_engine(org_id=1)
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "error",
        "service": "RetentionIQ Enterprise AI Backend",
        "api_version": "v1",
        "models_loaded": list(engine.bundle["models"].keys()),
    }


# ==============================================================================
# AUTHENTICATION & MULTI-TENANT RBAC
# ==============================================================================
@api_router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register_org_and_user(
    req: RegisterRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    check_auth_rate_limit(request)
    email = req.email.strip().lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none() is not None:
        raise HTTPException(status_code=400, detail="Email is already registered.")

    base_slug = _slugify(req.organization_name)
    slug = base_slug
    idx = 1
    while db.execute(select(Organization).where(Organization.slug == slug)).scalar_one_or_none() is not None:
        idx += 1
        slug = f"{base_slug}-{idx}"

    org = Organization(
        name=req.organization_name.strip(),
        slug=slug,
        industry=req.industry,
        currency_code=req.currency_code,
    )
    user = User(email=email, full_name=req.full_name.strip(), password_hash=hash_password(req.password))
    db.add_all([org, user])
    db.commit()
    db.refresh(org)
    db.refresh(user)

    db.add(OrganizationMembership(org_id=org.id, user_id=user.id, role="admin"))
    db.commit()

    # Initialize isolated tenant engine in empty state until real customer data is uploaded
    eng = get_engine(org_id=org.id)
    eng.bundle["industry"] = org.industry
    record_audit_log(db, org.id, user.id, "org.register", "organization", str(org.id), {"industry": org.industry})

    token = create_access_token(user.id, user.email, org.id, "admin")
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "org_id": org.id,
            "org_name": org.name,
            "org_industry": org.industry,
            "role": "admin",
        },
    }


@api_router.post("/auth/login")
def login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    check_auth_rate_limit(request)
    email = req.email.strip().lower()
    user = db.execute(select(User).where(User.email == email, User.is_active.is_(True))).scalar_one_or_none()
    if user is None or not verify_password(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    memberships = db.execute(
        select(OrganizationMembership).where(OrganizationMembership.user_id == user.id)
    ).scalars().all()
    if not memberships:
        raise HTTPException(status_code=403, detail="User does not belong to any organization.")

    chosen = memberships[0]
    if req.org_id is not None:
        matched = [m for m in memberships if m.org_id == req.org_id]
        if not matched:
            raise HTTPException(status_code=403, detail="Cross-organization access denied.")
        chosen = matched[0]

    org = db.execute(select(Organization).where(Organization.id == chosen.org_id)).scalar_one()
    record_audit_log(db, org.id, user.id, "auth.login", "user", str(user.id), {"role": chosen.role})
    token = create_access_token(user.id, user.email, org.id, chosen.role)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "org_id": org.id,
            "org_name": org.name,
            "org_industry": org.industry,
            "role": chosen.role,
        },
    }


@api_router.get("/auth/me")
def get_me(ctx: TenantContext = Depends(get_current_context), db: Session = Depends(get_db)):
    memberships = db.execute(
        select(OrganizationMembership, Organization)
        .join(Organization, Organization.id == OrganizationMembership.org_id)
        .where(OrganizationMembership.user_id == ctx.user_id)
    ).all()
    return {
        "user": {
            "id": ctx.user_id,
            "email": ctx.email,
            "full_name": ctx.full_name,
            "org_id": ctx.org_id,
            "org_name": ctx.org_name,
            "org_industry": ctx.org_industry,
            "role": ctx.role,
        },
        "organizations": [
            {"org_id": o.id, "name": o.name, "industry": o.industry, "role": m.role}
            for m, o in memberships
        ],
    }


@api_router.post("/auth/switch-org")
def switch_organization(
    req: SwitchOrgRequest,
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    mem = db.execute(
        select(OrganizationMembership).where(
            OrganizationMembership.user_id == ctx.user_id,
            OrganizationMembership.org_id == req.org_id,
        )
    ).scalar_one_or_none()
    if mem is None:
        raise HTTPException(status_code=403, detail="Cross-organization access denied.")
    org = db.execute(select(Organization).where(Organization.id == req.org_id)).scalar_one()
    token = create_access_token(ctx.user_id, ctx.email, org.id, mem.role)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": ctx.user_id,
            "email": ctx.email,
            "full_name": ctx.full_name,
            "org_id": org.id,
            "org_name": org.name,
            "org_industry": org.industry,
            "role": mem.role,
        },
    }


@api_router.get("/orgs/members")
def list_org_members(
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(OrganizationMembership, User)
        .join(User, User.id == OrganizationMembership.user_id)
        .where(OrganizationMembership.org_id == ctx.org_id)
    ).all()
    return [
        {"user_id": u.id, "email": u.email, "full_name": u.full_name, "role": m.role}
        for m, u in rows
    ]


@api_router.post("/orgs/members", status_code=status.HTTP_201_CREATED)
def add_org_member(
    req: MembershipCreateRequest,
    ctx: TenantContext = Depends(require_roles(["admin"])),
    db: Session = Depends(get_db),
):
    email = req.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is None:
        user = User(email=email, full_name=req.full_name.strip(), password_hash=hash_password(req.password))
        db.add(user)
        db.commit()
        db.refresh(user)
    existing = db.execute(
        select(OrganizationMembership).where(
            OrganizationMembership.org_id == ctx.org_id,
            OrganizationMembership.user_id == user.id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        existing.role = req.role
    else:
        db.add(OrganizationMembership(org_id=ctx.org_id, user_id=user.id, role=req.role))
    db.commit()
    record_audit_log(db, ctx.org_id, ctx.user_id, "org.member_added", "user", str(user.id), {"role": req.role})
    return {"user_id": user.id, "email": user.email, "full_name": user.full_name, "role": req.role}


@api_router.patch("/orgs/currency")
def update_org_currency(
    req: OrgCurrencyUpdateRequest,
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    org = db.execute(select(Organization).where(Organization.id == ctx.org_id)).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organization not found.")
    org.currency_code = req.currency_code
    db.commit()
    eng = get_engine(ctx.org_id)
    eng.bundle["currency"] = {"code": req.currency_code, "symbol": CURRENCY_CATALOG[req.currency_code]}
    record_audit_log(db, ctx.org_id, ctx.user_id, "org.currency_updated", "organization", str(org.id), {"currency_code": req.currency_code})
    return {"code": req.currency_code, "symbol": CURRENCY_CATALOG[req.currency_code]}


# ==============================================================================
# TENANT-ISOLATED OVERVIEW, DATA INGESTION & PREDICTIONS
# ==============================================================================
@api_router.get("/overview")
def get_overview(
    model_name: Optional[str] = Query(None),
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    eng = get_engine(ctx.org_id)
    org = db.execute(select(Organization).where(Organization.id == ctx.org_id)).scalar_one_or_none()
    if eng.bundle.get("is_empty") and org is not None and org.industry:
        eng.bundle["industry"] = org.industry
    ov = eng.get_overview(active_model=model_name)
    # Explicit organization currency configuration takes priority over dataset inference
    if org is not None and org.currency_code and org.currency_code in CURRENCY_CATALOG:
        ov["currency"] = {"code": org.currency_code, "symbol": CURRENCY_CATALOG[org.currency_code]}
        ov["currency_source"] = "organization_configured"
    else:
        ov["currency_source"] = "dataset_detected" if eng.bundle.get("currency") else "default"
    return ov


from backend.dataset_normalizer import merge_related_datasets
from backend.dataset_profiler import build_dataset_profile, detect_file_relationships, make_dataset_id


def _parse_uploaded_table(raw_bytes: bytes, filename: str) -> pd.DataFrame:
    low = (filename or "").lower()
    if low.endswith(".csv"):
        return pd.read_csv(io.BytesIO(raw_bytes))
    if low.endswith((".xlsx", ".xls")):
        try:
            return pd.read_excel(io.BytesIO(raw_bytes))
        except ImportError as exc:
            raise HTTPException(
                status_code=400,
                detail="Excel support requires 'openpyxl'. Please upload a .csv file or install openpyxl.",
            ) from exc
    raise HTTPException(status_code=400, detail="Please upload a valid .csv or .xlsx file.")


@api_router.post("/dataset/preview")
async def preview_dataset_schema(
    files: List[UploadFile] = File(...),
    industry: str = Form("Auto"),
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
):
    """Profile one or more uploaded CSV/Excel files and return a schema-mapping preview without modifying workspace."""
    if not files:
        raise HTTPException(status_code=400, detail="Please select at least one CSV/Excel file.")
    named_dfs: dict[str, pd.DataFrame] = {}
    for f in files:
        raw_bytes = await f.read()
        if len(raw_bytes) > 20 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"File '{f.filename}' exceeds 20 MB limit.")
        df = _parse_uploaded_table(raw_bytes, f.filename or "upload.csv")
        if len(df) == 0:
            raise HTTPException(status_code=400, detail=f"File '{f.filename}' contains zero rows.")
        named_dfs[f.filename or f"file_{len(named_dfs) + 1}.csv"] = df

    relationships = detect_file_relationships(named_dfs)
    merged_df, merge_meta = await run_in_threadpool(merge_related_datasets, named_dfs)
    combined_name = " + ".join(named_dfs.keys()) if len(named_dfs) > 1 else next(iter(named_dfs.keys()))
    dataset_id = make_dataset_id(combined_name, len(merged_df), list(merged_df.columns))
    profile = build_dataset_profile(
        merged_df,
        dataset_id=dataset_id,
        org_id=ctx.org_id,
        filename=combined_name,
        explicit_industry=industry,
        merge_metadata=merge_meta,
    )
    return {
        "filename": combined_name,
        "files": [
            {"filename": n, "rows": int(len(d)), "columns": list(d.columns)}
            for n, d in named_dfs.items()
        ],
        "relationships": relationships,
        "merge_metadata": merge_meta,
        "profile": profile,
    }


@api_router.post("/dataset/upload-multi")
async def upload_multi_dataset(
    files: List[UploadFile] = File(...),
    industry: str = Form("Auto"),
    retrain_mode: str = Form("evaluate_only"),
    join_key: Optional[str] = Form(None),
    manual_mapping_json: Optional[str] = Form(None),
    ignored_columns_json: Optional[str] = Form(None),
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    """Ingest one or more related CSV/Excel files with optional join key, manual mappings, and ignored columns."""
    if not files:
        raise HTTPException(status_code=400, detail="Please upload at least one file.")
    manual_mapping: Optional[dict] = None
    if manual_mapping_json:
        try:
            parsed = json.loads(manual_mapping_json)
            if isinstance(parsed, dict):
                manual_mapping = {str(k): str(v) for k, v in parsed.items() if v}
        except json.JSONDecodeError:
            raise HTTPException(status_code=400, detail="Invalid manual_mapping_json payload.")

    ignored_columns: Optional[list] = None
    if ignored_columns_json:
        try:
            parsed_ign = json.loads(ignored_columns_json)
            if isinstance(parsed_ign, list):
                ignored_columns = [str(x) for x in parsed_ign if x]
        except json.JSONDecodeError:
            raise HTTPException(status_code=400, detail="Invalid ignored_columns_json payload.")

    named_dfs: dict[str, pd.DataFrame] = {}
    for f in files:
        raw_bytes = await f.read()
        if len(raw_bytes) > 20 * 1024 * 1024:
            raise HTTPException(status_code=400, detail=f"File '{f.filename}' exceeds 20 MB limit.")
        df = _parse_uploaded_table(raw_bytes, f.filename or "upload.csv")
        if len(df) == 0:
            raise HTTPException(status_code=400, detail=f"File '{f.filename}' contains zero rows.")
        named_dfs[f.filename or f"file_{len(named_dfs) + 1}.csv"] = df

    try:
        merged_df, merge_meta = await run_in_threadpool(merge_related_datasets, named_dfs, join_key or None)
        combined_name = " + ".join(named_dfs.keys()) if len(named_dfs) > 1 else next(iter(named_dfs.keys()))
        engine = get_engine(ctx.org_id)
        await run_in_threadpool(
            engine.load_custom_csv,
            merged_df,
            combined_name,
            industry,
            retrain_mode,
            manual_mapping,
            ignored_columns,
            merge_meta,
        )
        ov = engine.get_overview()
        _record_ingestion(db, ctx.org_id, ov)
        record_audit_log(
            db,
            ctx.org_id,
            ctx.user_id,
            "dataset.upload_multi",
            "dataset",
            combined_name,
            {"files": list(named_dfs.keys()), "mode": merge_meta.get("mode"), "rows": len(merged_df)},
        )
        return JSONResponse(content=ov)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to process uploaded dataset(s): {exc}")


@api_router.post("/dataset/upload")
async def upload_dataset_csv(
    file: UploadFile = File(...),
    industry: str = Form("Telecom"),
    retrain_mode: str = Form("evaluate_only"),
    model_name: Optional[str] = Form(None),
    manual_mapping_json: Optional[str] = Form(None),
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")
    if retrain_mode == "promote_if_approved" and ctx.role not in {"admin", "manager"}:
        raise HTTPException(status_code=403, detail="Only admin or manager roles can promote production models.")

    manual_mapping: Optional[dict] = None
    if manual_mapping_json:
        try:
            parsed = json.loads(manual_mapping_json)
            if isinstance(parsed, dict):
                manual_mapping = {str(k): str(v) for k, v in parsed.items() if v}
        except json.JSONDecodeError:
            raise HTTPException(status_code=400, detail="Invalid manual_mapping_json payload.")

    try:
        raw_bytes = await file.read()
        if len(raw_bytes) > 20 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="CSV file size exceeds 20 MB limit.")
        df = pd.read_csv(io.BytesIO(raw_bytes))
        if len(df) == 0:
            raise HTTPException(status_code=400, detail="Uploaded CSV contains zero rows.")
        if len(df) > 50000:
            raise HTTPException(status_code=400, detail="Dataset limit is 50,000 rows per upload.")
        engine = get_engine(ctx.org_id)
        await run_in_threadpool(engine.load_custom_csv, df, file.filename, industry, retrain_mode, manual_mapping)
        ov = engine.get_overview(active_model=model_name)
        _record_ingestion(db, ctx.org_id, ov)

        if retrain_mode in {"propose_challenger", "promote_if_approved"}:
            stage = "champion" if retrain_mode == "promote_if_approved" else "challenger"
            chal = engine.challenger_bundle if stage == "challenger" and engine.challenger_bundle else engine.bundle
            best_m = chal["best_model"]
            register_model_version(
                db=db,
                org_id=ctx.org_id,
                model_name=best_m,
                industry=industry,
                metrics=chal["test_evaluations"].get(best_m, {}),
                stage=stage,
                mlflow_run_id=chal.get("mlflow_run_id", ""),
                user_id=ctx.user_id,
            )

        record_audit_log(
            db,
            ctx.org_id,
            ctx.user_id,
            "dataset.upload",
            "dataset",
            file.filename,
            {"industry": industry, "retrain_mode": retrain_mode, "rows": len(df)},
        )
        return JSONResponse(content=ov)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to process uploaded CSV: {exc}")


@api_router.post("/dataset/sample")
async def load_sample_industry(
    req: SampleDatasetRequest,
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    engine = get_engine(ctx.org_id)
    await run_in_threadpool(engine.load_industry_sample, req.industry)
    ov = engine.get_overview()
    _record_ingestion(db, ctx.org_id, ov)
    record_audit_log(db, ctx.org_id, ctx.user_id, "dataset.sample", "dataset", req.industry, {})
    return JSONResponse(content=ov)


@api_router.post("/dataset/reset")
def reset_dataset(
    model_name: Optional[str] = Query(None),
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    engine = get_engine(ctx.org_id)
    engine.reset_default_dataset()
    ov = engine.get_overview(active_model=model_name)
    _record_ingestion(db, ctx.org_id, ov)
    return ov


@api_router.get("/dataset/history")
def get_ingestion_history(
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    rows = (
        db.execute(
            select(DatasetIngestion)
            .where(DatasetIngestion.org_id == ctx.org_id)
            .order_by(desc(DatasetIngestion.id))
            .limit(15)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": r.id,
            "filename": r.filename,
            "industry": r.industry,
            "row_count": r.row_count,
            "duplicates_removed": r.duplicates_removed,
            "missing_imputed": r.missing_imputed,
            "champion_model": r.champion_model,
            "baseline_churn_rate": round(r.baseline_churn_rate * 100.0, 1),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@api_router.post("/dataset/remap")
async def remap_active_dataset(
    req: RemapDatasetRequest,
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    try:
        engine = get_engine(ctx.org_id)
        ov = await run_in_threadpool(engine.remap_active_dataset, req.industry, req.manual_mapping)
        record_audit_log(
            db,
            ctx.org_id,
            ctx.user_id,
            "dataset.remap",
            "dataset",
            str(ov.get("dataset", "")),
            {"industry": ov.get("industry"), "overrides": len(req.manual_mapping)},
        )
        return JSONResponse(content=ov)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))


@api_router.get("/simulator/schema")
def get_simulator_schema(
    ctx: TenantContext = Depends(get_current_context),
):
    return get_engine(ctx.org_id).get_simulator_schema()


@api_router.post("/predict/dynamic")
def predict_dynamic(
    req: DynamicPredictRequest,
    ctx: TenantContext = Depends(get_current_context),
):
    import time

    t0 = time.perf_counter()
    try:
        res = get_engine(ctx.org_id).predict_dynamic(req.features, model_name=req.model_name)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    metrics_collector.record_inference((time.perf_counter() - t0) * 1000.0)
    return res


@api_router.post("/predict", response_model=PredictionResponse)
def predict_customer(
    payload: CustomerInput,
    ctx: TenantContext = Depends(get_current_context),
):
    import time

    t0 = time.perf_counter()
    res = get_engine(ctx.org_id).predict_customer(payload)
    metrics_collector.record_inference((time.perf_counter() - t0) * 1000.0)
    return res


@api_router.post("/simulate-threshold", response_model=SimulationResponse)
def simulate_threshold(
    req: SimulationRequest,
    ctx: TenantContext = Depends(get_current_context),
):
    return get_engine(ctx.org_id).simulate_policy(req)


@api_router.get("/customers")
def list_customers(
    model_name: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    risk_tier: Optional[str] = Query("all"),
    contract: Optional[str] = Query("all"),
    decile: Optional[str] = Query("all"),
    segment: Optional[str] = Query("all"),
    anomaly_only: bool = Query(False),
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=5, le=100),
    ctx: TenantContext = Depends(get_current_context),
):
    return get_engine(ctx.org_id).get_customers(
        model_name=model_name,
        search=search,
        risk_tier=risk_tier,
        contract=contract,
        decile=decile,
        segment=segment,
        anomaly_only=anomaly_only,
        page=page,
        page_size=page_size,
    )


@api_router.post("/batch-predict")
async def batch_predict(
    file: UploadFile = File(...),
    model_name: Optional[str] = Form(None),
    threshold: float = Form(0.21),
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")
    try:
        raw_bytes = await file.read()
        df = pd.read_csv(io.BytesIO(raw_bytes))
        if len(df) == 0:
            raise HTTPException(status_code=400, detail="Uploaded CSV contains zero rows.")
        if len(df) > 25000:
            raise HTTPException(status_code=400, detail="Batch limit is 25,000 rows per upload.")
        result = get_engine(ctx.org_id).score_batch_dataframe(df, model_name=model_name, threshold=threshold)
        return JSONResponse(content=result)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Batch scoring failed: {exc}")


# ==============================================================================
# MLOPS: MODEL REGISTRY, DRIFT MONITORING, PROMOTION & ROLLBACK
# ==============================================================================
@api_router.get("/mlops/registry")
def list_model_registry(
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    rows = (
        db.execute(
            select(ModelRegistryRecord)
            .where(ModelRegistryRecord.org_id == ctx.org_id)
            .order_by(desc(ModelRegistryRecord.version))
            .limit(20)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": r.id,
            "model_name": r.model_name,
            "version": r.version,
            "stage": r.stage,
            "industry": r.industry,
            "metrics": json.loads(r.metrics_json or "{}"),
            "mlflow_run_id": r.mlflow_run_id,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@api_router.get("/mlops/monitoring")
def get_monitoring(ctx: TenantContext = Depends(get_current_context)):
    return get_engine(ctx.org_id).get_monitoring()


@api_router.post("/mlops/promote-challenger")
def promote_staged_challenger(
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    eng = get_engine(ctx.org_id)
    try:
        ov = eng.promote_challenger()
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    best_m = ov["best_model"]
    rec = register_model_version(
        db=db,
        org_id=ctx.org_id,
        model_name=best_m,
        industry=ov["industry"],
        metrics=eng.bundle["test_evaluations"].get(best_m, {}),
        stage="champion",
        mlflow_run_id=eng.bundle.get("mlflow_run_id", ""),
        user_id=ctx.user_id,
    )
    record_audit_log(db, ctx.org_id, ctx.user_id, "mlops.promote_challenger", "model_registry", str(rec.id), {})
    return {"promoted_version": rec.version, "overview": ov}


@api_router.post("/mlops/rollback/{version_id}")
def rollback_model(
    version_id: int,
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    rec = promote_or_rollback_model(db, ctx.org_id, version_id, ctx.user_id)
    if rec is None:
        raise HTTPException(status_code=404, detail="Model registry version not found for this organization.")
    record_audit_log(db, ctx.org_id, ctx.user_id, "mlops.rollback", "model_registry", str(rec.id), {"version": rec.version})
    return {"id": rec.id, "version": rec.version, "model_name": rec.model_name, "stage": rec.stage}


# ==============================================================================
# RETENTION CAMPAIGNS (TENANT-ISOLATED)
# ==============================================================================
@api_router.get("/campaigns")
def list_campaigns(
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    rows = (
        db.execute(
            select(RetentionCampaign)
            .where(RetentionCampaign.org_id == ctx.org_id)
            .order_by(desc(RetentionCampaign.id))
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": r.id,
            "name": r.name,
            "target_segment": r.target_segment,
            "offer_type": r.offer_type,
            "budget": r.budget,
            "target_count": r.target_count,
            "projected_savings": r.projected_savings,
            "roi_pct": round(((r.projected_savings - r.budget) / max(1.0, r.budget)) * 100.0, 1),
            "status": r.status,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@api_router.post("/campaigns")
def create_campaign(
    req: CampaignCreate,
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    engine = get_engine(ctx.org_id)
    holdout = engine.bundle["holdout_df"]
    if req.target_segment == "All High Risk":
        matched = holdout[holdout["pred_proba"] >= 0.45]
    elif "segment_name" in holdout.columns:
        matched = holdout[holdout["segment_name"] == req.target_segment]
        if matched.empty:
            matched = holdout[holdout["pred_proba"] >= 0.35]
    else:
        matched = holdout[holdout["pred_proba"] >= 0.35]

    target_count = int(len(matched))
    rev_at_risk = float(matched["revenue_at_risk"].sum()) if "revenue_at_risk" in matched.columns else target_count * 320.0
    projected_savings = round(rev_at_risk * 0.45, 2)

    camp = RetentionCampaign(
        org_id=ctx.org_id,
        name=req.name,
        target_segment=req.target_segment,
        offer_type=req.offer_type,
        budget=req.budget,
        target_count=target_count,
        projected_savings=projected_savings,
        status="Active",
    )
    db.add(camp)
    db.commit()
    db.refresh(camp)
    record_audit_log(db, ctx.org_id, ctx.user_id, "campaign.create", "campaign", str(camp.id), {"name": camp.name})
    return {
        "id": camp.id,
        "name": camp.name,
        "target_segment": camp.target_segment,
        "offer_type": camp.offer_type,
        "budget": camp.budget,
        "target_count": camp.target_count,
        "projected_savings": camp.projected_savings,
        "roi_pct": round(((camp.projected_savings - camp.budget) / max(1.0, camp.budget)) * 100.0, 1),
        "status": camp.status,
    }


# ==============================================================================
# LANGGRAPH AGENTIC AI, HUMAN APPROVALS & CRM/n8n INTEGRATIONS
# ==============================================================================
def _serialize_workflow(w: WorkflowApproval, active_dataset_id: str = "") -> dict:
    try:
        payload = json.loads(w.n8n_payload_json or "{}")
    except json.JSONDecodeError:
        payload = {}
    wf_ds_id = str(payload.get("dataset_id", ""))
    score_type = str(payload.get("score_type", "ml_churn_probability"))
    is_mock = w.status == "approved_simulated"
    return {
        "id": w.id,
        "customer_id": w.customer_id,
        "industry": w.industry,
        "dataset_id": wf_ds_id,
        "is_active_dataset": (not active_dataset_id) or (wf_ds_id == active_dataset_id),
        "score_type": score_type,
        "currency_symbol": str(payload.get("currency", "$")),
        "is_mock_execution": is_mock,
        "risk_score_pct": round(w.risk_score * 100.0, 1),
        "clv_at_risk": round(w.clv_at_risk, 2),
        "segment_name": w.segment_name,
        "risk_summary": w.risk_summary,
        "recommended_strategy": w.recommended_strategy,
        "draft_subject": w.draft_subject,
        "draft_message": w.draft_message,
        "n8n_payload": payload,
        "agent_trace": json.loads(w.agent_trace_json or "[]"),
        "idempotency_key": w.idempotency_key,
        "execution_attempts": w.execution_attempts,
        "status": w.status,
        "outcome": w.outcome,
        "outcome_evidence": payload.get("outcome_evidence"),
        "outcome_source": payload.get("outcome_source"),
        "outcome_date": payload.get("outcome_date"),
        "created_at": w.created_at.isoformat() if w.created_at else None,
        "updated_at": w.updated_at.isoformat() if w.updated_at else None,
    }


@api_router.get("/workflows")
def list_workflows(
    include_archived: bool = Query(False),
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    eng = get_engine(ctx.org_id)
    active_ds_id = str((eng.bundle.get("dataset_profile") or {}).get("dataset_id", ""))
    rows = (
        db.execute(
            select(WorkflowApproval)
            .where(WorkflowApproval.org_id == ctx.org_id)
            .order_by(desc(WorkflowApproval.id))
            .limit(50)
        )
        .scalars()
        .all()
    )
    all_items = [_serialize_workflow(w, active_ds_id) for w in rows]
    items = all_items if include_archived else [it for it in all_items if it["is_active_dataset"]]
    retained = sum(1 for it in items if it["outcome"] == "retained")
    churned = sum(1 for it in items if it["outcome"] == "churned")
    approved_real = sum(1 for it in items if it["status"] == "approved_executed")
    approved_sim = sum(1 for it in items if it["status"] == "approved_simulated")
    pending = sum(1 for it in items if it["status"] == "pending_approval")
    return {
        "active_dataset_id": active_ds_id,
        "archived_count": len(all_items) - len([it for it in all_items if it["is_active_dataset"]]),
        "stats": {
            "total": len(items),
            "pending_approval": pending,
            "approved_executed": approved_real + approved_sim,
            "approved_real_dispatched": approved_real,
            "approved_mock_simulated": approved_sim,
            "retained_outcomes": retained,
            "churned_outcomes": churned,
            "retention_success_rate_pct": round((retained / max(1, retained + churned)) * 100.0, 1),
        },
        "items": items,
    }


@api_router.post("/workflows/generate/{customer_id}")
def generate_workflow_for_customer(
    customer_id: str,
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    engine = get_engine(ctx.org_id)
    rec = engine.get_customer_record(customer_id)
    if rec is None:
        raise HTTPException(
            status_code=404,
            detail=f"Customer '{customer_id}' not found in the active dataset for this organization.",
        )

    raw_attrs = rec.get("raw_attributes") or {}
    industry = engine.bundle.get("industry", "Unknown")
    prof = engine.bundle.get("dataset_profile") or {}
    dataset_id = str(prof.get("dataset_id", ""))
    org_rec = db.execute(select(Organization).where(Organization.id == ctx.org_id)).scalar_one_or_none()
    if org_rec is not None and org_rec.currency_code and org_rec.currency_code in CURRENCY_CATALOG:
        currency_sym = CURRENCY_CATALOG[org_rec.currency_code]
    else:
        currency_sym = str((engine.bundle.get("currency") or {}).get("symbol", "$"))
    has_gt = bool(engine.bundle.get("has_ground_truth", False))
    canonical_map = {k: v.get("source_column", "") for k, v in (prof.get("feature_mapping") or {}).items()}

    # Ground explanations strictly in features that actually exist in the active dataset
    is_full_telco_schema = (
        industry == "Telecom"
        and has_gt
        and engine.feature_groups
        and all(c in rec["raw_row"].index for c in FEATURES)
    )
    if is_full_telco_schema:
        df_one = engineer_features(pd.DataFrame([rec["raw_row"].to_dict()]))
        X_trans = engine.bundle["preprocessor"].transform(df_one[FEATURES])
        active_model = engine._resolve_model_name(None)
        drivers, _ = engine._compute_shap_contributions(active_model, df_one.iloc[0], X_trans)
        top_driver_texts = [f"{d.label}: {d.value}" for d in drivers[:3]]
    else:
        # Prefer mapped canonical attributes present in raw_attrs (no telecom labels ever)
        priority_keys = [
            canonical_map.get("recency_days"),
            canonical_map.get("monetary_total"),
            canonical_map.get("frequency_orders"),
            canonical_map.get("engagement_rate"),
            canonical_map.get("tier_or_contract"),
            canonical_map.get("category_preference"),
        ]
        top_driver_texts = []
        for k in priority_keys:
            if k and k in raw_attrs and raw_attrs[k] not in (None, "", "nan"):
                label = k.replace("_", " ").title()
                top_driver_texts.append(f"{label}: {raw_attrs[k]}")
        if not top_driver_texts:
            top_driver_texts = [
                f"{k.replace('_', ' ').title()}: {v}"
                for k, v in list(raw_attrs.items())[:4]
                if v not in (None, "", "nan")
            ]

    agent_out = run_retention_agent_workflow(
        rec,
        industry=industry,
        top_drivers=top_driver_texts[:4],
        org_id=ctx.org_id,
        dataset_id=dataset_id,
        currency_symbol=currency_sym,
        has_ground_truth=has_gt,
        dataset_schema=prof.get("detected_columns", list(raw_attrs.keys())[:30]),
        canonical_mappings=canonical_map,
        available_capabilities=prof.get("available_capabilities", []),
    )

    wf = WorkflowApproval(
        org_id=ctx.org_id,
        customer_id=rec["customerID"],
        industry=industry,
        risk_score=rec["churn_probability"],
        clv_at_risk=rec["revenue_at_risk"] if has_gt else 0.0,
        segment_name=rec["segment_name"],
        risk_summary=agent_out["risk_summary"],
        recommended_strategy=agent_out["recommended_strategy"],
        draft_subject=agent_out["draft_subject"],
        draft_message=agent_out["draft_message"],
        n8n_payload_json=agent_out["n8n_payload_json"],
        agent_trace_json=json.dumps(agent_out.get("agent_trace", [])),
        idempotency_key=agent_out["idempotency_key"],
        status="pending_approval",
        outcome="pending",
    )
    db.add(wf)
    db.commit()
    db.refresh(wf)
    record_audit_log(
        db,
        ctx.org_id,
        ctx.user_id,
        "workflow.generate",
        "workflow",
        str(wf.id),
        {"customer_id": rec["customerID"], "dataset_id": dataset_id, "industry": industry},
    )
    return _serialize_workflow(wf, dataset_id)


@api_router.post("/workflows/{workflow_id}/decision")
def decide_workflow(
    workflow_id: int,
    req: WorkflowDecisionRequest,
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    wf = db.execute(
        select(WorkflowApproval).where(
            WorkflowApproval.id == workflow_id,
            WorkflowApproval.org_id == ctx.org_id,
        )
    ).scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")

    if req.edited_subject:
        wf.draft_subject = req.edited_subject
    if req.edited_message:
        wf.draft_message = req.edited_message

    integrations_out = []
    if req.decision == "approve":
        wf.approved_by_user_id = ctx.user_id
        wf.execution_attempts = wf.execution_attempts + 1
        integrations_out = integration_dispatcher.dispatch_approved_workflow(
            db=db,
            org_id=ctx.org_id,
            customer_id=wf.customer_id,
            idempotency_key=wf.idempotency_key or f"wf-{wf.id}",
            n8n_payload=json.loads(wf.n8n_payload_json),
            email_subject=wf.draft_subject,
            email_body=wf.draft_message,
        )
        statuses = {str(ev.get("status", "")) for ev in integrations_out}
        has_real_dispatch = bool(statuses & {"dispatched", "delivered", "sent"})
        wf.status = "approved_executed" if has_real_dispatch else "approved_simulated"
        n8n_delivery = integrations_out[0]["status"] if integrations_out else "mock_executed"
    else:
        wf.status = "rejected"
        n8n_delivery = "cancelled_by_manager"

    db.commit()
    db.refresh(wf)
    record_audit_log(
        db,
        ctx.org_id,
        ctx.user_id,
        f"workflow.{req.decision}",
        "workflow",
        str(wf.id),
        {"status": wf.status, "delivery_status": n8n_delivery},
    )
    eng = get_engine(ctx.org_id)
    active_ds_id = str((eng.bundle.get("dataset_profile") or {}).get("dataset_id", ""))
    res = _serialize_workflow(wf, active_ds_id)
    res["n8n_delivery"] = n8n_delivery
    res["integrations"] = integrations_out
    return res


@api_router.post("/workflows/{workflow_id}/outcome")
def update_workflow_outcome(
    workflow_id: int,
    req: WorkflowOutcomeRequest,
    ctx: TenantContext = Depends(require_roles(["admin", "manager", "analyst"])),
    db: Session = Depends(get_db),
):
    wf = db.execute(
        select(WorkflowApproval).where(
            WorkflowApproval.id == workflow_id,
            WorkflowApproval.org_id == ctx.org_id,
        )
    ).scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    from datetime import datetime, timezone

    try:
        payload = json.loads(wf.n8n_payload_json or "{}")
    except json.JSONDecodeError:
        payload = {}
    payload["outcome_evidence"] = (req.outcome_evidence or "").strip() or "No evidence note attached"
    payload["outcome_source"] = (req.outcome_source or "").strip() or "manual_manager_verification"
    payload["outcome_date"] = datetime.now(timezone.utc).isoformat()
    wf.n8n_payload_json = json.dumps(payload, indent=2)
    wf.outcome = req.outcome
    db.commit()
    db.refresh(wf)
    eng = get_engine(ctx.org_id)
    active_ds_id = str((eng.bundle.get("dataset_profile") or {}).get("dataset_id", ""))
    return _serialize_workflow(wf, active_ds_id)


@api_router.get("/integrations/events")
def get_integration_events(
    ctx: TenantContext = Depends(get_current_context),
    db: Session = Depends(get_db),
):
    return list_org_integration_events(db, ctx.org_id)


@api_router.get("/audit-logs")
def get_audit_logs(
    ctx: TenantContext = Depends(require_roles(["admin", "manager"])),
    db: Session = Depends(get_db),
):
    rows = (
        db.execute(
            select(AuditLog)
            .where(AuditLog.org_id == ctx.org_id)
            .order_by(desc(AuditLog.id))
            .limit(30)
        )
        .scalars()
        .all()
    )
    return [
        {
            "id": r.id,
            "user_id": r.user_id,
            "action": r.action,
            "resource_type": r.resource_type,
            "resource_id": r.resource_id,
            "correlation_id": r.correlation_id,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]


@api_router.get("/observability/metrics")
def get_observability_metrics(ctx: TenantContext = Depends(require_roles(["admin", "manager"]))):
    return metrics_collector.snapshot()


# Mount both /api (backward-compatible) and /api/v1 (versioned enterprise API)
app.include_router(api_router, prefix="/api")
app.include_router(api_router, prefix="/api/v1")


# Serve static frontend (Next.js static export in frontend/out or fallback)
_SERVE_DIR = FRONTEND_DIST_DIR if FRONTEND_DIST_DIR.exists() else LEGACY_FRONTEND_DIST_DIR
if _SERVE_DIR.exists():
    for sub in ("_next", "assets"):
        subdir = _SERVE_DIR / sub
        if subdir.exists():
            app.mount(f"/{sub}", StaticFiles(directory=str(subdir)), name=sub)

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = _SERVE_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        html_candidate = _SERVE_DIR / f"{full_path}.html"
        if full_path and html_candidate.is_file():
            return FileResponse(str(html_candidate))
        return FileResponse(str(_SERVE_DIR / "index.html"))
