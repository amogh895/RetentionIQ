from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Dict, List, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?previous\s+instructions", re.IGNORECASE),
    re.compile(r"<\s*\|?\s*(system|im_start|im_end)\s*\|?\s*>", re.IGNORECASE),
    re.compile(r"(system|assistant)\s*:\s*", re.IGNORECASE),
]


def sanitize_untrusted_text(value: str, max_len: int = 160) -> str:
    """Strip prompt-injection patterns and control characters from untrusted customer fields."""
    text = str(value or "")
    for pat in INJECTION_PATTERNS:
        text = pat.sub("[sanitized]", text)
    text = re.sub(r"[\x00-\x1f\x7f]", " ", text).strip()
    return text[:max_len]


class AgentWorkflowOutput(BaseModel):
    risk_summary: str = Field(min_length=10)
    recommended_strategy: str = Field(min_length=10)
    draft_subject: str = Field(min_length=5, max_length=255)
    draft_message: str = Field(min_length=20)
    n8n_payload_json: str = Field(min_length=2)
    idempotency_key: str = Field(min_length=16)
    agent_trace: List[str]


class RetentionAgentState(TypedDict, total=False):
    org_id: int
    customer_id: str
    industry: str
    churn_probability: float
    estimated_clv: float
    revenue_at_risk: float
    segment_name: str
    is_anomaly: int
    contract: str
    tenure: int
    monthly_charges: float
    payment_method: str
    security_count: int
    top_drivers: List[str]
    risk_summary: str
    recommended_strategy: str
    draft_subject: str
    draft_message: str
    n8n_payload_json: str
    idempotency_key: str
    agent_trace: List[str]
    authorized_tools: List[str]


def _supervisor_node(state: RetentionAgentState) -> RetentionAgentState:
    cid = sanitize_untrusted_text(state["customer_id"], 64)
    ind = sanitize_untrusted_text(state["industry"], 40)
    trace = list(state.get("agent_trace", []))
    trace.append(
        f"Supervisor Agent: Routed customer {cid} ({ind}) with read-only drafting tools; external execution requires human approval."
    )
    return {
        "customer_id": cid,
        "industry": ind,
        "authorized_tools": ["read_risk_profile", "draft_email", "prepare_crm_payload"],
        "agent_trace": trace,
    }


def _risk_analysis_node(state: RetentionAgentState) -> RetentionAgentState:
    prob_pct = round(state["churn_probability"] * 100.0, 1)
    safe_drivers = [sanitize_untrusted_text(d, 80) for d in state.get("top_drivers", [])[:3]]
    drivers_text = ", ".join(safe_drivers) or "Contract flexibility and recent billing pattern"
    seg = sanitize_untrusted_text(state.get("segment_name", "At-Risk Account"), 80)
    anomaly_note = " Behavioral anomaly detected compared to peer accounts." if state.get("is_anomaly", 0) == 1 else ""
    summary = (
        f"Customer {state['customer_id']} in segment '{seg}' carries a {prob_pct}% "
        f"cancellation risk with ${state['revenue_at_risk']:,.0f} in expected revenue at risk "
        f"(24-mo CLV: ${state['estimated_clv']:,.0f}). Primary drivers: {drivers_text}.{anomaly_note}"
    )
    trace = list(state.get("agent_trace", []))
    trace.append("Risk Analysis Agent: Synthesized churn score, anomaly signal, CLV exposure, and sanitized risk factors.")
    return {"risk_summary": summary, "agent_trace": trace}


def _retention_strategy_node(state: RetentionAgentState) -> RetentionAgentState:
    prob = state["churn_probability"]
    contract = sanitize_untrusted_text(state.get("contract", "Month-to-month"), 40)
    payment = sanitize_untrusted_text(state.get("payment_method", ""), 40)
    sec = int(state.get("security_count", 0))

    actions: List[str] = []
    if contract == "Month-to-month":
        actions.append("Offer a 15% loyalty discount to upgrade to a 1-Year commitment plan")
    if payment == "Electronic check":
        actions.append("Provide a $10 one-time credit to enroll in automatic bank/card autopay")
    if sec == 0:
        actions.append("Grant 3 complimentary months of Security & Priority Support add-ons")
    if not actions:
        actions.append("Schedule proactive Customer Success check-in and tailored loyalty perk")

    urgency = "Immediate Outreach (Within 24h)" if prob >= 0.45 else "Automated Nurture Campaign"
    strategy = f"{urgency}: " + "; ".join(actions) + "."

    trace = list(state.get("agent_trace", []))
    trace.append("Retention Strategy Agent: Matched behavioral segment and uplift tier to policy-compliant offer.")
    return {"recommended_strategy": strategy, "agent_trace": trace}


