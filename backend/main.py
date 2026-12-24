import io
import json
import os
import urllib.request
from contextlib import asynccontextmanager
from typing import Optional

import pandas as pd
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.agents import run_retention_agent_workflow
from backend.config import FEATURES, FRONTEND_DIST_DIR, LEGACY_FRONTEND_DIST_DIR
from backend.database import SessionLocal, get_db, init_db
from backend.db_models import DatasetIngestion, Organization, RetentionCampaign, WorkflowApproval
from backend.ml_engine import engineer_features, get_engine
from backend.schemas import (
    CampaignCreate,
    CustomerInput,
    PredictionResponse,
    SampleDatasetRequest,
    SimulationRequest,
    SimulationResponse,
    WorkflowDecisionRequest,
    WorkflowOutcomeRequest,
)


def _seed_initial_records() -> None:
    engine = get_engine()
    with SessionLocal() as db:
        org = db.execute(select(Organization).where(Organization.id == 1)).scalar_one_or_none()
        if org is None:
            org = Organization(id=1, name="RetentionIQ Enterprise Workspace", industry="Telecom")
            db.add(org)
            db.commit()

        has_ingestion = db.execute(select(DatasetIngestion).limit(1)).scalar_one_or_none()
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

        has_campaign = db.execute(select(RetentionCampaign).limit(1)).scalar_one_or_none()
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

        has_wf = db.execute(select(WorkflowApproval).limit(1)).scalar_one_or_none()
        if has_wf is None:
            top_custs = engine.get_customers(page=1, page_size=2)["items"]
            for c in top_custs:
                rec = engine.get_customer_record(c["customerID"])
                if rec:
                    agent_out = run_retention_agent_workflow(
                        rec,
                        industry=engine.bundle.get("industry", "Telecom"),
                        top_drivers=[
                            f"Contract: {rec['Contract']}",
                            f"Stay: {rec['tenure']} months",
                            f"Monthly Bill: ${rec['MonthlyCharges']:.0f}",
                        ],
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
                            status="pending_approval",
                            outcome="pending",
                        )
                    )
            db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    get_engine()
    _seed_initial_records()
    yield


