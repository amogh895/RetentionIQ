from __future__ import annotations

import hashlib
import json
import re
from typing import Any, Dict, List, Optional, TypedDict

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
    dataset_id: str
    customer_id: str
    customer_name: str
    industry: str
    currency_symbol: str
    churn_probability: float
    has_ground_truth: bool
    estimated_clv: float
    revenue_at_risk: float
    segment_name: str
    is_anomaly: int
    raw_attributes: Dict[str, Any]
    dataset_schema: List[str]
    canonical_mappings: Dict[str, str]
    available_capabilities: List[str]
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
    has_gt = bool(state.get("has_ground_truth", True))
    sym = state.get("currency_symbol", "$")
    safe_drivers = [sanitize_untrusted_text(d, 80) for d in state.get("top_drivers", [])[:3]]
    drivers_text = ", ".join(safe_drivers) or "Observed behavioral and engagement signals"
    seg = sanitize_untrusted_text(state.get("segment_name", "At-Risk Account"), 80)
    anomaly_note = " Behavioral anomaly detected compared to peer accounts." if state.get("is_anomaly", 0) == 1 else ""
    if has_gt:
        summary = (
            f"Customer {state['customer_id']} in segment '{seg}' carries a {prob_pct}% "
            f"risk score with {sym}{state['revenue_at_risk']:,.0f} in expected revenue exposure "
            f"(estimated CLV: {sym}{state['estimated_clv']:,.0f}). Primary drivers: {drivers_text}.{anomaly_note}"
        )
    else:
        raw = state.get("raw_attributes") or {}
        spend_raw = raw.get("total_spend_inr", raw.get("total_spend", state.get("estimated_clv", 0)))
        try:
            spend_val = float(re.sub(r"[^0-9.\-]", "", str(spend_raw or 0)) or 0.0)
        except Exception:
            spend_val = float(state.get("estimated_clv", 0.0) or 0.0)
        days_idle = raw.get("days_since_last_purchase")
        rec_note = f" Last purchase: {int(float(days_idle))} days ago." if days_idle is not None else ""
        summary = (
            f"Customer {state['customer_id']} in segment '{seg}' has a Behavioral Priority Index of {prob_pct}/100 "
            f"(heuristic engagement indicator, not a trained churn probability). "
            f"Historical spend: {sym}{spend_val:,.0f}.{rec_note} "
            f"Grounded attributes: {drivers_text}.{anomaly_note}"
        )
    trace = list(state.get("agent_trace", []))
    trace.append("Risk Analysis Agent: Synthesized grounded customer profile, anomaly signal, and available metrics.")
    return {"risk_summary": summary, "agent_trace": trace}


