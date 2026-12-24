import io
from contextlib import asynccontextmanager
from typing import Optional

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.config import FRONTEND_DIST_DIR
from backend.ml_engine import get_engine
from backend.schemas import CustomerInput, PredictionResponse, SimulationRequest, SimulationResponse


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_engine()
    yield


app = FastAPI(
    title="RetentionIQ API",
    description="Live Customer Churn Prediction, SHAP Explainability & Retention Prioritization Backend",
    version="1.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    engine = get_engine()
    return {
        "status": "ok",
        "service": "RetentionIQ AI Backend",
        "dataset_name": engine.bundle.get("dataset_name", "IBM Telco Customer Churn (Default)"),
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
    model_name: Optional[str] = Form(None),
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
        await run_in_threadpool(engine.load_custom_csv, df, file.filename)
        return JSONResponse(content=engine.get_overview(active_model=model_name))
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to process uploaded CSV: {exc}")


@app.post("/api/dataset/reset")
def reset_dataset(model_name: Optional[str] = Query(None)):
    engine = get_engine()
    engine.reset_default_dataset()
    return engine.get_overview(active_model=model_name)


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
    page: int = Query(1, ge=1),
    page_size: int = Query(15, ge=5, le=100),
):
    return get_engine().get_customers(
        model_name=model_name,
        search=search,
        risk_tier=risk_tier,
        contract=contract,
        decile=decile,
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


# Serve compiled React frontend
if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
