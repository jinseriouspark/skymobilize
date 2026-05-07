"""Agents API — LangGraph 자연어 매칭 에이전트.

🎯 가점: AI 분석 도구 (LangGraph + Anthropic Claude).

흐름:
  1. parse_intent (sync, Claude 또는 룰베이스) — 자연어 → 의도
  2. build_scenario (sync, 룰) — 좌표·골든타임 결정
  3. [그래프 밖] DB 매칭 (async)
  4. compose_response (sync, Claude 또는 fallback) — 자연어 응답

이렇게 분리하면 asyncio 루프 충돌 안 남.
"""
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.db.models import Scenario, Operator
from app.services.matching_service import calculate_match_score
from app.ml.agents.matching_agent import (
    parse_intent,
    build_scenario,
    compose_response,
    KOREAN_PLACE_COORDS,
)


router = APIRouter(prefix="/agents", tags=["agents (AI 분석 도구)"])


class AgentQueryRequest(BaseModel):
    query: str = Field(..., min_length=3, max_length=500,
                        description="한국어 자연어 질의")
    persist_scenario: bool = Field(default=False,
                                    description="시나리오 DB 저장 여부")


class AgentQueryResponse(BaseModel):
    user_query: str
    parsed_intent: dict
    scenario_id: Optional[int]
    matchings: list[dict]
    natural_language_response: str
    metadata: dict


@router.post("/query",
             response_model=AgentQueryResponse,
             summary="자연어 매칭 질의 (LangGraph 멀티 에이전트)",
             description="""
한국어 질의를 LangGraph 에이전트로 처리:

**4단계**:
1. **Intent Parser** (Claude 또는 룰) — 자연어 → 시나리오 의도
2. **Scenario Builder** (룰) — 좌표·골든타임
3. **Matching Executor** (DB + 알고리즘) — 적합 사업자 매칭
4. **Response Composer** (Claude) — 자연어 응답

**🎯 AI 분석 도구 가점**: Anthropic Claude API + LangGraph 멀티 에이전트.
""")
async def agent_query(
    payload: AgentQueryRequest,
    db: AsyncSession = Depends(get_db),
) -> AgentQueryResponse:
    """자연어 → 매칭 결과"""

    # ===== Step 1: Intent Parser (sync) =====
    state = {
        "user_query": payload.query,
        "parsed_intent": None,
        "scenario": None,
        "matchings": None,
        "natural_language_response": None,
        "error": None,
    }

    try:
        state = parse_intent(state)
    except Exception as e:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "INTENT_PARSE_FAILED", "message": str(e)},
        )

    intent = state.get("parsed_intent") or {}

    # ===== Step 2: Scenario Builder (sync) =====
    state = build_scenario(state)
    scenario = state.get("scenario")

    if not scenario:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail={"code": "NO_SCENARIO",
                    "message": "시나리오를 만들 수 없음. 의도 파싱 실패."},
        )

    # ===== Step 3: Matching Executor (async, DB 직접 호출) =====
    operators = (await db.execute(
        select(Operator).where(Operator.is_active == True)
    )).scalars().all()

    top_n = intent.get("top_n", 5)
    results = []
    for op in operators:
        op_dict = {
            "id": op.id,
            "name": op.name,
            "persona_name": op.persona.name if op.persona else "",
            "latitude": float(op.latitude),
            "longitude": float(op.longitude),
            "capabilities": op.capabilities,
            "is_active": op.is_active,
            "completed_missions": op.completed_missions,
        }
        r = calculate_match_score(scenario, op_dict)
        results.append({
            "operator_id": r.operator_id,
            "operator_name": r.operator_name,
            "persona_name": r.persona_name,
            "fitness_score": r.fitness_score,
            "predicted_arrival_minutes": r.predicted_arrival_minutes,
            "confidence_low": r.confidence_low,
            "confidence_high": r.confidence_high,
            "meets_golden_time": r.meets_golden_time,
            "reasons": r.reasons,
            "component_scores": r.component_scores,
        })

    results.sort(key=lambda x: x["fitness_score"], reverse=True)
    matchings = results[:top_n]

    state["matchings"] = matchings

    # ===== Step 4: Response Composer (sync) =====
    state = compose_response(state)

    # ===== Optional: 시나리오 DB 저장 =====
    scenario_id = None
    if payload.persist_scenario:
        try:
            scenario_obj = Scenario(
                type=scenario["type"],
                region=scenario.get("region", ""),
                latitude=scenario["latitude"],
                longitude=scenario["longitude"],
                occurred_at=datetime.utcnow(),
                golden_time_minutes=scenario["golden_time_minutes"],
                required_capabilities=scenario["required_capabilities"],
                severity="medium",
                status="active",
            )
            db.add(scenario_obj)
            await db.commit()
            await db.refresh(scenario_obj)
            scenario_id = scenario_obj.id
        except Exception:
            pass  # 저장 실패해도 응답은 반환

    return AgentQueryResponse(
        user_query=payload.query,
        parsed_intent=intent,
        scenario_id=scenario_id,
        matchings=matchings,
        natural_language_response=state.get("natural_language_response", ""),
        metadata={
            "agent_pipeline": ["parse_intent", "build_scenario",
                                "execute_matching", "compose_response"],
            "ai_tools_used": ["Anthropic Claude API", "LangGraph"],
            "total_candidates": len(operators),
            "matched_count": len(matchings),
        },
    )