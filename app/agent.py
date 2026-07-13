"""Coordinator for validated facts, policy, retrieval, and mock tools."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass

from app.classifier import classify_facts
from app.contracts import CaseFacts, PolicyDecision
from app.policy import determine_escalation
from app.retrieval import RetrievedDocument, retrieve_document
from app.tools import run_tool


@dataclass(frozen=True)
class AgentResponse:
    issue: str
    facts: dict
    classification: dict
    answer: dict
    source: dict
    tool_result: dict | None
    escalation: dict

    def to_dict(self) -> dict:
        return asdict(self)


def _clean_lines(section: str) -> list[str]:
    lines = []
    for raw_line in section.splitlines():
        line = raw_line.strip().lstrip("- ").strip()
        if line and not line.startswith("#"):
            lines.append(line)
    return lines


def _recommended_steps(document: RetrievedDocument) -> list[str]:
    lines = _clean_lines(document.section_content)
    steps: list[str] = []
    for line in lines:
        if len(line) < 8:
            continue
        if re.match(r"^(if|only|never|support agents?)\b", line, re.IGNORECASE):
            steps.append(line)
        elif " may " in line or " can " in line or " should " in line:
            steps.append(line)
        else:
            steps.append(f"Check whether {line[0].lower()}{line[1:]}")
        if len(steps) == 4:
            break
    return steps or ["Review the cited support document and collect the relevant account details."]


def _boundaries(
    category: str,
    decision: PolicyDecision,
    document: RetrievedDocument,
) -> list[str]:
    boundaries = [
        "Do not invent policy or product behavior that is absent from the cited document.",
        "Do not request passwords, full API keys, access tokens, or unnecessary customer data.",
    ]
    if category in {"security", "billing", "workspaces"}:
        boundaries.append("Verify the requester’s identity and authorization before sensitive account action.")
    if decision.escalate:
        boundaries.append("Provide containment or troubleshooting guidance, but leave the final exception or incident decision to the escalation team.")
    if decision.requires_clarification:
        boundaries.append("A human reviewer must resolve unknown high-risk facts before closing the case.")
    if "Approved Support Response" in document.content:
        boundaries.append("Follow the document’s Approved Support Response restrictions.")
    return boundaries


def handle_issue(issue: str, facts: CaseFacts | dict) -> dict:
    """Apply deterministic policy to validated LLM-extracted facts."""
    cleaned_issue = issue.strip()
    if not cleaned_issue:
        raise ValueError("Issue text is required.")

    validated_facts = facts if isinstance(facts, CaseFacts) else CaseFacts.model_validate(facts)
    category = classify_facts(validated_facts)
    decision = determine_escalation(validated_facts)
    document = retrieve_document(cleaned_issue, category)
    tool_result = run_tool(
        category,
        decision,
        validated_facts.integration_name,
    )
    escalation = {
        "needed": decision.escalate,
        "reasons": [decision.reason],
        "destination": decision.team,
        "rule_id": decision.rule_id,
        "reason": decision.reason,
        "requires_clarification": decision.requires_clarification,
    }
    response = AgentResponse(
        issue=cleaned_issue,
        facts=validated_facts.model_dump(),
        classification={
            "category": category,
            "priority": decision.severity,
            "escalation_needed": decision.escalate,
            "escalation_reasons": [decision.reason],
            "source": "llm_extracted_facts",
        },
        answer={
            "summary": (
                f"This issue is most consistent with {document.title.lower()} guidance, "
                f"especially the “{document.matched_section}” section."
            ),
            "recommended_steps": _recommended_steps(document),
            "safety_boundaries": _boundaries(category, decision, document),
        },
        source=document.citation(),
        tool_result=tool_result,
        escalation=escalation,
    )
    return response.to_dict()
