"""매칭 API 엔드포인트.

핵심: POST /scenarios/{id}/match
W1에서 검증된 matching_service의 알고리즘 + DB 사업자 데이터.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.db.models import Scenario, Operator, Persona, Matching
from app.services.matching_service import calculate_match_score, MatchResult
from app.services.impact_service import estimate_impact


router = APIRouter(prefix="/scenarios", tags=["matching"])


# ===== Schemas =====
class MatchRequest(BaseModel):
    top_n: int = Field(default=10, ge=1, le=50, description="반환할 상위 N개")
    min_fitness_score: float = Field(default=0, ge=0, le=100,
                                      description="최소 적합도 점수")
    region_filter: Optional[str] = Field(default=None,
                                          description="지역 필터 (예: '강원·충청')")


class MatchedOperator(BaseModel):
    operator_id: int
    operator_name: str
    persona_name: str
    fitness_score: float
    predicted_arrival_minutes: float
    confidence_low: Optional[float]
    confidence_high: Optional[float]
    meets_golden_time: bool
    trust_grade: str
    trust_score: float
    trust_breakdown: dict
    reasons: list[str]
    component_scores: dict


class MatchResponse(BaseModel):
    scenario_id: int
    matched_at: str
    total_candidates: int
    matched_count: int
    matchings: list[MatchedOperator]
    impact: dict = {}        # K-MaaS 결합 영향권 추정
    metadata: dict = {}      # 🎯 가점: 데이터 융합 추적


# ===== Endpoint =====
@router.post("/{scenario_id}/match",
             response_model=MatchResponse,
             status_code=status.HTTP_200_OK,
             summary="재난 시나리오에 적합한 사업자 매칭",
             description="""
시나리오 ID에 대해 등록된 사업자 중 적합한 후보를 반환합니다.

**알고리즘** (5개 지표 가중 합산):
- 능력 매칭: 35%
- 거리: 20%
- 골든타임 충족: 20%
- 신뢰등급 (TRUST_MODEL): 20%
- 가용성: 5%

**응답 시간 목표**: 3초 이내 (사업자 6,493명 기준).
""")
async def match_scenario(
    scenario_id: int,
    payload: MatchRequest,
    db: AsyncSession = Depends(get_db),
) -> MatchResponse:
    # 1. 시나리오 조회
    scenario = (await db.execute(
        select(Scenario).where(Scenario.id == scenario_id)
    )).scalar_one_or_none()

    if not scenario:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            detail={"code": "NOT_FOUND",
                    "message": f"시나리오 {scenario_id} 없음"},
        )

    if scenario.status != 'active':
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={"code": "INACTIVE_SCENARIO",
                    "message": "활성 상태가 아닌 시나리오"},
        )

    # 2. 후보 사업자 조회 (활성 + 지역 필터)
    query = select(Operator).where(Operator.is_active == True)
    if payload.region_filter:
        query = query.where(Operator.region == payload.region_filter)

    operators = (await db.execute(query)).scalars().all()
    total_candidates = len(operators)

    # 3. 시나리오·사업자를 매칭 알고리즘 입력 형태로 변환
    scenario_dict = {
        "latitude": float(scenario.latitude),
        "longitude": float(scenario.longitude),
        "golden_time_minutes": scenario.golden_time_minutes,
        "required_capabilities": scenario.required_capabilities,
    }

    results: list[MatchResult] = []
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
            "trust_score": op.trust_score,
            "trust_grade": op.trust_grade,
            "trust_breakdown": op.trust_breakdown,
        }
        result = calculate_match_score(scenario_dict, op_dict)
        if result.fitness_score >= payload.min_fitness_score:
            results.append(result)

    # 4. 점수 정렬 + Top N
    results.sort(key=lambda r: r.fitness_score, reverse=True)
    top_results = results[:payload.top_n]

    # 5. DB에 매칭 결과 저장 (UPSERT)
    from datetime import datetime
    now = datetime.utcnow()

    for r in top_results:
        # 기존 매칭 있으면 업데이트, 없으면 insert
        existing = (await db.execute(
            select(Matching).where(
                Matching.scenario_id == scenario_id,
                Matching.operator_id == r.operator_id,
            )
        )).scalar_one_or_none()

        if existing:
            existing.fitness_score = r.fitness_score
            existing.component_scores = r.component_scores
            existing.predicted_arrival_minutes = r.predicted_arrival_minutes
            existing.confidence_low = r.confidence_low
            existing.confidence_high = r.confidence_high
            existing.meets_golden_time = r.meets_golden_time
            existing.reasons = r.reasons
        else:
            db.add(Matching(
                scenario_id=scenario_id,
                operator_id=r.operator_id,
                fitness_score=r.fitness_score,
                component_scores=r.component_scores,
                predicted_arrival_minutes=r.predicted_arrival_minutes,
                confidence_low=r.confidence_low,
                confidence_high=r.confidence_high,
                meets_golden_time=r.meets_golden_time,
                reasons=r.reasons,
            ))

    await db.commit()

    # 6. K-MaaS 영향권 추정
    impact = estimate_impact(
        latitude=float(scenario.latitude),
        longitude=float(scenario.longitude),
        occurred_at=scenario.occurred_at,
        disaster_type=scenario.type,
    )
    impact_payload = {
        "affected_population_thousand": impact.affected_population_thousand,
        "tier": impact.impact_tier,
        "score": impact.score,
        "radius_km": impact.radius_km,
        "hour_factor": impact.hour_factor,
        "contributing_regions": impact.contributing_regions,
        "data_sources": impact.data_sources,
    }

    # 7. Response (메타데이터 포함 - 가점 추적)
    from app.data.fusion_catalog import FusionCatalog, DEFAULT_MATCHING_SOURCES

    return MatchResponse(
        scenario_id=scenario_id,
        matched_at=now.isoformat(),
        total_candidates=total_candidates,
        matched_count=len(top_results),
        matchings=[MatchedOperator(
            operator_id=r.operator_id,
            operator_name=r.operator_name,
            persona_name=r.persona_name,
            fitness_score=r.fitness_score,
            predicted_arrival_minutes=r.predicted_arrival_minutes,
            confidence_low=r.confidence_low,
            confidence_high=r.confidence_high,
            meets_golden_time=r.meets_golden_time,
            trust_grade=r.trust_grade,
            trust_score=r.trust_score,
            trust_breakdown=r.trust_breakdown,
            reasons=r.reasons,
            component_scores=r.component_scores,
        ) for r in top_results],
        impact=impact_payload,
        metadata={
            "data_fusion": FusionCatalog.for_matching(DEFAULT_MATCHING_SOURCES),
            "algorithm": "weighted_sum_6axis",
            "weights": {"capability": 0.35, "distance": 0.20,
                         "goldentime": 0.20, "trust": 0.20, "availability": 0.05},
        },
    )
