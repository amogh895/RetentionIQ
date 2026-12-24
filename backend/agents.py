from __future__ import annotations

import json
from typing import Any, Dict, List, TypedDict

from langgraph.graph import END, START, StateGraph


class RetentionAgentState(TypedDict, total=False):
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
    agent_trace: List[str]


def _supervisor_node(state: RetentionAgentState) -> RetentionAgentState:
    trace = list(state.get("agent_trace", []))
    trace.append(
        f"Supervisor Agent: Routed customer {state['customer_id']} ({state['industry']}) for multi-agent retention triage."
    )
    return {"agent_trace": trace}


def _risk_analysis_node(state: RetentionAgentState) -> RetentionAgentState:
    prob_pct = round(state["churn_probability"] * 100.0, 1)
    drivers_text = ", ".join(state.get("top_drivers", [])[:3]) or "Contract flexibility and recent billing pattern"
    anomaly_note = (
        " Behavioral anomaly detected compared to peer accounts."
        if state.get("is_anomaly", 0) == 1
        else ""
    )
    summary = (
        f"Customer {state['customer_id']} in segment '{state['segment_name']}' carries a {prob_pct}% "
        f"cancellation risk with ${state['revenue_at_risk']:,.0f} in expected revenue at risk "
        f"(24-mo CLV: ${state['estimated_clv']:,.0f}). Primary drivers: {drivers_text}.{anomaly_note}"
    )
    trace = list(state.get("agent_trace", []))
    trace.append("Risk Analysis Agent: Synthesized churn score, anomaly signal, CLV exposure, and explainable risk factors.")
    return {"risk_summary": summary, "agent_trace": trace}


def _retention_strategy_node(state: RetentionAgentState) -> RetentionAgentState:
    prob = state["churn_probability"]
    contract = state.get("contract", "Month-to-month")
    payment = state.get("payment_method", "")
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
    trace.append("Retention Strategy Agent: Matched behavioral segment and uplift tier to optimal offer strategy.")
    return {"recommended_strategy": strategy, "agent_trace": trace}


def _communication_node(state: RetentionAgentState) -> RetentionAgentState:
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
    trace.append("Communication Agent: Drafted personalized outreach email aligned with customer contract and value tier.")
    return {"draft_subject": subject, "draft_message": body, "agent_trace": trace}


def _workflow_prep_node(state: RetentionAgentState) -> RetentionAgentState:
    payload = {
        "n8n_webhook_event": "retentioniq.approved_intervention",
        "industry": state.get("industry", "Telecom"),
        "customer_id": state["customer_id"],
        "churn_probability": round(state["churn_probability"], 4),
        "revenue_at_risk_usd": round(state["revenue_at_risk"], 2),
        "segment": state.get("segment_name", ""),
        "strategy": state.get("recommended_strategy", ""),
        "email_subject": state.get("draft_subject", ""),
        "crm_task_priority": "HIGH" if state["churn_probability"] >= 0.45 else "MEDIUM",
    }
    trace = list(state.get("agent_trace", []))
    trace.append("Workflow Agent: Packaged n8n CRM/email execution payload and queued for Human-in-the-Loop approval.")
    return {"n8n_payload_json": json.dumps(payload, indent=2), "agent_trace": trace}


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


def run_retention_agent_workflow(customer_record: Dict[str, Any], industry: str, top_drivers: List[str]) -> Dict[str, Any]:
    """Execute the LangGraph multi-agent retention pipeline for a single customer."""
    initial_state: RetentionAgentState = {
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
    return dict(_RETENTION_GRAPH.invoke(initial_state))
