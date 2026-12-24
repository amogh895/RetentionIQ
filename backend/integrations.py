from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
import urllib.request
from typing import Any, Dict, List

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.db_models import IntegrationEvent


def sign_webhook_payload(payload_bytes: bytes, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), payload_bytes, hashlib.sha256).hexdigest()


def _dispatch_http_with_retry(
    url: str,
    payload: Dict[str, Any],
    idempotency_key: str,
    secret: str,
    max_attempts: int = 2,
) -> Dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    sig = sign_webhook_payload(body, secret) if secret else ""
    last_err = ""
    for attempt in range(1, max_attempts + 1):
        try:
            headers = {
                "Content-Type": "application/json",
                "X-Idempotency-Key": idempotency_key,
            }
            if sig:
                headers["X-RetentionIQ-Signature"] = f"sha256={sig}"
            req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=3) as resp:
                return {"status": "delivered", "http_status": resp.status, "attempts": attempt}
        except Exception as exc:
            last_err = str(exc)
            time.sleep(0.1)
    return {"status": "failed_retryable", "error": last_err, "attempts": max_attempts}


class IntegrationDispatcher:
    """Modular CRM, Email, Follow-up, and n8n integration dispatcher with mock fallback."""

    def dispatch_approved_workflow(
        self,
        db: Session,
        org_id: int,
        customer_id: str,
        idempotency_key: str,
        n8n_payload: Dict[str, Any],
        email_subject: str,
        email_body: str,
    ) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []

        # 1. n8n Webhook
        n8n_url = os.getenv("N8N_WEBHOOK_URL", "").strip()
        n8n_secret = os.getenv("N8N_WEBHOOK_SECRET", "retentioniq-n8n-dev-secret")
        results.append(
            self._execute_idempotent(
                db=db,
                org_id=org_id,
                provider="n8n",
                event_type="workflow.approved_intervention",
                idempotency_key=f"n8n:{idempotency_key}",
                customer_id=customer_id,
                payload=n8n_payload,
                webhook_url=n8n_url,
                secret=n8n_secret,
            )
        )

        # 2. CRM Task Creation
        crm_url = os.getenv("CRM_WEBHOOK_URL", "").strip()
        crm_secret = os.getenv("CRM_WEBHOOK_SECRET", "retentioniq-crm-dev-secret")
        crm_payload = {
            "customer_id": customer_id,
            "task_title": f"Retention Outreach: {customer_id}",
            "priority": n8n_payload.get("crm_task_priority", "HIGH"),
            "strategy": n8n_payload.get("strategy", ""),
        }
        results.append(
            self._execute_idempotent(
                db=db,
                org_id=org_id,
                provider="crm_adapter",
                event_type="crm.task_created",
                idempotency_key=f"crm:{idempotency_key}",
                customer_id=customer_id,
                payload=crm_payload,
                webhook_url=crm_url,
                secret=crm_secret,
            )
        )

        # 3. Email Communication Adapter
        email_url = os.getenv("EMAIL_WEBHOOK_URL", "").strip()
        email_secret = os.getenv("EMAIL_WEBHOOK_SECRET", "retentioniq-email-dev-secret")
        email_payload = {
            "customer_id": customer_id,
            "subject": email_subject,
            "body_preview": email_body[:180],
            "follow_up_reminder_days": 5,
        }
        results.append(
            self._execute_idempotent(
                db=db,
                org_id=org_id,
                provider="email_adapter",
                event_type="communication.email_queued",
                idempotency_key=f"email:{idempotency_key}",
                customer_id=customer_id,
                payload=email_payload,
                webhook_url=email_url,
                secret=email_secret,
            )
        )

        return results

    def _execute_idempotent(
        self,
        db: Session,
        org_id: int,
        provider: str,
        event_type: str,
        idempotency_key: str,
        customer_id: str,
        payload: Dict[str, Any],
        webhook_url: str,
        secret: str,
    ) -> Dict[str, Any]:
        existing = db.execute(
            select(IntegrationEvent).where(
                IntegrationEvent.org_id == org_id,
                IntegrationEvent.idempotency_key == idempotency_key,
            )
        ).scalar_one_or_none()
        if existing is not None and existing.status in {"delivered", "mock_executed"}:
            return {
                "provider": provider,
                "event_type": event_type,
                "status": "idempotent_replay",
                "idempotency_key": idempotency_key,
            }

        if webhook_url:
            resp = _dispatch_http_with_retry(webhook_url, payload, idempotency_key, secret)
            status = resp["status"]
            attempts = int(resp.get("attempts", 1))
        else:
            # Explicit mock mode when external provider credentials/URLs are not configured
            resp = {"mode": "mock_adapter", "note": f"External {provider} URL not configured; logged locally."}
            status = "mock_executed"
            attempts = 1

        if existing is not None:
            existing.status = status
            existing.attempts = existing.attempts + attempts
            existing.response_json = json.dumps(resp)
            db.commit()
        else:
            ev = IntegrationEvent(
                org_id=org_id,
                provider=provider,
                event_type=event_type,
                idempotency_key=idempotency_key,
                customer_id=customer_id,
                status=status,
                payload_json=json.dumps(payload),
                response_json=json.dumps(resp),
                attempts=attempts,
            )
            db.add(ev)
            db.commit()

        return {
            "provider": provider,
            "event_type": event_type,
            "status": status,
            "idempotency_key": idempotency_key,
            "details": resp,
        }


integration_dispatcher = IntegrationDispatcher()


def list_org_integration_events(db: Session, org_id: int, limit: int = 25) -> List[Dict[str, Any]]:
    rows = db.execute(
        select(IntegrationEvent)
        .where(IntegrationEvent.org_id == org_id)
        .order_by(desc(IntegrationEvent.id))
        .limit(limit)
    ).scalars().all()
    return [
        {
            "id": r.id,
            "provider": r.provider,
            "event_type": r.event_type,
            "customer_id": r.customer_id,
            "status": r.status,
            "attempts": r.attempts,
            "idempotency_key": r.idempotency_key,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]