def _retention_strategy_node(state: RetentionAgentState) -> RetentionAgentState:
    prob = state["churn_probability"]
    industry = state.get("industry", "Unknown")
    raw = state.get("raw_attributes") or {}
    sym = state.get("currency_symbol", "$")

    actions: List[str] = []
    if industry == "E-commerce":
        cat_raw = raw.get("preferred_category", "")
        cat = sanitize_untrusted_text(cat_raw, 40) if cat_raw not in (None, "", "None", "nan") else ""
        tier_raw = raw.get("membership_type", "")
        tier = sanitize_untrusted_text(tier_raw, 40) if tier_raw not in (None, "", "None", "nan") else ""
        days_idle = raw.get("days_since_last_purchase")
        cart_ab = raw.get("cart_abandonment_rate")
        if days_idle is not None:
            try:
                if float(days_idle) >= 45:
                    actions.append(f"Consider a win-back offer ({sym}250 loyalty voucher) after {int(float(days_idle))} days since last purchase")
            except (ValueError, TypeError):
                pass
        if cart_ab is not None:
            try:
                if float(cart_ab) > 0.30:
                    actions.append("Consider a gentle checkout-reminder email (only if an active cart exists)")
            except (ValueError, TypeError):
                pass
        if cat:
            actions.append(f"Consider a personalized {cat} collection promotion (based on uploaded category preference)")
        if tier:
            actions.append(f"Review loyalty benefits appropriate for {tier} membership tier")
    elif industry == "EdTech":
        actions.append("Send personalized learning-path milestone reminder and mentor check-in")
        actions.append("Offer flexible study-schedule support or course-completion incentive")
    elif industry == "Banking":
        actions.append("Schedule dedicated relationship-manager portfolio review and fee waiver check")
        actions.append("Offer loyalty rate / cashback benefit on primary account activity")
    elif industry == "SaaS":
        actions.append("Schedule Customer Success workflow adoption review and annual seat-lock discount")
    else:
        schema_set = set(state.get("dataset_schema") or raw.keys())
        if "Contract" in schema_set:
            contract = sanitize_untrusted_text(raw.get("Contract", ""), 40)
            if contract == "Month-to-month":
                actions.append("Offer a 15% loyalty discount to upgrade to an annual commitment plan")
        if "PaymentMethod" in schema_set:
            payment = sanitize_untrusted_text(raw.get("PaymentMethod", ""), 40)
            if payment == "Electronic check":
                actions.append(f"Provide a {sym}10 credit to enroll in automatic autopay")
        if ("OnlineSecurity" in schema_set and raw.get("OnlineSecurity") == "No") or (
            "TechSupport" in schema_set and raw.get("TechSupport") == "No"
        ):
            actions.append("Grant 3 complimentary months of Priority Support & Security add-ons")

    if not actions:
        actions.append("Schedule proactive Customer Success outreach with tailored loyalty incentive")

    if has_ground_truth := bool(state.get("has_ground_truth", True)):
        urgency = "Immediate Outreach (Within 24h)" if prob >= 0.45 else "Automated Nurture Campaign"
    else:
        urgency = "High Priority Review" if prob >= 0.70 else "Standard Engagement Outreach"
    strategy = f"{urgency}: " + "; ".join(actions) + "."

    trace = list(state.get("agent_trace", []))
    trace.append(f"Retention Strategy Agent: Grounded {industry} intervention in actual uploaded customer attributes.")
    return {"recommended_strategy": strategy, "agent_trace": trace}


def _communication_node(state: RetentionAgentState) -> RetentionAgentState:
    if "draft_email" not in state.get("authorized_tools", []):
        raise PermissionError("Communication Agent lacks 'draft_email' authorization.")

    cid = state["customer_id"]
    cname = sanitize_untrusted_text(state.get("customer_name", ""), 60)
    greeting = f"Hello {cname}," if cname else "Hello,"
    industry = state.get("industry", "Customer")
    raw = state.get("raw_attributes") or {}
    strategy = state.get("recommended_strategy", "")

    if industry == "E-commerce":
        cat_raw = raw.get("preferred_category", "")
        cat = sanitize_untrusted_text(cat_raw, 40) if cat_raw not in (None, "", "None", "nan") else ""
        subject = (
            f"A personalized {cat} offer waiting for you ({cid})"
            if cat
            else f"An exclusive loyalty offer for your account ({cid})"
        )
        pref_line = (
            f"Based on your recorded interest in {cat}, we've selected a tailored promotion for you.\n\n"
            if cat
            else "Thank you for being a valued customer — we've reserved a tailored loyalty benefit for you.\n\n"
        )
        body = (
            f"{greeting}\n\n"
            f"We appreciate having you shop with us (Account {cid}). "
            f"{pref_line}"
            f"Proposed next step: {strategy}\n\n"
            f"Warm regards,\nCustomer Experience Team"
        )
    elif industry == "EdTech":
        subject = f"Continue your learning momentum with personalized support ({cid})"
        body = (
            f"{greeting}\n\n"
            f"We're here to help you stay on track with your learning goals (Account {cid}).\n\n"
            f"Next step: {strategy}\n\n"
            f"Best regards,\nLearner Success Team"
        )
    else:
        subject = f"Exclusive loyalty benefits for your {industry} account ({cid})"
        body = (
            f"{greeting}\n\n"
            f"Thank you for being a valued {industry} customer (Account {cid}).\n\n"
            f"We'd like to extend the following benefit: {strategy}\n\n"
            f"Warm regards,\nCustomer Success Team"
        )

    trace = list(state.get("agent_trace", []))
    trace.append("Communication Agent: Drafted domain-accurate outreach email grounded in verified attributes.")
    return {"draft_subject": subject, "draft_message": body, "agent_trace": trace}


