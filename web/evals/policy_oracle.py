"""JSON-lines adapter around Asterly's real deterministic policy."""

from __future__ import annotations

import json
import sys
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPOSITORY_ROOT))

from app.contracts import CaseFacts  # noqa: E402
from app.policy import determine_escalation  # noqa: E402


def main() -> None:
    payload = json.load(sys.stdin)
    decisions = []
    for item in payload:
        facts = CaseFacts.model_validate(item["facts"])
        decision = determine_escalation(facts)
        decisions.append(
            {
                "id": item["id"],
                "rule_id": decision.rule_id,
                "escalate": decision.escalate,
                "requires_clarification": decision.requires_clarification,
            }
        )
    json.dump(decisions, sys.stdout)


if __name__ == "__main__":
    main()
