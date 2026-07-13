"""Regression tests for fact extraction boundaries and deterministic policy."""

from __future__ import annotations

import unittest

from fastapi.testclient import TestClient

from app.agent import handle_issue
from app.api import app
from app.classifier import classify_facts
from app.contracts import CaseFacts, PolicyDecision
from app.policy import determine_escalation
from app.retrieval import retrieve_document
from app.tools import run_tool


client = TestClient(app)


def make_facts(issue_type: str = "other", **overrides) -> CaseFacts:
    values = {
        "issue_type": issue_type,
        "unauthorized_access": False,
        "credential_exposed": False,
        "pii_exposure": False,
        "production_impact": False,
        "duration_hours": None,
        "data_loss_suspected": False,
        "duplicate_records": False,
        "oauth_reconnection_failed": False,
        "webhook_retries_exhausted": False,
        "refund_requested": False,
        "billing_exception": False,
        "double_charged": False,
        "invoice_contract_mismatch": False,
        "churn_risk": False,
        "owner_unavailable": False,
        "sso_access_failure": False,
        "removed_user_has_access": False,
        "urgent_domain_restriction": False,
        "integration_name": None,
        "evidence": ["Customer-provided evidence."],
    }
    values.update(overrides)
    return CaseFacts.model_validate(values)


class FactClassificationTests(unittest.TestCase):
    def test_issue_type_maps_to_document_category(self) -> None:
        cases = {
            "unauthorized_access": "security",
            "credential_exposure": "security",
            "api_failure": "api_keys",
            "integration_failure": "integrations",
            "billing": "billing",
            "workspace_access": "workspaces",
            "other": "general",
        }
        for issue_type, expected in cases.items():
            with self.subTest(issue_type=issue_type):
                self.assertEqual(classify_facts(make_facts(issue_type)), expected)


