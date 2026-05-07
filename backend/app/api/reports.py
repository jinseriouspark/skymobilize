"""Reports API — 부처별 PDF 보고서 자동 생성.

진슬님 본업 자산 (WeasyPrint) 활용.
부처 양식별로 템플릿 분기 — 행안부·산림청·해경·소방청.
"""
import os
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from jinja2 import Environment, FileSystemLoader, select_autoescape

from app.db.session import get_db
from app.db.models import Scenario, Matching, Operator, Persona, Agency


router = APIRouter(prefix="/reports", tags=["reports"])


# 템플릿 환경
TEMPLATE_DIR = Path(__file__).parent.parent / "templates"
jinja_env = Environment(
    loader=FileSystemLoader(str(TEMPLATE_DIR)),
    autoescape=select_autoescape(['html']),
)


# ===== Schemas =====
class ReportGenerateRequest(BaseModel):
    scenario_id: int
    agency_id: Optional[int] = Field(None,
        description="없으면 시나리오 primary_agency 자동 사용")
    top_n: int = Field(default=10, ge=1, le=20)


class ReportResponse(BaseModel):
    report_id: str
    scenario_id: int
    agency_code: str
    pdf_size_bytes: int
    download_url: str   # /reports/{report_id}/download
    generated_at: str


# 메모리 저장소 (시제품용. Phase 2엔 S3)
_pdf_cache: dict[str, bytes] = {}


def _build_template_context(scenario, matchings_with_ops, agency, generated_at: str) -> dict:
    """Jinja2 템플릿 컨텍스트 구성"""
    matchings_data = []
    for m, op_name, persona_name in matchings_with_ops:
        matchings_data.append({
            "operator_name": op_name,
            "persona_name": persona_name or "",
            "fitness_score": m.fitness_score,
            "predicted_arrival_minutes": m.predicted_arrival_minutes,
            "confidence_low": m.confidence_low or 0,
            "confidence_high": m.confidence_high or 0,
            "meets_golden_time": m.meets_golden_time,
            "reasons": m.reasons or [],
            "component_scores": m.component_scores or {},
        })

    return {
        "title": f"{agency.short_name} 민간 드론 동원 분석 보고서",
        "agency": {
            "code": agency.code,
            "name": agency.name,
            "short_name": agency.short_name,
            "type": agency.type,
        },
        "scenario": {
            "id": scenario.id,
            "type": scenario.type,
            "subtype": scenario.subtype,
            "severity": scenario.severity,
            "latitude": float(scenario.latitude),
            "longitude": float(scenario.longitude),
            "region": scenario.region or "",
            "occurred_at": scenario.occurred_at.strftime("%Y-%m-%d %H:%M") if scenario.occurred_at else "",
            "golden_time_minutes": scenario.golden_time_minutes,
            "required_capabilities": scenario.required_capabilities or [],
        },
        "matchings": matchings_data,
        "generated_at": generated_at,
    }


def _select_template(agency_code: str) -> str:
    """부처 코드 → 템플릿 파일 매핑"""
    # Phase 1은 베이스 템플릿 공통 사용. Phase 2에서 부처별 커스터마이즈.
    custom = TEMPLATE_DIR / "agencies" / f"{agency_code}.html"
    if custom.exists():
        return f"agencies/{agency_code}.html"
    return "base.html"


@router.post("/generate",
             response_model=ReportResponse,
             status_code=status.HTTP_201_CREATED,
             summary="부처별 PDF 보고서 자동 생성")
async def generate_report(
    payload: ReportGenerateRequest,
    db: AsyncSession = Depends(get_db),
) -> ReportResponse:
    # 1. 시나리오 조회
    scenario = (await db.execute(
        select(Scenario).where(Scenario.id == payload.scenario_id)
    )).scalar_one_or_none()
    if not scenario:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "SCENARIO_NOT_FOUND"})

    # 2. 부처 결정
    agency_id = payload.agency_id or scenario.primary_agency_id
    if not agency_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                             detail={"code": "AGENCY_REQUIRED",
                                     "message": "부처 ID 필요 (시나리오에도 없음)"})

    agency = (await db.execute(
        select(Agency).where(Agency.id == agency_id)
    )).scalar_one_or_none()
    if not agency:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "AGENCY_NOT_FOUND"})

    # 3. 매칭 결과 조회 (점수 높은 순)
    rows = (await db.execute(
        select(Matching, Operator.name, Persona.name)
        .join(Operator, Matching.operator_id == Operator.id)
        .outerjoin(Persona, Operator.persona_id == Persona.id)
        .where(Matching.scenario_id == payload.scenario_id)
        .order_by(Matching.fitness_score.desc())
        .limit(payload.top_n)
    )).all()

    if not rows:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            detail={"code": "NO_MATCHINGS",
                    "message": f"시나리오 {payload.scenario_id}에 매칭 결과 없음. 먼저 POST /scenarios/{{id}}/match 실행 필요."}
        )

    # 4. 템플릿 렌더링
    generated_at = datetime.utcnow().strftime("%Y-%m-%d %H:%M:%S UTC")
    context = _build_template_context(scenario, rows, agency, generated_at)
    template = jinja_env.get_template(_select_template(agency.code))
    html = template.render(**context)

    # 5. PDF 변환 (WeasyPrint)
    try:
        from weasyprint import HTML
        pdf_bytes = HTML(string=html).write_pdf()
    except Exception as e:
        raise HTTPException(
            status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "PDF_GENERATION_FAILED",
                    "message": f"PDF 생성 실패: {e}"}
        )

    # 6. 캐시 저장 (Phase 2엔 S3)
    report_id = f"rpt_{uuid.uuid4().hex[:12]}"
    _pdf_cache[report_id] = pdf_bytes

    return ReportResponse(
        report_id=report_id,
        scenario_id=payload.scenario_id,
        agency_code=agency.code,
        pdf_size_bytes=len(pdf_bytes),
        download_url=f"/api/v1/reports/{report_id}/download",
        generated_at=generated_at,
    )


@router.get("/{report_id}/download",
            summary="PDF 다운로드")
async def download_report(report_id: str):
    pdf_bytes = _pdf_cache.get(report_id)
    if not pdf_bytes:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "REPORT_NOT_FOUND",
                                     "message": "PDF 만료 또는 ID 무효 (시제품 단계 메모리 저장)"})

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{report_id}.pdf"',
        },
    )
