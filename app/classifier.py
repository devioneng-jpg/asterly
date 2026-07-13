"""Map validated case facts to the support documentation category."""

from __future__ import annotations

from app.contracts import CaseFacts


CATEGORY_BY_ISSUE_TYPE = {
    "unauthorized_access": "security",
    "suspicious_login": "security",
    "credential_exposure": "security",
    "api_failure": "api_keys",
    "integration_failure": "integrations",
    "billing": "billing",
    "workspace_access": "workspaces",
    "other": "general",
}


def classify_facts(facts: CaseFacts) -> str:
    """Choose a document category without reinterpreting the customer text."""
    return CATEGORY_BY_ISSUE_TYPE[facts.issue_type]