app = FastAPI(
    title="RetentionIQ Enterprise AI Platform API",
    description="Multi-Industry Customer Retention Intelligence, Deep Learning, Unsupervised Segmentation, SHAP Explainability & LangGraph Agentic Automation",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _record_ingestion(db: Session, ov: dict) -> None:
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


@app.get("/api/health")
def health_check():
    engine = get_engine()
    return {
        "status": "ok",
        "service": "RetentionIQ Enterprise AI Backend",
        "dataset_name": engine.bundle.get("dataset_name", "IBM Telco Customer Churn (Default)"),
        "industry": engine.bundle.get("industry", "Telecom"),
        "is_custom_dataset": bool(engine.bundle.get("is_custom_dataset", False)),
        "has_ground_truth": bool(engine.bundle.get("has_ground_truth", True)),
        "best_model": engine.bundle.get("best_model", "Deep Learning (PyTorch)"),
        "models_loaded": list(engine.bundle["models"].keys()),
        "dataset_records": engine.bundle["total_dataset_rows"],
        "holdout_records": engine.bundle["test_rows"],
    }


@app.get("/api/overview")
def get_overview(model_name: Optional[str] = Query(None)):
    return get_engine().get_overview(active_model=model_name)


@app.post("/api/dataset/upload")
async def upload_dataset_csv(
    file: UploadFile = File(...),
    industry: str = Form("Telecom"),
    model_name: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a valid .csv file.")

    try:
        raw_bytes = await file.read()
        df = pd.read_csv(io.BytesIO(raw_bytes))
        if len(df) == 0:
            raise HTTPException(status_code=400, detail="Uploaded CSV contains zero rows.")
        if len(df) > 50000:
            raise HTTPException(status_code=400, detail="Dataset limit is 50,000 rows per upload.")
        engine = get_engine()
        await run_in_threadpool(engine.load_custom_csv, df, file.filename, industry)
        ov = engine.get_overview(active_model=model_name)
        _record_ingestion(db, ov)
        return JSONResponse(content=ov)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to process uploaded CSV: {exc}")


@app.post("/api/dataset/sample")
async def load_sample_industry(req: SampleDatasetRequest, db: Session = Depends(get_db)):
    engine = get_engine()
    await run_in_threadpool(engine.load_industry_sample, req.industry)
    ov = engine.get_overview()
    _record_ingestion(db, ov)
    return JSONResponse(content=ov)


@app.post("/api/dataset/reset")
def reset_dataset(model_name: Optional[str] = Query(None), db: Session = Depends(get_db)):
    engine = get_engine()
    engine.reset_default_dataset()
    ov = engine.get_overview(active_model=model_name)
    _record_ingestion(db, ov)
    return ov


@app.get("/api/dataset/history")
def get_ingestion_history(db: Session = Depends(get_db)):
    rows = db.execute(select(DatasetIngestion).order_by(desc(DatasetIngestion.id)).limit(15)).scalars().all()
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


@app.post("/api/predict", response_model=PredictionResponse)
def predict_customer(payload: CustomerInput):
    return get_engine().predict_customer(payload)


@app.post("/api/simulate-threshold", response_model=SimulationResponse)
def simulate_threshold(req: SimulationRequest):
    return get_engine().simulate_policy(req)


@app.get("/api/customers")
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
):
    return get_engine().get_customers(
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


@app.post("/api/batch-predict")
async def batch_predict(
    file: UploadFile = File(...),
    model_name: Optional[str] = Form(None),
    threshold: float = Form(0.21),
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
        result = get_engine().score_batch_dataframe(df, model_name=model_name, threshold=threshold)
        return JSONResponse(content=result)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Batch scoring failed: {exc}")


# ==============================================================================
# RETENTION CAMPAIGNS & ROI TRACKING
# ==============================================================================
@app.get("/api/campaigns")
def list_campaigns(db: Session = Depends(get_db)):
    rows = db.execute(select(RetentionCampaign).order_by(desc(RetentionCampaign.id))).scalars().all()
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


@app.post("/api/campaigns")
def create_campaign(req: CampaignCreate, db: Session = Depends(get_db)):
    engine = get_engine()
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
        org_id=1,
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
# LANGGRAPH AGENTIC AI & HUMAN-IN-THE-LOOP APPROVALS (n8n INTEGRATION)
# ==============================================================================
def _serialize_workflow(w: WorkflowApproval) -> dict:
    return {
        "id": w.id,
        "customer_id": w.customer_id,
        "industry": w.industry,
        "risk_score_pct": round(w.risk_score * 100.0, 1),
        "clv_at_risk": round(w.clv_at_risk, 2),
        "segment_name": w.segment_name,
        "risk_summary": w.risk_summary,
        "recommended_strategy": w.recommended_strategy,
        "draft_subject": w.draft_subject,
        "draft_message": w.draft_message,
        "n8n_payload": json.loads(w.n8n_payload_json),
        "status": w.status,
        "outcome": w.outcome,
        "created_at": w.created_at.isoformat() if w.created_at else None,
        "updated_at": w.updated_at.isoformat() if w.updated_at else None,
    }


@app.get("/api/workflows")
def list_workflows(db: Session = Depends(get_db)):
    rows = db.execute(select(WorkflowApproval).order_by(desc(WorkflowApproval.id)).limit(30)).scalars().all()
    items = [_serialize_workflow(w) for w in rows]
    retained = sum(1 for w in rows if w.outcome == "retained")
    churned = sum(1 for w in rows if w.outcome == "churned")
    approved = sum(1 for w in rows if w.status == "approved_executed")
    pending = sum(1 for w in rows if w.status == "pending_approval")
    return {
        "stats": {
            "total": len(rows),
            "pending_approval": pending,
            "approved_executed": approved,
            "retained_outcomes": retained,
            "churned_outcomes": churned,
            "retention_success_rate_pct": round((retained / max(1, retained + churned)) * 100.0, 1),
        },
        "items": items,
    }


@app.post("/api/workflows/generate/{customer_id}")
def generate_workflow_for_customer(customer_id: str, db: Session = Depends(get_db)):
    engine = get_engine()
    rec = engine.get_customer_record(customer_id)
    if rec is None:
        raise HTTPException(status_code=404, detail=f"Customer '{customer_id}' not found in active cohort.")

    raw_row = rec["raw_row"]
    df_one = engineer_features(pd.DataFrame([raw_row.to_dict()]))
    X_trans = engine.bundle["preprocessor"].transform(df_one[FEATURES])
    active_model = engine._resolve_model_name(None)
    drivers, _ = engine._compute_shap_contributions(active_model, df_one.iloc[0], X_trans)
    top_driver_texts = [f"{d.label}: {d.value}" for d in drivers[:3]]

    industry = engine.bundle.get("industry", "Telecom")
    agent_out = run_retention_agent_workflow(rec, industry=industry, top_drivers=top_driver_texts)

    wf = WorkflowApproval(
        org_id=1,
        customer_id=rec["customerID"],
        industry=industry,
        risk_score=rec["churn_probability"],
        clv_at_risk=rec["revenue_at_risk"],
        segment_name=rec["segment_name"],
        risk_summary=agent_out["risk_summary"],
        recommended_strategy=agent_out["recommended_strategy"],
        draft_subject=agent_out["draft_subject"],
        draft_message=agent_out["draft_message"],
        n8n_payload_json=agent_out["n8n_payload_json"],
        status="pending_approval",
        outcome="pending",
    )
    db.add(wf)
    db.commit()
    db.refresh(wf)
    payload = _serialize_workflow(wf)
    payload["agent_trace"] = agent_out.get("agent_trace", [])
    return payload


@app.post("/api/workflows/{workflow_id}/decision")
def decide_workflow(workflow_id: int, req: WorkflowDecisionRequest, db: Session = Depends(get_db)):
    wf = db.execute(select(WorkflowApproval).where(WorkflowApproval.id == workflow_id)).scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")

    if req.edited_subject:
        wf.draft_subject = req.edited_subject
    if req.edited_message:
        wf.draft_message = req.edited_message

    n8n_delivery = "queued_locally"
    if req.decision == "approve":
        wf.status = "approved_executed"
        webhook_url = os.getenv("N8N_WEBHOOK_URL")
        if webhook_url:
            try:
                body = wf.n8n_payload_json.encode("utf-8")
                r = urllib.request.Request(
                    webhook_url, data=body, headers={"Content-Type": "application/json"}, method="POST"
                )
                with urllib.request.urlopen(r, timeout=3) as resp:
                    n8n_delivery = f"dispatched_http_{resp.status}"
            except Exception:
                n8n_delivery = "webhook_unreachable_logged_locally"
        else:
            n8n_delivery = "executed_ready_for_n8n_webhook"
    else:
        wf.status = "rejected"
        n8n_delivery = "cancelled_by_manager"

    db.commit()
    db.refresh(wf)
    res = _serialize_workflow(wf)
    res["n8n_delivery"] = n8n_delivery
    return res


@app.post("/api/workflows/{workflow_id}/outcome")
def update_workflow_outcome(workflow_id: int, req: WorkflowOutcomeRequest, db: Session = Depends(get_db)):
    wf = db.execute(select(WorkflowApproval).where(WorkflowApproval.id == workflow_id)).scalar_one_or_none()
    if wf is None:
        raise HTTPException(status_code=404, detail="Workflow not found.")
    wf.outcome = req.outcome
    db.commit()
    db.refresh(wf)
    return _serialize_workflow(wf)


# Serve static frontend (Next.js static export in frontend/out or Vite fallback in frontend/dist)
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