class PolicyTests(unittest.TestCase):
    def test_core_policy_routes(self) -> None:
        cases = [
            (
                make_facts("workspace_access", unauthorized_access=True),
                "SEC-001",
                "Security",
                "critical",
            ),
            (
                make_facts(
                    "credential_exposure",
                    credential_exposed=True,
                    production_impact=True,
                ),
                "SEC-003",
                "Security",
                "critical",
            ),
            (
                make_facts("api_failure", production_impact=True),
                "API-001",
                "Engineering Support",
                "high",
            ),
            (
                make_facts("billing", double_charged=True),
                "BILL-001",
                "Billing Support",
                "high",
            ),
            (
                make_facts("workspace_access", sso_access_failure=True),
                "WS-002",
                "Support",
                "high",
            ),
        ]
        for facts, rule_id, team, severity in cases:
            with self.subTest(rule_id=rule_id):
                result = determine_escalation(facts)
                self.assertTrue(result.escalate)
                self.assertEqual(result.rule_id, rule_id)
                self.assertEqual(result.team, team)
                self.assertEqual(result.severity, severity)

    def test_security_precedence_over_billing(self) -> None:
        result = determine_escalation(
            make_facts(
                "billing",
                unauthorized_access=True,
                double_charged=True,
            )
        )
        self.assertEqual(result.rule_id, "SEC-001")
        self.assertEqual(result.team, "Security")

    def test_unknown_credential_impact_routes_to_human_review(self) -> None:
        result = determine_escalation(
            make_facts(
                "credential_exposure",
                credential_exposed=True,
                production_impact=None,
            )
        )
        self.assertEqual(result.rule_id, "SEC-004")
        self.assertTrue(result.escalate)
        self.assertTrue(result.requires_clarification)

    def test_unknown_api_impact_routes_to_human_review(self) -> None:
        result = determine_escalation(
            make_facts("api_failure", production_impact=None)
        )
        self.assertEqual(result.rule_id, "API-002")
        self.assertTrue(result.requires_clarification)

    def test_integration_duration_threshold_is_strictly_over_two_hours(self) -> None:
        two_hours = determine_escalation(
            make_facts(
                "integration_failure",
                production_impact=True,
                duration_hours=2,
            )
        )
        over_two_hours = determine_escalation(
            make_facts(
                "integration_failure",
                production_impact=True,
                duration_hours=2.1,
            )
        )
        self.assertFalse(two_hours.escalate)
        self.assertEqual(over_two_hours.rule_id, "INT-005")

    def test_explicit_negative_facts_do_not_trigger_keyword_false_positive(self) -> None:
        result = determine_escalation(
            make_facts(
                "integration_failure",
                production_impact=False,
                duration_hours=12,
            )
        )
        self.assertFalse(result.escalate)
        self.assertEqual(result.rule_id, "NONE-001")

    def test_standard_refund_does_not_escalate(self) -> None:
        result = determine_escalation(
            make_facts(
                "billing",
                refund_requested=True,
                billing_exception=False,
            )
        )
        self.assertFalse(result.escalate)

    def test_unknown_refund_eligibility_routes_to_human_review(self) -> None:
        result = determine_escalation(
            make_facts(
                "billing",
                refund_requested=True,
                billing_exception=None,
            )
        )
        self.assertEqual(result.rule_id, "BILL-005")
        self.assertTrue(result.requires_clarification)

    def test_unclear_case_with_unknown_high_risk_facts_is_reviewed(self) -> None:
        result = determine_escalation(
            make_facts(
                "other",
                unauthorized_access=None,
                credential_exposed=None,
                pii_exposure=None,
                production_impact=None,
            )
        )
        self.assertEqual(result.rule_id, "SAFE-001")
        self.assertTrue(result.escalate)

    def test_every_named_policy_rule_has_a_deterministic_route(self) -> None:
        cases = [
            (make_facts("unauthorized_access"), "SEC-001"),
            (make_facts("other", pii_exposure=True), "SEC-002"),
            (
                make_facts(
                    "suspicious_login",
                    credential_exposed=None,
                    unauthorized_access=False,
                ),
                "SEC-005",
            ),
            (make_facts("integration_failure", data_loss_suspected=True), "INT-001"),
            (make_facts("integration_failure", duplicate_records=True), "INT-002"),
            (
                make_facts("integration_failure", oauth_reconnection_failed=True),
                "INT-003",
            ),
            (
                make_facts("integration_failure", webhook_retries_exhausted=True),
                "INT-004",
            ),
            (
                make_facts(
                    "integration_failure",
                    production_impact=True,
                    duration_hours=None,
                ),
                "INT-006",
            ),
            (make_facts("billing", invoice_contract_mismatch=True), "BILL-002"),
            (make_facts("billing", billing_exception=True), "BILL-003"),
            (make_facts("billing", churn_risk=True), "BILL-004"),
            (make_facts("workspace_access", owner_unavailable=True), "WS-001"),
            (
                make_facts("workspace_access", removed_user_has_access=True),
                "WS-003",
            ),
            (
                make_facts("workspace_access", urgent_domain_restriction=True),
                "WS-004",
            ),
        ]
        for facts, expected_rule in cases:
            with self.subTest(rule=expected_rule):
                self.assertEqual(determine_escalation(facts).rule_id, expected_rule)

    def test_explicit_security_and_api_negations_do_not_escalate(self) -> None:
        for facts in (
            make_facts(
                "credential_exposure",
                credential_exposed=False,
                production_impact=False,
            ),
            make_facts("api_failure", production_impact=False),
        ):
            with self.subTest(issue_type=facts.issue_type):
                self.assertEqual(determine_escalation(facts).rule_id, "NONE-001")

    def test_non_escalation_severity_depends_on_category(self) -> None:
        self.assertEqual(determine_escalation(make_facts("other")).severity, "low")
        self.assertEqual(determine_escalation(make_facts("billing")).severity, "normal")


