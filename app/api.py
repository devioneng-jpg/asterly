"""HTTP boundary for the deterministic Asterly support pipeline."""

from __future__ import annotations

import logging
from typing import Any, Literal
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from app.agent import handle_issue
from app.contracts import CaseFacts


LOGGER = logging.getLogger("asterly.api")
MAX_BODY_BYTES = 16 * 1024


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    issue: str = Field(min_length=1, max_length=4_000)
    facts: CaseFacts


class ClassificationResponse(BaseModel):
    category: str
    priority: Literal["low", "normal", "high", "critical"]
    escalation_needed: bool
    escalation_reasons: list[str]
    source: Literal["llm_extracted_facts"]


class AnswerResponse(BaseModel):
    summary: str
    recommended_steps: list[str]
    safety_boundaries: list[str]


class SourceResponse(BaseModel):
    document: str
    path: str
    section: str


class EscalationResponse(BaseModel):
    needed: bool
    reasons: list[str]
    destination: str | None
    rule_id: str
    reason: str
    requires_clarification: bool


class AnalyzeResponse(BaseModel):
    issue: str
    facts: CaseFacts
    classification: ClassificationResponse
    answer: AnswerResponse
    source: SourceResponse
    tool_result: dict[str, Any] | None
    escalation: EscalationResponse


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: Literal["asterly-support-api"]


def error_response(status_code: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message}},
    )


app = FastAPI(
    title="Asterly Support API",
    description="Deterministic classification, retrieval, and escalation service.",
    version="1.0.0",
)


@app.middleware("http")
async def request_boundary(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid4())
    body = await request.body()
    if len(body) > MAX_BODY_BYTES:
        response = error_response(413, "request_too_large", "Request body exceeds 16 KB.")
    else:
        try:
            response = await call_next(request)
        except Exception:
            LOGGER.exception(
                "Unhandled support API error",
                extra={"request_id": request_id, "path": request.url.path},
            )
            response = error_response(
                500,
                "internal_error",
                "The support analyzer could not process this request.",
            )
    response.headers["x-request-id"] = request_id
    return response


@app.exception_handler(RequestValidationError)
async def validation_error_handler(
    _request: Request,
    _error: RequestValidationError,
) -> JSONResponse:
    return error_response(
        422,
        "invalid_request",
        "Provide a valid issue and complete extracted case facts.",
    )


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(status="ok", service="asterly-support-api")


@app.post("/analyze", response_model=AnalyzeResponse)
def analyze(payload: AnalyzeRequest) -> AnalyzeResponse:
    return AnalyzeResponse.model_validate(handle_issue(payload.issue, payload.facts))
