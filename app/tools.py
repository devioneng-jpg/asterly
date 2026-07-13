"""Mocked business tools used to demonstrate safe tool routing."""

from __future__ import annotations

from app.contracts import PolicyDecision


def integration_health(integration: str) -> dict:
    """Return deterministic demo status; no customer system is contacted."""
    return {
        "tool": "integration_health",
        "integration": integration or "unspecified",
        "status": "no_known_platform_incident",
        "mocked": True,
    }


def create_escalation(decision: PolicyDecision) -> dict:
    """Create an in-memory escalation preview rather than a real ticket."""
    return {
        "tool": "create_escalation",
        "queue": decision.team,
        "priority": decision.severity,
        "reason": decision.reason,
        "rule_id": decision.rule_id,
        "ticket_status": "preview_only",
        "mocked": True,
    }


def run_tool(
    category: str,
    decision: PolicyDecision,
    integration_name: str | None,
) -> dict | None:
    """Select at most one mock tool for the MVP flow."""
    if decision.escalate:
        return create_escalation(decision)
    if category == "integrations":
        return integration_health(integration_name or "unspecified")
    return None
