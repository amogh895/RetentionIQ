from typing import Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field


class CustomerInput(BaseModel):
    customerID: Optional[str] = Field(default="SIM-1001", description="Optional subscriber ID")
    gender: Literal["Female", "Male"] = "Female"
    SeniorCitizen: Literal[0, 1] = 0
    Partner: Literal["Yes", "No"] = "No"
    Dependents: Literal["Yes", "No"] = "No"
    tenure: int = Field(default=8, ge=0, le=100)
    PhoneService: Literal["Yes", "No"] = "Yes"
    MultipleLines: Literal["Yes", "No", "No phone service"] = "No"
    InternetService: Literal["DSL", "Fiber optic", "No"] = "Fiber optic"
    OnlineSecurity: Literal["Yes", "No", "No internet service"] = "No"
    OnlineBackup: Literal["Yes", "No", "No internet service"] = "No"
    DeviceProtection: Literal["Yes", "No", "No internet service"] = "No"
    TechSupport: Literal["Yes", "No", "No internet service"] = "No"
    StreamingTV: Literal["Yes", "No", "No internet service"] = "No"
    StreamingMovies: Literal["Yes", "No", "No internet service"] = "No"
    Contract: Literal["Month-to-month", "One year", "Two year"] = "Month-to-month"
    PaperlessBilling: Literal["Yes", "No"] = "Yes"
    PaymentMethod: Literal[
        "Electronic check",
        "Mailed check",
        "Bank transfer (automatic)",
        "Credit card (automatic)",
    ] = "Electronic check"
    MonthlyCharges: float = Field(default=85.0, ge=10.0, le=200.0)
    TotalCharges: Optional[float] = Field(default=None, ge=0.0)
    model_name: Optional[str] = None


class ShapContribution(BaseModel):
    feature: str
    label: str
    value: str
    shap_value: float
    direction: Literal["increases_risk", "reduces_risk"]


class PredictionResponse(BaseModel):
    customerID: str
    active_model: str
    churn_probability: float
    log_odds: float
    base_log_odds: float
    risk_tier: str
    risk_level: Literal["low", "moderate", "high"]
    recommended_action: str
    estimated_expected_ltv_at_risk: float
    all_model_probabilities: Dict[str, float]
    engineered_features: Dict[str, Union[float, int]]
    shap_drivers: List[ShapContribution]
    retention_playbook: List[str]


class SimulationRequest(BaseModel):
    threshold: float = Field(default=0.21, ge=0.05, le=0.95)
    outreach_cost: float = Field(default=25.0, ge=0.0, le=200.0)
    lost_ltv: float = Field(default=650.0, ge=50.0, le=5000.0)
    tp_adjustment_cost: float = Field(default=60.0, ge=0.0, le=500.0)
    recovery_rate: float = Field(default=0.45, ge=0.05, le=1.0)
    capacity_pct: float = Field(default=0.30, ge=0.05, le=1.0)
    overflow_penalty: float = Field(default=30.0, ge=0.0, le=200.0)
    model_name: Optional[str] = None


class SimulationPoint(BaseModel):
    threshold: float
    net_savings: float
    cost_incurred: float
    total_flagged: int
    tp: int
    fp: int
    fn: int
    tn: int
    precision: float
    recall: float
    overflow: int


class SimulationResponse(BaseModel):
    model_name: str
    cohort_size: int
    total_churners: int
    capacity_limit: int
    selected: SimulationPoint
    naive_default: SimulationPoint
    optimal: SimulationPoint
    savings_delta_vs_naive: float
    curve: List[SimulationPoint]


class CampaignCreate(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    target_segment: str = Field(default="All High Risk")
    offer_type: str = Field(min_length=3, max_length=160)
    budget: float = Field(default=2500.0, ge=0.0)


class WorkflowDecisionRequest(BaseModel):
    decision: Literal["approve", "reject"]
    edited_subject: Optional[str] = None
    edited_message: Optional[str] = None


class WorkflowOutcomeRequest(BaseModel):
    outcome: Literal["retained", "churned"]
    outcome_evidence: Optional[str] = Field(default=None, max_length=500)
    outcome_source: Optional[str] = Field(default=None, max_length=120)


class SampleDatasetRequest(BaseModel):
    industry: Literal["Telecom", "SaaS", "E-commerce", "Banking", "EdTech"] = "SaaS"


class DynamicPredictRequest(BaseModel):
    features: Dict[str, Any] = Field(default_factory=dict)
    model_name: Optional[str] = None


class RemapDatasetRequest(BaseModel):
    industry: Optional[str] = None
    manual_mapping: Dict[str, str] = Field(default_factory=dict)


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    organization_name: str = Field(min_length=2, max_length=120)
    industry: Literal["Telecom", "SaaS", "E-commerce", "Banking", "EdTech"] = "Telecom"
    currency_code: Optional[Literal["USD", "INR", "EUR", "GBP", "AUD", "CAD", "SGD", "AED", "JPY"]] = None


class OrgCurrencyUpdateRequest(BaseModel):
    currency_code: Literal["USD", "INR", "EUR", "GBP", "AUD", "CAD", "SGD", "AED", "JPY"]


class LoginRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=1, max_length=128)
    org_id: Optional[int] = None


class SwitchOrgRequest(BaseModel):
    org_id: int = Field(ge=1)


class MembershipCreateRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    role: Literal["admin", "manager", "analyst", "viewer"] = "analyst"