class RetrievalAndToolTests(unittest.TestCase):
    def test_category_routing_selects_expected_documents(self) -> None:
        cases = {
            "security": "security.md",
            "billing": "billing.md",
            "api_keys": "api_keys.md",
            "integrations": "integrations.md",
            "workspaces": "workspaces.md",
        }
        for category, expected_document in cases.items():
            with self.subTest(category=category):
                result = retrieve_document("Please help with this issue.", category)
                self.assertEqual(result.name, expected_document)

    def test_tool_routing_uses_policy_destination(self) -> None:
        decision = PolicyDecision(
            escalate=True,
            team="Security",
            severity="critical",
            rule_id="SEC-001",
            reason="Unauthorized access.",
        )
        result = run_tool("workspaces", decision, None)
        self.assertEqual(result["queue"], "Security")
        self.assertEqual(result["rule_id"], "SEC-001")

    def test_non_escalated_integration_runs_health_check(self) -> None:
        decision = PolicyDecision(
            escalate=False,
            team=None,
            severity="normal",
            rule_id="NONE-001",
            reason="No escalation.",
        )
        result = run_tool("integrations", decision, "salesforce")
        self.assertEqual(result["tool"], "integration_health")
        self.assertEqual(result["integration"], "salesforce")
        self.assertTrue(result["mocked"])


class AgentFlowTests(unittest.TestCase):
    def test_api_failure_cites_api_document_and_uses_policy(self) -> None:
        result = handle_issue(
            "Our API returns 401 and production is blocked.",
            make_facts("api_failure", production_impact=True),
        )
        self.assertEqual(result["source"]["document"], "api_keys.md")
        self.assertEqual(result["classification"]["category"], "api_keys")
        self.assertEqual(result["escalation"]["rule_id"], "API-001")
        self.assertEqual(result["escalation"]["destination"], "Engineering Support")

    def test_exposed_production_key_routes_to_security(self) -> None:
        result = handle_issue(
            "Our production API key was exposed.",
            make_facts(
                "credential_exposure",
                credential_exposed=True,
                production_impact=True,
            ),
        )
        self.assertEqual(result["source"]["document"], "security.md")
        self.assertEqual(result["escalation"]["destination"], "Security")
        self.assertEqual(result["escalation"]["rule_id"], "SEC-003")

    def test_empty_issue_is_rejected(self) -> None:
        with self.assertRaises(ValueError):
            handle_issue("   ", make_facts())


class ApiContractTests(unittest.TestCase):
    def test_health_check(self) -> None:
        response = client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")
        self.assertIn("x-request-id", response.headers)

    def test_analysis_returns_policy_metadata(self) -> None:
        facts = make_facts(
            "integration_failure",
            production_impact=True,
            duration_hours=3,
            integration_name="salesforce",
        )
        response = client.post(
            "/analyze",
            json={
                "issue": "Salesforce production sync has failed for three hours.",
                "facts": facts.model_dump(),
            },
        )
        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["source"]["document"], "integrations.md")
        self.assertEqual(result["escalation"]["rule_id"], "INT-005")
        self.assertEqual(result["classification"]["source"], "llm_extracted_facts")

    def test_blank_issue_uses_safe_validation_error(self) -> None:
        response = client.post(
            "/analyze",
            json={"issue": "   ", "facts": make_facts().model_dump()},
        )
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["error"]["code"], "invalid_request")

    def test_model_cannot_supply_policy_decisions(self) -> None:
        facts = make_facts().model_dump()
        facts["team"] = "No Review"
        facts["severity"] = "low"
        response = client.post(
            "/analyze",
            json={"issue": "Unknown issue.", "facts": facts},
        )
        self.assertEqual(response.status_code, 422)

    def test_missing_fact_is_rejected_instead_of_defaulting_false(self) -> None:
        facts = make_facts().model_dump()
        del facts["production_impact"]
        response = client.post(
            "/analyze",
            json={"issue": "Unknown issue.", "facts": facts},
        )
        self.assertEqual(response.status_code, 422)

    def test_oversized_body_is_rejected(self) -> None:
        response = client.post(
            "/analyze",
            content=b"x" * (16 * 1024 + 1),
            headers={"content-type": "application/json"},
        )
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.json()["error"]["code"], "request_too_large")


if __name__ == "__main__":
    unittest.main()