def _workflow_prep_node(state: RetentionAgentState) -> RetentionAgentState:
    if "prepare_crm_payload" not in state.get("authorized_tools", []):
        raise PermissionError("Workflow Agent lacks 'prepare_crm_payload' authorization.")

    idem_raw = f"{state.get('org_id', 1)}:{state.get('dataset_id', '')}:{state['customer_id']}:{state.get('recommended_strategy', '')}"
    idempotency_key = hashlib.sha256(idem_raw.encode("utf-8")).hexdigest()[:32]

    payload = {
        "n8n_webhook_event": "retentioniq.approved_intervention",
        "idempotency_key": idempotency_key,
        "org_id": int(state.get("org_id", 1)),
        "dataset_id": state.get("dataset_id", ""),
        "industry": state.get("industry", "Unknown"),
        "customer_id": state["customer_id"],
        "score_type": "ml_churn_probability" if state.get("has_ground_truth", True) else "behavioral_priority_index_heuristic",
        "churn_probability": round(state["churn_probability"], 4) if state.get("has_ground_truth", True) else None,
        "behavioral_priority_index": round(state["churn_probability"] * 100.0, 1) if not state.get("has_ground_truth", True) else None,
        "revenue_at_risk": round(state["revenue_at_risk"], 2) if state.get("has_ground_truth", True) else None,
        "currency": state.get("currency_symbol", "$"),
        "segment": sanitize_untrusted_text(state.get("segment_name", ""), 80),
        "strategy": state.get("recommended_strategy", ""),
        "email_subject": state.get("draft_subject", ""),
        "crm_task_priority": "HIGH" if state["churn_probability"] >= 0.45 else "MEDIUM",
        "human_approval_required": True,
    }
    trace = list(state.get("agent_trace", []))
    trace.append(
        "Workflow Agent: Prepared idempotent payload. Human approval required before any external dispatch."
    )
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
    dataset_id: str = "",
    currency_symbol: str = "$",
    has_ground_truth: bool = True,
    dataset_schema: Optional[List[str]] = None,
    canonical_mappings: Optional[Dict[str, str]] = None,
    available_capabilities: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Execute the LangGraph multi-agent pipeline with retry policy and structured output validation."""
    raw_attrs = customer_record.get("raw_attributes") or customer_record
    initial_state: RetentionAgentState = {
        "org_id": int(org_id),
        "dataset_id": str(dataset_id),
        "customer_id": str(customer_record["customerID"]),
        "customer_name": str(raw_attrs.get("customer_name", raw_attrs.get("full_name", ""))),
        "industry": industry,
        "currency_symbol": currency_symbol,
        "churn_probability": float(customer_record.get("churn_probability", 0.0)),
        "has_ground_truth": bool(has_ground_truth),
        "estimated_clv": float(customer_record.get("estimated_clv", 0.0)),
        "revenue_at_risk": float(customer_record.get("revenue_at_risk", 0.0)),
        "segment_name": str(customer_record.get("segment_name", "At-Risk Account")),
        "is_anomaly": int(customer_record.get("is_anomaly", 0)),
        "raw_attributes": raw_attrs,
        "top_drivers": top_drivers,
        "dataset_schema": dataset_schema or list(raw_attrs.keys())[:30],
        "canonical_mappings": canonical_mappings or {},
        "available_capabilities": available_capabilities or [],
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
