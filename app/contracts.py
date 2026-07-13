"""Shared validated contracts for extracted facts and policy decisions."""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


IssueType = Literal[
    "unauthorized_access",
    "suspicious_login",
    "credential_exposure",
    "api_failure",
    "integration_failure",
    "billing",
    "workspace_access",
    "other",
]
Severity = Literal["low", "normal", "high", "critical"]
EvidenceExcerpt = Annotated[str, Field(min_length=1, max_length=240)]


class CaseFacts(BaseModel):
    """Facts extracted by the LLM; null always means unknown."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    issue_type: IssueType
    unauthorized_access: bool | None
    credential_exposed: bool | None
    pii_exposure: bool | None
    production_impact: bool | None
    duration_hours: float | None = Field(default=None, ge=0, le=8_760)
    data_loss_suspected: bool | None
    duplicate_records: bool | None
    oauth_reconnection_failed: bool | None
    webhook_retries_exhausted: bool | None
    refund_requested: bool | None
    billing_exception: bool | None
    double_charged: bool | None
    invoice_contract_mismatch: bool | None
    churn_risk: bool | None
    owner_unavailable: bool | None
    sso_access_failure: bool | None
    removed_user_has_access: bool | None
    urgent_domain_restriction: bool | None
    integration_name: str | None = Field(default=None, max_length=80)
    evidence: list[EvidenceExcerpt] = Field(min_length=1, max_length=5)


class PolicyDecision(BaseModel):
    """Decision fields that only deterministic policy code may create."""

    model_config = ConfigDict(extra="forbid")

    escalate: bool
    team: str | None
    severity: Severity
    rule_id: str
    reason: str
    requires_clarification: bool = False
