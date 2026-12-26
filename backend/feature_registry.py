"""Canonical business concept registry for schema-adaptive RetentionIQ ingestion."""

from __future__ import annotations

from typing import Any, Dict, List

SUPPORTED_INDUSTRIES: List[str] = [
    "Telecom",
    "E-commerce",
    "SaaS",
    "Banking",
    "EdTech",
    "Unknown",
]

# Declarative concept definitions: aliases, allowed column types, and human labels.
CANONICAL_CONCEPTS: Dict[str, Dict[str, Any]] = {
    "customer_id": {
        "label": "Customer ID",
        "allowed_types": {"identifier", "text", "categorical", "numeric"},
        "critical": True,
        "aliases": [
            "customerid", "customer_id", "cust_id", "cust_ref", "buyer_id",
            "user_id", "uid", "account_id", "acct_id", "client_id", "client_code",
            "student_id", "learner_id", "member_id", "subscriber_id", "shopper_id",
            "party_id", "entity_id", "profile_id", "contact_id",
        ],
        "tokens": {"customer", "client", "buyer", "user", "account", "member", "student", "learner", "subscriber", "shopper", "id", "code", "ref"},
    },
    "order_id": {
        "label": "Order / Transaction ID",
        "allowed_types": {"identifier", "text", "categorical", "numeric"},
        "critical": False,
        "aliases": [
            "order_id", "orderid", "transaction_id", "txn_id", "invoice_id",
            "invoice_no", "receipt_id", "purchase_id", "tx_id", "bill_no",
        ],
        "tokens": {"order", "transaction", "txn", "invoice", "receipt", "purchase", "bill", "id", "no"},
    },
    "customer_name": {
        "label": "Customer Name",
        "allowed_types": {"text", "categorical"},
        "critical": False,
        "aliases": [
            "customer_name", "full_name", "name", "client_name", "student_name",
            "user_name", "buyer_name", "account_name", "contact_name",
        ],
        "tokens": {"customer", "full", "client", "student", "buyer", "user", "name"},
    },
    "target_churn": {
        "label": "Churn / Retention Target",
        "allowed_types": {"boolean", "numeric", "categorical"},
        "critical": True,
        "aliases": [
            "churn", "churned", "is_churn", "churn_label", "exited", "closed_account",
            "attrition", "cancelled", "canceled", "dropped_out", "is_retained",
            "unsubscribed", "did_churn", "retention_status", "target",
        ],
        "tokens": {"churn", "churned", "exited", "attrition", "cancel", "canceled", "cancelled", "dropped", "closed", "unsubscribed"},
    },
    "treatment_flag": {
        "label": "Campaign Treatment Flag",
        "allowed_types": {"boolean", "numeric", "categorical"},
        "critical": False,
        "aliases": [
            "treatment", "is_treated", "received_offer", "campaign_group",
            "experiment_group", "variant", "treated",
        ],
        "tokens": {"treatment", "treated", "experiment", "variant", "offer"},
    },
    "monetary_total": {
        "label": "Historical Revenue / Total Spend",
        "allowed_types": {"monetary", "numeric"},
        "critical": False,
        "aliases": [
            "totalcharges", "total_charges", "total_spend_inr", "total_spend",
            "lifetime_spend", "lifetime_revenue", "total_revenue", "arr_to_date",
            "total_fees_paid", "account_balance", "balance", "course_revenue",
            "ltv", "gmv", "net_sales", "gross_sales", "acct_bal", "order_amount",
            "amount", "tx_amount", "transaction_amount", "spend", "revenue",
        ],
        "tokens": {"total", "spend", "revenue", "sales", "lifetime", "charges", "amount", "balance", "gmv", "ltv"},
    },
    "monetary_recurring": {
        "label": "Recurring Fee / AOV",
        "allowed_types": {"monetary", "numeric"},
        "critical": False,
        "aliases": [
            "monthlycharges", "monthly_charges", "mrr", "monthly_fee",
            "avg_monthly_spend", "average_order_value_inr", "average_order_value",
            "avg_order_value", "aov", "monthly_fees", "subscription_revenue",
            "tuition_fee", "monthly_tuition", "unit_price", "basket_value",
            "avg_basket", "price",
        ],
        "tokens": {"monthly", "mrr", "avg", "average", "aov", "value", "fee", "tuition", "price", "basket"},
    },
    "tenure_months": {
        "label": "Tenure / Customer Since",
        "allowed_types": {"numeric", "date"},
        "critical": False,
        "aliases": [
            "tenure", "tenure_months", "months_since_signup", "months_active",
            "subscription_months", "subscription_age", "account_months",
            "months_enrolled", "enrollment_duration", "customer_since",
            "signup_date", "join_date", "joined_at", "registration_date",
            "created_at", "onboarded_date", "start_date",
        ],
        "tokens": {"tenure", "months", "since", "signup", "join", "joined", "registered", "registration", "enrollment", "age"},
    },
    "transaction_date": {
        "label": "Transaction / Order Date",
        "allowed_types": {"date"},
        "critical": False,
        "aliases": [
            "last_purchase_date", "last_transaction_date", "order_date",
            "transaction_date", "purchase_date", "invoice_date", "txn_date",
            "payment_date", "event_date", "activity_date", "last_order_date",
        ],
        "tokens": {"purchase", "order", "transaction", "txn", "invoice", "payment", "last", "date"},
    },
    "recency_days": {
        "label": "Recency (Days Since Activity)",
        "allowed_types": {"numeric"},
        "critical": False,
        "aliases": [
            "days_since_last_purchase", "days_since_last_login",
            "days_since_last_activity", "days_since_order", "recency_days",
            "inactive_days", "days_inactive", "idle_days", "recency",
        ],
        "tokens": {"days", "since", "recency", "inactive", "idle", "last"},
    },
    "frequency_orders": {
        "label": "Purchase / Activity Frequency",
        "allowed_types": {"numeric"},
        "critical": False,
        "aliases": [
            "total_orders", "order_count", "purchase_count", "transactions_count",
            "transaction_frequency", "tx_cnt", "num_orders", "orders",
            "website_visits_last_30d", "active_sessions", "learning_sessions",
            "activity_frequency", "visits", "session_count", "login_count",
        ],
        "tokens": {"orders", "order", "purchase", "transactions", "frequency", "visits", "sessions", "count", "cnt"},
    },
    "tier_or_contract": {
        "label": "Customer Tier / Contract / Plan",
        "allowed_types": {"categorical", "text", "boolean"},
        "critical": False,
        "aliases": [
            "contract", "membership_type", "membership_plan", "loyalty_tier",
            "customer_tier", "plan_term", "billing_cycle", "subscription_plan",
            "product_commitment", "account_type", "acct_tier", "course_plan",
            "tier", "plan", "level", "segment_tier",
        ],
        "tokens": {"contract", "membership", "loyalty", "tier", "plan", "billing", "cycle", "level"},
    },
    "payment_method": {
        "label": "Payment Method",
        "allowed_types": {"categorical", "text"},
        "critical": False,
        "aliases": [
            "paymentmethod", "payment_method", "payment_type", "payment_channel",
            "autopay_method", "pay_mode", "payment_mode",
        ],
        "tokens": {"payment", "pay", "autopay", "mode", "channel", "method"},
    },
    "engagement_rate": {
        "label": "Customer Engagement",
        "allowed_types": {"numeric"},
        "critical": False,
        "aliases": [
            "email_engagement_rate", "engagement_rate", "engagement_score",
            "course_engagement", "product_usage", "completion_rate",
            "course_completion", "activity_score", "usage_score",
        ],
        "tokens": {"engagement", "completion", "usage", "activity", "score", "rate"},
    },
    "support_tickets": {
        "label": "Support Tickets / Complaints",
        "allowed_types": {"numeric"},
        "critical": False,
        "aliases": [
            "support_tickets_last_90d", "support_tickets", "tickets",
            "complaints", "ticket_count", "service_requests", "cases_opened",
        ],
        "tokens": {"support", "tickets", "ticket", "complaints", "cases", "service"},
    },
    "category_preference": {
        "label": "Preferred Category / Product",
        "allowed_types": {"categorical", "text"},
        "critical": False,
        "aliases": [
            "preferred_category", "product_category", "internetservice",
            "internet_service", "course_category", "primary_product",
            "category", "product_line", "department", "sku_category",
        ],
        "tokens": {"category", "product", "preferred", "department", "course", "internet", "service"},
    },
}

