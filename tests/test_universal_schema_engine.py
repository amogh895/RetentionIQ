"""Comprehensive tests for RetentionIQ's Universal Dataset Intelligence & Schema-Adaptive Engine."""

from __future__ import annotations

import numpy as np
import pandas as pd

from backend.dataset_normalizer import merge_related_datasets
from backend.dataset_profiler import build_dataset_profile, make_dataset_id
from backend.ml_engine import RetentionIQEngine
from backend.schema_detector import detect_file_relationships


def test_same_industry_different_schemas_ecommerce():
    # Org 1: NewClothings-style customer summary
    df_org1 = pd.DataFrame(
        {
            "customer_id": [f"NC{i:03d}" for i in range(40)],
            "membership_type": ["Gold", "Silver", "Regular", "Platinum"] * 10,
            "total_orders": np.arange(1, 41),
            "total_spend_inr": [f"₹{1000 + i * 250:,.2f}" for i in range(40)],
            "days_since_last_purchase": [(i * 5) % 120 for i in range(40)],
            "preferred_category": ["Womenswear", "Menswear"] * 20,
        }
    )
    # Org 2: Completely different e-commerce schema
    df_org2 = pd.DataFrame(
        {
            "buyer_code": [f"B-{1000 + i}" for i in range(40)],
            "loyalty_tier": ["Bronze", "VIP"] * 20,
            "purchase_count": np.arange(2, 42),
            "lifetime_revenue": [f"${50 + i * 15:.2f}" for i in range(40)],
            "last_order_date": pd.date_range("2025-01-01", periods=40, freq="4D").strftime("%d/%m/%Y"),
            "sku_category": ["Electronics", "Home"] * 20,
        }
    )

    eng1 = RetentionIQEngine(org_id=9801)
    ov1 = eng1.load_custom_csv(df_org1, "newclothings_summary.csv", industry="Auto")
    eng2 = RetentionIQEngine(org_id=9802)
    ov2 = eng2.load_custom_csv(df_org2, "alt_ecommerce.csv", industry="Auto")

    assert ov1["industry"] == "E-commerce"
    assert ov1["currency"]["code"] == "INR"
    assert ov2["industry"] == "E-commerce"
    assert ov2["currency"]["code"] == "USD"

    m2 = ov2["dataset_profile"]["feature_mapping"]
    assert m2["customer_id"]["source_column"] == "buyer_code"
    assert m2["monetary_total"]["source_column"] == "lifetime_revenue"
    assert m2["frequency_orders"]["source_column"] == "purchase_count"
    assert m2["tier_or_contract"]["source_column"] == "loyalty_tier"

    # Cross-org isolation: Org 1 IDs never appear in Org 2
    c1 = {r["customerID"] for r in eng1.get_customers(page=1, page_size=50)["items"]}
    c2 = {r["customerID"] for r in eng2.get_customers(page=1, page_size=50)["items"]}
    assert c1.isdisjoint(c2)


def test_transaction_level_and_multi_file_merge():
    customers = pd.DataFrame(
        {
            "customer_id": [f"NC{i:03d}" for i in range(1, 26)],
            "city": ["Mumbai", "Delhi", "Pune", "Jaipur", "Kolkata"] * 5,
            "membership_type": ["Regular", "Silver", "Gold", "Platinum", "Silver"] * 5,
        }
    )
    rng = np.random.default_rng(42)
    txn_rows = []
    for i in range(1, 26):
        for t in range(3):
            txn_rows.append(
                {
                    "order_id": f"ORD-{i}-{t}",
                    "customer_id": f"NC{i:03d}",
                    "order_date": f"2025-{(t % 9) + 1:02d}-15",
                    "order_amount": round(float(rng.uniform(500, 4000)), 2),
                    "product_category": ["Womenswear", "Menswear", "Footwear"][t % 3],
                    "payment_method": ["UPI", "Card"][t % 2],
                }
            )
    txns = pd.DataFrame(txn_rows)
    # Include an exact duplicate transaction to verify deduplication
    txns = pd.concat([txns, txns.iloc[[0]]], ignore_index=True)

    rels = detect_file_relationships({"customers.csv": customers, "orders.csv": txns})
    assert len(rels) >= 1
    assert rels[0]["left_key"] == "customer_id"
    assert rels[0]["overlap_pct"] == 100.0

    # Single transaction-level file aggregation
    agg_df, meta = merge_related_datasets({"orders.csv": txns})
    assert meta["mode"] == "transaction_aggregated"
    assert len(agg_df) == 25
    assert "total_orders" in agg_df.columns
    assert "total_spend" in agg_df.columns
    assert "days_since_last_purchase" in agg_df.columns

    # Multi-file merge (customer summary + transaction history)
    merged, mmeta = merge_related_datasets({"customers.csv": customers, "orders.csv": txns})
    assert mmeta["mode"] == "multi_file_merged"
    assert len(merged) == 25
    assert "city" in merged.columns
    assert "total_spend" in merged.columns

    eng = RetentionIQEngine(org_id=9803)
    ov = eng.load_custom_csv(merged, "customers.csv + orders.csv", industry="Auto", merge_metadata=mmeta)
    assert ov["sample_size_total"] == 25
    assert "rfm_cohort_analysis" in ov["dataset_profile"]["available_capabilities"]


def test_difficult_datasets_no_empty_array_crash():
    # 1. Only categorical columns (no numeric columns at all)
    df_cat_only = pd.DataFrame(
        {
            "region": [f"Region-{i % 8}" for i in range(40)],
            "plan_name": [f"Plan-{i % 5}" for i in range(40)],
            "channel": [f"Channel-{i}" for i in range(40)],
        }
    )
    eng = RetentionIQEngine(org_id=9804)
    ov = eng.load_custom_csv(df_cat_only, "cat_only.csv", industry="Auto")
    assert ov["sample_size_total"] == 40
    assert ov["has_ground_truth"] is False
    assert "customer_segmentation" in ov["dataset_profile"]["unavailable_capabilities"]

    # 2. Only text/ID columns (no numeric AND no categorical)
    df_text_only = pd.DataFrame(
        {
            "entity_ref": [f"REF-{i:04d}" for i in range(25)],
            "free_notes": [f"Unique unstructured customer note number {i}" for i in range(25)],
        }
    )
    ov_txt = eng.load_custom_csv(df_text_only, "text_only.csv", industry="Auto")
    assert ov_txt["sample_size_total"] == 25
    assert ov_txt["industry"] == "Unknown"

    # 3. Only numeric columns (no categorical columns at all)
    df_num_only = pd.DataFrame(
        {
            "x_val": np.linspace(1, 50, 30),
            "y_val": np.linspace(100, 500, 30),
        }
    )
    ov_num = eng.load_custom_csv(df_num_only, "num_only.csv", industry="Auto")
    assert ov_num["sample_size_total"] == 30
    assert "customer_segmentation" in ov_num["dataset_profile"]["available_capabilities"]

    # 4. Unrecognized column names with duplicates and mixed date formats
    df_weird = pd.DataFrame(
        {
            "foo_col": ["a", "b", "c", "a"] * 10,
            "bar_val": [10, 20, 30, 10] * 10,
            "weird_dt": ["2025-01-01", "02/03/2025", "2025/04/05", "2025-01-01"] * 10,
        }
    )
    prof = build_dataset_profile(df_weird, make_dataset_id("weird.csv", len(df_weird), list(df_weird.columns)), 9805, "weird.csv")
    assert prof["industry"] == "Unknown"
    assert prof["data_quality_report"]["duplicates_removed"] > 0
