"""Unified DatasetContext object shared across ML, analytics, API, and LangGraph agents."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List

import pandas as pd


@dataclass
class DatasetContext:
    org_id: int
    dataset_id: str
    filename: str
    industry: str
    currency: Dict[str, str]
    granularity: str
    df: pd.DataFrame
    profile: Dict[str, Any]
    feature_mapping: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    available_capabilities: List[str] = field(default_factory=list)
    unavailable_capabilities: Dict[str, str] = field(default_factory=dict)
    capability_matrix: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    data_quality_report: Dict[str, Any] = field(default_factory=dict)
    merge_metadata: Dict[str, Any] = field(default_factory=dict)

    def to_agent_context(self) -> Dict[str, Any]:
        return {
            "org_id": self.org_id,
            "dataset_id": self.dataset_id,
            "industry": self.industry,
            "currency": self.currency,
            "granularity": self.granularity,
            "schema_columns": list(self.df.columns),
            "canonical_mappings": {
                k: v.get("source_column") for k, v in self.feature_mapping.items()
            },
            "available_capabilities": self.available_capabilities,
        }