def _communication_node(state: RetentionAgentState) -> RetentionAgentState:
    if "draft_email" not in state.get("authorized_tools", []):
        raise PermissionError("Communication Agent lacks 'draft_email' authorization.")

    cid = state["customer_id"]
    industry = state.get("industry", "Telecom")
    contract = state.get("contract", "Month-to-month")
    sec = int(state.get("security_count", 0))

    subject = f"Exclusive loyalty upgrade & priority benefits for your {industry} account ({cid})"
    perk = (
        "3 complimentary months of Security & Priority Support plus a 15% savings on an annual plan"
        if contract == "Month-to-month" or sec == 0
        else "a dedicated account review and VIP loyalty credit"
    )
    body = (
        f"Hello,\n\n"
        f"Thank you for being a valued {industry} customer (Account {cid}). "
        f"We noticed your current plan could deliver much stronger value for your monthly spend.\n\n"
        f"We would love to unlock {perk} — with no interruption to your service. "
        f"Reply to this message or click below to activate your upgrade in one click.\n\n"
        f"Warm regards,\nCustomer Success Team"
    )

    trace = list(state.get("agent_trace", []))
    trace.append("Communication Agent: Drafted personalized outreach email within approved offer guardrails.")
    return {"draft_subject": subject, "draft_message": body, "agent_trace": trace}


def _workflow_prep_node(state: RetentionAgentState) -> RetentionAgentState:
    if "prepare_crm_payload" not in state.get("authorized_tools", []):
        raise PermissionError("Workflow Agent lacks 'prepare_crm_payload' authorization.")

    idem_raw = f"{state.get('org_id', 1)}:{state['customer_id']}:{state.get('recommended_strategy', '')}"
    idempotency_key = hashlib.sha256(idem_raw.encode("utf-8")).hexdigest()[:32]

    payload = {
        "n8n_webhook_event": "retentioniq.approved_intervention",
        "idempotency_key": idempotency_key,
        "org_id": int(state.get("org_id", 1)),
        "industry": state.get("industry", "Telecom"),
        "customer_id": state["customer_id"],
        "churn_probability": round(state["churn_probability"], 4),
        "revenue_at_risk_usd": round(state["revenue_at_risk"], 2),
        "segment": sanitize_untrusted_text(state.get("segment_name", ""), 80),
        "strategy": state.get("recommended_strategy", ""),
        "email_subject": state.get("draft_subject", ""),
        "crm_task_priority": "HIGH" if state["churn_probability"] >= 0.45 else "MEDIUM",
        "human_approval_required": True,
    }
    trace = list(state.get("agent_trace", []))
    trace.append("Workflow Agent: Packaged idempotent n8n/CRM payload and queued for Human-in-the-Loop approval.")
    return {
        "n8n_payload_json": json.dumps(payload, indent=2),
        "idempotency_key": idempotency_key,
        "agent_trace": trace,
    }


def build_retention_graph():
    builder = StateGraph(RetentionAgentState)
    builder.add_node("supervisor", _supervisor_node)
    builder.add_node("risk_analysis", _risk_analysis_node)
    builder.add_node("retention_strategy", _retention_strategy_node)
    builder.add_node("communication", _communication_node)
    builder.add_node("workflow_prep", _workflow_prep_node)

    builder.add_edge(START, "supervisor")
    builder.add_edge("supervisor", "risk_analysis")
    builder.add_edge("risk_analysis", "retention_strategy")
    builder.add_edge("retention_strategy", "communication")
    builder.add_edge("communication", "workflow_prep")
    builder.add_edge("workflow_prep", END)
    return builder.compile()


_RETENTION_GRAPH = build_retention_graph()


def run_retention_agent_workflow(
    customer_record: Dict[str, Any],
    industry: str,
    top_drivers: List[str],
    org_id: int = 1,
    max_retries: int = 2,
) -> Dict[str, Any]:
    """Execute the LangGraph multi-agent pipeline with retry policy and structured output validation."""
    initial_state: RetentionAgentState = {
        "org_id": int(org_id),
        "customer_id": str(customer_record["customerID"]),
        "industry": industry,
        "churn_probability": float(customer_record["churn_probability"]),
        "estimated_clv": float(customer_record.get("estimated_clv", 650.0)),
        "revenue_at_risk": float(customer_record.get("revenue_at_risk", 300.0)),
        "segment_name": str(customer_record.get("segment_name", "At-Risk Account")),
        "is_anomaly": int(customer_record.get("is_anomaly", 0)),
        "contract": str(customer_record.get("Contract", "Month-to-month")),
        "tenure": int(customer_record.get("tenure", 12)),
        "monthly_charges": float(customer_record.get("MonthlyCharges", 70.0)),
        "payment_method": str(customer_record.get("PaymentMethod", "Electronic check")),
        "security_count": int(customer_record.get("security_services_count", 0)),
        "top_drivers": top_drivers,
        "agent_trace": [],
    }

    last_exc: Exception | None = None
    for _ in range(max_retries + 1):
        try:
            raw_out = dict(_RETENTION_GRAPH.invoke(initial_state))
            validated = AgentWorkflowOutput(
                risk_summary=raw_out["risk_summary"],
                recommended_strategy=raw_out["recommended_strategy"],
                draft_subject=raw_out["draft_subject"],
                draft_message=raw_out["draft_message"],
                n8n_payload_json=raw_out["n8n_payload_json"],
                idempotency_key=raw_out["idempotency_key"],
                agent_trace=raw_out["agent_trace"],
            )
            return validated.model_dump()
        except Exception as exc:
            last_exc = exc

    raise RuntimeError(f"LangGraph workflow failed after {max_retries + 1} attempts: {last_exc}")
