"""Scenarios API — 재난 시나리오 생성·조회.

POST /scenarios          시나리오 생성
GET  /scenarios          목록 (활성·전체)
GET  /scenarios/{id}     상세
PATCH /scenarios/{id}    상태 변경 (resolved/cancelled)
"""
from datetime import datetime
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.db.models import Scenario, Agency


router = APIRouter(prefix="/scenarios", tags=["scenarios"])


# ===== Schemas =====
ScenarioType = Literal['wildfire', 'flood', 'marine', 'island_emergency',
                        'collapse', 'earthquake', 'other']
Severity = Literal['low', 'medium', 'high', 'critical']
StatusType = Literal['active', 'resolved', 'cancelled']


class ScenarioCreate(BaseModel):
    type: ScenarioType
    subtype: Optional[str] = None
    severity: Severity = 'medium'
    latitude: float = Field(..., ge=33.0, le=39.0)
    longitude: float = Field(..., ge=124.0, le=132.0)
    region: Optional[str] = None
    occurred_at: datetime
    golden_time_minutes: int = Field(default=30, ge=1, le=180)
    required_capabilities: list[str] = Field(default_factory=list)
    primary_agency_id: Optional[int] = None


class ScenarioStatusUpdate(BaseModel):
    status: StatusType


class AgencySummary(BaseModel):
    id: int
    code: str
    short_name: str


class ScenarioResponse(BaseModel):
    id: int
    type: str
    subtype: Optional[str]
    severity: str
    latitude: float
    longitude: float
    region: Optional[str]
    occurred_at: str
    golden_time_minutes: int
    required_capabilities: list
    status: str
    primary_agency: Optional[AgencySummary]
    created_at: str

    class Config:
        from_attributes = True


class ScenarioListResponse(BaseModel):
    total: int
    page: int
    size: int
    items: list[ScenarioResponse]


def to_response(s: Scenario) -> ScenarioResponse:
    agency = None
    if s.primary_agency:
        agency = AgencySummary(
            id=s.primary_agency.id,
            code=s.primary_agency.code,
            short_name=s.primary_agency.short_name,
        )
    return ScenarioResponse(
        id=s.id,
        type=s.type,
        subtype=s.subtype,
        severity=s.severity,
        latitude=float(s.latitude),
        longitude=float(s.longitude),
        region=s.region,
        occurred_at=s.occurred_at.isoformat() if s.occurred_at else "",
        golden_time_minutes=s.golden_time_minutes,
        required_capabilities=s.required_capabilities,
        status=s.status,
        primary_agency=agency,
        created_at=s.created_at.isoformat() if s.created_at else "",
    )


# ===== Endpoints =====
@router.post("",
             response_model=ScenarioResponse,
             status_code=status.HTTP_201_CREATED,
             summary="재난 시나리오 생성")
async def create_scenario(
    payload: ScenarioCreate,
    db: AsyncSession = Depends(get_db),
) -> ScenarioResponse:
    # primary_agency 검증
    if payload.primary_agency_id:
        agency_exists = (await db.execute(
            select(Agency.id).where(Agency.id == payload.primary_agency_id)
        )).scalar_one_or_none()
        if not agency_exists:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                detail={"code": "INVALID_AGENCY",
                        "message": f"부처 ID {payload.primary_agency_id} 없음"},
            )

    s = Scenario(
        type=payload.type,
        subtype=payload.subtype,
        severity=payload.severity,
        latitude=payload.latitude,
        longitude=payload.longitude,
        region=payload.region,
        occurred_at=payload.occurred_at,
        golden_time_minutes=payload.golden_time_minutes,
        required_capabilities=payload.required_capabilities,
        primary_agency_id=payload.primary_agency_id,
        status='active',
    )
    db.add(s)
    await db.commit()
    await db.refresh(s)

    s_loaded = (await db.execute(
        select(Scenario).where(Scenario.id == s.id)
    )).scalar_one()
    return to_response(s_loaded)


@router.get("",
            response_model=ScenarioListResponse,
            summary="시나리오 목록")
async def list_scenarios(
    status_filter: Optional[StatusType] = Query(None, alias="status"),
    type_filter: Optional[ScenarioType] = Query(None, alias="type"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> ScenarioListResponse:
    query = select(Scenario)
    if status_filter:
        query = query.where(Scenario.status == status_filter)
    if type_filter:
        query = query.where(Scenario.type == type_filter)
    query = query.order_by(Scenario.occurred_at.desc())

    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar_one()

    query = query.offset((page - 1) * size).limit(size)
    rows = (await db.execute(query)).scalars().all()

    return ScenarioListResponse(
        total=total,
        page=page,
        size=size,
        items=[to_response(s) for s in rows],
    )


@router.get("/{scenario_id}",
            response_model=ScenarioResponse,
            summary="시나리오 상세")
async def get_scenario(
    scenario_id: int,
    db: AsyncSession = Depends(get_db),
) -> ScenarioResponse:
    s = (await db.execute(
        select(Scenario).where(Scenario.id == scenario_id)
    )).scalar_one_or_none()
    if not s:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND",
                                     "message": f"시나리오 {scenario_id} 없음"})
    return to_response(s)


@router.patch("/{scenario_id}/status",
              response_model=ScenarioResponse,
              summary="시나리오 상태 변경")
async def update_scenario_status(
    scenario_id: int,
    payload: ScenarioStatusUpdate,
    db: AsyncSession = Depends(get_db),
) -> ScenarioResponse:
    s = (await db.execute(
        select(Scenario).where(Scenario.id == scenario_id)
    )).scalar_one_or_none()
    if not s:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND",
                                     "message": f"시나리오 {scenario_id} 없음"})

    s.status = payload.status
    await db.commit()
    await db.refresh(s)
    return to_response(s)
