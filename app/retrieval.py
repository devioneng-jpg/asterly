"""Small, transparent keyword retriever for local Markdown support docs."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path


DOCS_DIR = Path(__file__).resolve().parents[1] / "docs"
TOKEN_RE = re.compile(r"[a-z0-9]+")


@dataclass(frozen=True)
class RetrievedDocument:
    name: str
    path: str
    title: str
    content: str
    matched_section: str
    section_content: str
    score: float

    def citation(self) -> dict:
        return {
            "document": self.name,
            "path": self.path,
            "section": self.matched_section,
        }


def _tokens(text: str) -> set[str]:
    return set(TOKEN_RE.findall(text.lower()))


def _sections(markdown: str) -> list[tuple[str, str]]:
    sections: list[tuple[str, list[str]]] = []
    title = "Overview"
    body: list[str] = []
    for line in markdown.splitlines():
        if line.startswith("## ") or line.startswith("### "):
            if body:
                sections.append((title, body))
            title = line.lstrip("# ").strip()
            body = []
        elif not line.startswith("# "):
            body.append(line)
    if body:
        sections.append((title, body))
    return [(heading, "\n".join(lines).strip()) for heading, lines in sections]


def retrieve_document(issue: str, category: str = "general") -> RetrievedDocument:
    """Return the highest-scoring document and its most relevant section."""
    issue_tokens = _tokens(issue)
    preferred_name = f"{category}.md"
    candidates: list[tuple[float, Path, str]] = []

    for path in sorted(DOCS_DIR.glob("*.md")):
        content = path.read_text(encoding="utf-8")
        overlap = len(issue_tokens & _tokens(content))
        category_bonus = 5 if path.name == preferred_name else 0
        candidates.append((overlap + category_bonus, path, content))

    if not candidates:
        raise FileNotFoundError(f"No Markdown documents found in {DOCS_DIR}")

    score, path, content = max(candidates, key=lambda item: (item[0], item[1].name))
    section_candidates = _sections(content)
    if section_candidates:
        heading, section = max(
            section_candidates,
            key=lambda item: len(issue_tokens & _tokens(f"{item[0]} {item[1]}")),
        )
    else:
        heading, section = "Document", content

    first_line = content.splitlines()[0] if content else path.stem
    title = first_line.lstrip("# ").strip()
    return RetrievedDocument(
        name=path.name,
        path=f"docs/{path.name}",
        title=title,
        content=content,
        matched_section=heading,
        section_content=section,
        score=float(score),
    )
