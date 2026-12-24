from __future__ import annotations

import contextvars
import json
import logging
import time
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware

correlation_id_ctx: contextvars.ContextVar[str] = contextvars.ContextVar("correlation_id", default="-")


class JsonFormatter(logging.Formatter):
    """Structured JSON log formatter with correlation IDs and PII-safe fields."""

    def format(self, record: logging.LogRecord) -> str:
        payload: Dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "correlation_id": correlation_id_ctx.get(),
            "message": record.getMessage(),
        }
        if hasattr(record, "extra_fields") and isinstance(record.extra_fields, dict):
            payload.update(record.extra_fields)
        return json.dumps(payload)


def get_logger(name: str = "retentioniq") -> logging.Logger:
    logger = logging.getLogger(name)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(JsonFormatter())
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
        logger.propagate = False
    return logger


logger = get_logger()


class MetricsCollector:
    """In-memory API latency, error, and ML inference telemetry."""

    def __init__(self) -> None:
        self.request_count: int = 0
        self.error_count: int = 0
        self.total_latency_ms: float = 0.0
        self.route_counts: Dict[str, int] = defaultdict(int)
        self.inference_count: int = 0
        self.inference_total_ms: float = 0.0

    def record_request(self, path: str, status_code: int, latency_ms: float) -> None:
        self.request_count += 1
        self.total_latency_ms += latency_ms
        self.route_counts[path] += 1
        if status_code >= 500:
            self.error_count += 1

    def record_inference(self, latency_ms: float) -> None:
        self.inference_count += 1
        self.inference_total_ms += latency_ms

    def snapshot(self) -> Dict[str, Any]:
        return {
            "requests_total": self.request_count,
            "errors_5xx_total": self.error_count,
            "avg_api_latency_ms": round(self.total_latency_ms / max(1, self.request_count), 2),
            "ml_inferences_total": self.inference_count,
            "avg_inference_latency_ms": round(self.inference_total_ms / max(1, self.inference_count), 2),
        }


metrics_collector = MetricsCollector()


class ObservabilityAndSecurityMiddleware(BaseHTTPMiddleware):
    """Attaches correlation IDs, security headers, and structured latency logs."""

    async def dispatch(self, request: Request, call_next):
        cid = request.headers.get("X-Correlation-ID") or uuid.uuid4().hex[:16]
        token = correlation_id_ctx.set(cid)
        t0 = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            correlation_id_ctx.reset(token)

        latency_ms = (time.perf_counter() - t0) * 1000.0
        metrics_collector.record_request(request.url.path, response.status_code, latency_ms)

        response.headers["X-Correlation-ID"] = cid
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"

        if request.url.path.startswith("/api"):
            logger.info(
                "api_request",
                extra={
                    "extra_fields": {
                        "method": request.method,
                        "path": request.url.path,
                        "status_code": response.status_code,
                        "latency_ms": round(latency_ms, 2),
                    }
                },
            )
        return response