CONCEPT_ALIASES: Dict[str, List[str]] = {
    k: v["aliases"] for k, v in CANONICAL_CONCEPTS.items()
}

CONCEPT_LABELS: Dict[str, str] = {
    k: v["label"] for k, v in CANONICAL_CONCEPTS.items()
}

INDUSTRY_EVIDENCE_TOKENS: Dict[str, List[str]] = {
    "Telecom": [
        "internetservice", "onlinesecurity", "onlinebackup", "techsupport",
        "streamingtv", "streamingmovies", "phoneservice", "multiplelines", "fiber", "dsl",
    ],
    "E-commerce": [
        "total_orders", "average_order_value", "aov", "cart_abandonment",
        "product_return", "cod_order", "upi_order", "preferred_category",
        "days_since_last_purchase", "website_visits", "membership_type",
        "sku", "order_date", "order_id", "basket", "buyer_id", "purchase_count",
        "loyalty_tier", "shopper",
    ],
    "SaaS": [
        "mrr", "arr", "seats", "sso_enabled", "active_sessions", "api_calls",
        "workspace", "subscription_plan", "billing_cycle", "trial", "seat_count",
    ],
    "Banking": [
        "account_balance", "acct_bal", "credit_score", "num_of_products", "has_cr_card",
        "fraud_shield", "wealth_support", "closed_account", "loan", "balance",
        "left_bank", "account_type", "acct_tier", "deposit",
    ],
    "EdTech": [
        "student_id", "learner_id", "course", "assignment", "quiz", "lessons",
        "mentor_support", "enrollment", "tuition", "completion_rate",
    ],
}
