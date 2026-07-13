"""Ordered, side-effect-free escalation policy for Asterly support cases."""

from __future__ import annotations

from app.contracts import CaseFacts, PolicyDecision, Severity


def _decision(
    *,
    escalate: bool,
    team: str | None,
    severity: Severity,
    rule_id: str,
    reason: str,
    requires_clarification: bool = False,
) -> PolicyDecision:
    return PolicyDecision(
        escalate=escalate,
        team=team,
        severity=severity,
        rule_id=rule_id,
        reason=reason,
        requires_clarification=requires_clarification,
    )


def determine_escalation(facts: CaseFacts) -> PolicyDecision:
    """Apply the first matching policy rule in strict precedence order."""
    if facts.unauthorized_access is True or facts.issue_type == "unauthorized_access":
        return _decision(
            escalate=True,
            team="Security",
            severity="critical",
            rule_id="SEC-001",
            reason="Reported unauthorized access requires immediate Security review.",
        )

    if facts.pii_exposure is True:
        return _decision(
            escalate=True,
            team="Security",
            severity="critical",
            rule_id="SEC-002",
            reason="Potential PII exposure requires immediate Security review.",
        )

    if facts.credential_exposed is True and facts.production_impact is True:
        return _decision(
            escalate=True,
            team="Security",
            severity="critical",
            rule_id="SEC-003",
            reason="An exposed credential with production access requires immediate containment.",
        )

    if facts.credential_exposed is True and facts.production_impact is None:
        return _decision(
            escalate=True,
            team="Security",
            severity="high",
            rule_id="SEC-004",
            reason="Credential exposure is confirmed but production impact is unknown.",
            requires_clarification=True,
        )

    if facts.issue_type in {"credential_exposure", "suspicious_login"} and (
        facts.credential_exposed is None or facts.unauthorized_access is None
    ):
        return _decision(
            escalate=True,
            team="Security",
            severity="high",
            rule_id="SEC-005",
            reason="A security-sensitive case has unknown high-risk facts.",
            requires_clarification=True,
        )

    if facts.issue_type == "api_failure" and facts.production_impact is True:
        return _decision(
            escalate=True,
            team="Engineering Support",
            severity="high",
            rule_id="API-001",
            reason="An API failure is blocking production.",
        )

    if facts.issue_type == "api_failure" and facts.production_impact is None:
        return _decision(
            escalate=True,
            team="Engineering Support",
            severity="high",
            rule_id="API-002",
            reason="API production impact is unknown and requires human review.",
            requires_clarification=True,
        )

    if facts.issue_type == "integration_failure":
        if facts.data_loss_suspected is True:
            return _decision(
                escalate=True,
                team="Integration Support",
                severity="critical",
                rule_id="INT-001",
                reason="Suspected data loss requires immediate Integration Support review.",
            )
        if facts.duplicate_records is True:
            return _decision(
                escalate=True,
                team="Integration Support",
                severity="high",
                rule_id="INT-002",
                reason="Reported duplicate records require Integration Support review.",
            )
        if facts.oauth_reconnection_failed is True:
            return _decision(
                escalate=True,
                team="Integration Support",
                severity="high",
                rule_id="INT-003",
                reason="OAuth reconnection did not restore the integration.",
            )
        if facts.webhook_retries_exhausted is True:
            return _decision(
                escalate=True,
                team="Integration Support",
                severity="high",
                rule_id="INT-004",
                reason="Webhook delivery retries are exhausted.",
            )
        if facts.production_impact is True and facts.duration_hours is not None:
            if facts.duration_hours > 2:
                return _decision(
                    escalate=True,
                    team="Integration Support",
                    severity="high",
                    rule_id="INT-005",
                    reason="A production sync has failed for more than two hours.",
                )
        if facts.production_impact is True and facts.duration_hours is None:
            return _decision(
                escalate=True,
                team="Integration Support",
                severity="high",
                rule_id="INT-006",
                reason="Production is affected but the failure duration is unknown.",
                requires_clarification=True,
            )

    if facts.issue_type == "billing":
        if facts.double_charged is True:
            return _decision(
                escalate=True,
                team="Billing Support",
                severity="high",
                rule_id="BILL-001",
                reason="A reported duplicate charge requires Billing Support review.",
            )
        if facts.invoice_contract_mismatch is True:
            return _decision(
                escalate=True,
                team="Billing Support",
                severity="high",
                rule_id="BILL-002",
                reason="The invoice may not match the customer contract.",
            )
        if facts.billing_exception is True:
            return _decision(
                escalate=True,
                team="Billing Support",
                severity="high",
                rule_id="BILL-003",
                reason="The request falls outside standard billing policy.",
            )
        if facts.churn_risk is True:
            return _decision(
                escalate=True,
                team="Billing Support",
                severity="high",
                rule_id="BILL-004",
                reason="The account is reported to be at risk of churn.",
            )
        if facts.refund_requested is True and facts.billing_exception is None:
            return _decision(
                escalate=True,
                team="Billing Support",
                severity="high",
                rule_id="BILL-005",
                reason="Refund eligibility is unknown and requires human review.",
                requires_clarification=True,
            )

    if facts.issue_type == "workspace_access":
        workspace_rules = (
            (facts.owner_unavailable, "WS-001", "The workspace owner is unavailable."),
            (facts.sso_access_failure, "WS-002", "Workspace access still fails after SSO login."),
            (
                facts.removed_user_has_access,
                "WS-003",
                "A removed user may still have workspace access.",
            ),
            (
                facts.urgent_domain_restriction,
                "WS-004",
                "Domain restrictions are blocking an urgent executive user.",
            ),
        )
        for matched, rule_id, reason in workspace_rules:
            if matched is True:
                return _decision(
                    escalate=True,
                    team="Support",
                    severity="high",
                    rule_id=rule_id,
                    reason=reason,
                )

    if facts.issue_type == "other" and any(
        value is None
        for value in (
            facts.unauthorized_access,
            facts.credential_exposed,
            facts.pii_exposure,
            facts.production_impact,
        )
    ):
        return _decision(
            escalate=True,
            team="Support",
            severity="high",
            rule_id="SAFE-001",
            reason="The issue is unclear and high-risk facts remain unknown.",
            requires_clarification=True,
        )

    return _decision(
        escalate=False,
        team=None,
        severity="low" if facts.issue_type == "other" else "normal",
        rule_id="NONE-001",
        reason="No deterministic escalation rule matched the extracted facts.",
    )
