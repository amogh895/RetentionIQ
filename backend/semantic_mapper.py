"""Semantic column mapper with confidence scoring, ambiguity checks, and preview rows."""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Set, Tuple

import pandas as pd

from backend.feature_registry import CANONICAL_CONCEPTS


def _tokenize(col_name: str) -> Set[str]:
    norm = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", str(col_name))
    parts = re.split(r"[^a-z0-9]+", norm.lower())
    return {p for p in parts if p}


def _score_column_for_concept(
    col_name: str,
    col_type: str,
    concept: str,
    series: pd.Series,
) -> Tuple[float, str]:
    spec = CANONICAL_CONCEPTS[concept]
    if col_type not in spec["allowed_types"]:
        return 0.0, "incompatible_type"

    if concept == "target_churn" and series.nunique(dropna=True) > 5:
        return 0.0, "too_many_classes"

    low = re.sub(r"[^a-z0-9_]+", "_", str(col_name).strip().lower()).strip("_")
    compact = low.replace("_", "")
    aliases: List[str] = spec["aliases"]

    for alias in aliases:
        if low == alias or compact == alias.replace("_", ""):
            return 0.96, "exact_alias"

    for alias in aliases:
        if len(alias) >= 5 and alias in low:
            return 0.80, "semantic_substring"

    toks = _tokenize(col_name)
    concept_toks: Set[str] = spec["tokens"]
    if toks and concept_toks:
        overlap = len(toks & concept_toks)
        if concept == "order_id" and not (toks & {"id", "no", "num", "number", "ref", "code", "invoice", "receipt"}):
            return 0.0, "not_an_identifier"
        if concept == "customer_id" and not (toks & {"id", "no", "ref", "code", "key"}):
            return 0.0, "not_an_identifier"
        if overlap >= 2:
            jaccard = overlap / max(1, len(toks))
            return round(min(0.76, 0.45 + 0.32 * jaccard), 2), "token_match"
        if overlap == 1 and concept in {"monetary_total"}:
            single = next(iter(toks & concept_toks))
            if single in {"id", "code", "date"}:
                return 0.0, "insufficient_signal"
            return 0.58, "weak_token_match"

    return 0.0, "no_match"


def build_semantic_mapping(
    df: pd.DataFrame,
    col_types: Dict[str, str],
    manual_mapping: Optional[Dict[str, str]] = None,
    ignored_columns: Optional[List[str]] = None,
) -> Tuple[Dict[str, Dict[str, Any]], List[str], List[Dict[str, Any]]]:
    """Map raw columns to canonical concepts and return mapping, ambiguities, and UI preview rows."""
    manual_mapping = manual_mapping or {}
    ignored_set = set(ignored_columns or [])
    mapping: Dict[str, Dict[str, Any]] = {}
    ambiguous: List[str] = []
    used_cols: Set[str] = set()

    # 1. Apply manual overrides first
    for concept, src in manual_mapping.items():
        if concept in CANONICAL_CONCEPTS and src in df.columns and src not in ignored_set:
            mapping[concept] = {
                "source_column": src,
                "match_type": "manual",
                "confidence": 1.0,
                "column_type": col_types.get(src, "unknown"),
                "status": "manual",
            }
            used_cols.add(src)

    # 2. Score all remaining concepts automatically
    column_alternatives: Dict[str, List[Dict[str, Any]]] = {str(c): [] for c in df.columns}
    for concept in CANONICAL_CONCEPTS:
        candidates: List[Tuple[str, float, str]] = []
        for col in df.columns:
            if col in ignored_set:
                continue
            score, mtype = _score_column_for_concept(col, col_types.get(col, "text"), concept, df[col])
            if score >= 0.55:
                candidates.append((col, score, mtype))
                column_alternatives[str(col)].append(
                    {"concept": concept, "label": CANONICAL_CONCEPTS[concept]["label"], "confidence": score}
                )

        if concept in mapping:
            continue

        candidates.sort(key=lambda item: item[1], reverse=True)
        # Prefer columns not already claimed by a higher-confidence concept
        unclaimed = [c for c in candidates if c[0] not in used_cols]
        chosen_list = unclaimed if unclaimed else []
        if not chosen_list:
            continue

        top_col, top_score, top_type = chosen_list[0]
        if len(chosen_list) > 1 and abs(chosen_list[0][1] - chosen_list[1][1]) <= 0.12:
            ambiguous.append(f"{concept}: {[c[0] for c in chosen_list[:3]]}")
            status = "needs_confirmation"
        elif top_score >= 0.80:
            status = "auto_accepted"
        else:
            status = "needs_confirmation"

        mapping[concept] = {
            "source_column": top_col,
            "match_type": top_type,
            "confidence": round(top_score, 2),
            "column_type": col_types.get(top_col, "unknown"),
            "status": status,
        }
        used_cols.add(top_col)

    # 3. Build per-column preview list for the Schema-Mapping Preview UI
    col_to_concept = {info["source_column"]: (concept, info) for concept, info in mapping.items()}
    preview_rows: List[Dict[str, Any]] = []
    for col in df.columns:
        ctype = col_types.get(col, "text")
        if col in ignored_set:
            preview_rows.append(
                {
                    "column": col,
                    "detected_type": ctype,
                    "concept": None,
                    "concept_label": "Ignored",
                    "confidence": 0.0,
                    "status": "ignored",
                    "alternatives": [],
                }
            )
            continue

        alts = sorted(column_alternatives.get(str(col), []), key=lambda a: a["confidence"], reverse=True)[:4]
        if col in col_to_concept:
            c_key, info = col_to_concept[col]
            preview_rows.append(
                {
                    "column": col,
                    "detected_type": ctype,
                    "concept": c_key,
                    "concept_label": CANONICAL_CONCEPTS[c_key]["label"],
                    "confidence": info["confidence"],
                    "status": info["status"],
                    "alternatives": [a for a in alts if a["concept"] != c_key],
                }
            )
        else:
            preview_rows.append(
                {
                    "column": col,
                    "detected_type": ctype,
                    "concept": None,
                    "concept_label": "Unmapped (Preserved)",
                    "confidence": 0.0,
                    "status": "unmapped",
                    "alternatives": alts,
                }
            )

    return mapping, ambiguous, preview_rows
