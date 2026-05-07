"""Mobilizations + Agencies API.

Mobilization (동원 요청):
  POST   /mobilizations          새 동원 요청
  GET    /mobilizations          이력 조회
  PATCH  /mobilizations/{id}     상태 변경 (accepted / dispatched / completed / rejected)

Agencies (부처):
  GET    /agencies               부처 목록
"""
from datetime import datetime
from typing import Optional, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.db.models import Mobilization, Scenario, Operator, Agency


# =====================================================================
# Mobilization API
# =====================================================================
mobilization_router = APIRouter(prefix="/mobilizations", tags=["mobilizations"])


MobilizationStatus = Literal['requested', 'accepted', 'dispatched', 'completed', 'rejected']


class MobilizationCreate(BaseModel):
    scenario_id: int
    operator_id: int
    agency_id: Optional[int] = None
    notes: Optional[str] = None


class MobilizationStatusUpdate(BaseModel):
    status: MobilizationStatus
    notes: Optional[str] = None
    performance_rating: Optional[int] = Field(default=None, ge=1, le=5)


class MobilizationResponse(BaseModel):
    id: int
    scenario_id: int
    operator_id: int
    operator_name: str
    agency_id: Optional[int]
    status: str
    requested_at: str
    responded_at: Optional[str]
    dispatched_at: Optional[str]
    completed_at: Optional[str]
    performance_rating: Optional[int]
    notes: Optional[str]


def mobilization_to_response(m: Mobilization, op_name: str) -> MobilizationResponse:
    return MobilizationResponse(
        id=m.id,
        scenario_id=m.scenario_id,
        operator_id=m.operator_id,
        operator_name=op_name,
        agency_id=m.agency_id,
        status=m.status,
        requested_at=m.requested_at.isoformat() if m.requested_at else "",
        responded_at=m.responded_at.isoformat() if m.responded_at else None,
        dispatched_at=m.dispatched_at.isoformat() if m.dispatched_at else None,
        completed_at=m.completed_at.isoformat() if m.completed_at else None,
        performance_rating=m.performance_rating,
        notes=m.notes,
    )


@mobilization_router.post("",
                          response_model=MobilizationResponse,
                          status_code=status.HTTP_201_CREATED,
                          summary="동원 요청 생성")
async def create_mobilization(
    payload: MobilizationCreate,
    db: AsyncSession = Depends(get_db),
) -> MobilizationResponse:
    # 시나리오·사업자 존재 확인
    scenario = (await db.execute(
        select(Scenario).where(Scenario.id == payload.scenario_id)
    )).scalar_one_or_none()
    if not scenario:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "SCENARIO_NOT_FOUND"})

    op = (await db.execute(
        select(Operator).where(Operator.id == payload.operator_id)
    )).scalar_one_or_none()
    if not op:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "OPERATOR_NOT_FOUND"})
    if not op.is_active:
        raise HTTPException(status.HTTP_409_CONFLICT,
                             detail={"code": "OPERATOR_INACTIVE",
                                     "message": "비활성 사업자"})

    m = Mobilization(
        scenario_id=payload.scenario_id,
        operator_id=payload.operator_id,
        agency_id=payload.agency_id,
        notes=payload.notes,
        status='requested',
    )
    db.add(m)
    await db.commit()
    await db.refresh(m)
    return mobilization_to_response(m, op.name)


@mobilization_router.get("",
                         summary="동원 이력 조회")
async def list_mobilizations(
    scenario_id: Optional[int] = Query(None),
    operator_id: Optional[int] = Query(None),
    status_filter: Optional[MobilizationStatus] = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    query = select(Mobilization, Operator.name).join(
        Operator, Mobilization.operator_id == Operator.id
    )
    if scenario_id:
        query = query.where(Mobilization.scenario_id == scenario_id)
    if operator_id:
        query = query.where(Mobilization.operator_id == operator_id)
    if status_filter:
        query = query.where(Mobilization.status == status_filter)
    query = query.order_by(Mobilization.created_at.desc())

    rows = (await db.execute(query.offset((page - 1) * size).limit(size))).all()
    return {
        "page": page,
        "size": size,
        "items": [mobilization_to_response(m, op_name) for m, op_name in rows],
    }


@mobilization_router.patch("/{mobilization_id}",
                           response_model=MobilizationResponse,
                           summary="동원 상태 변경")
async def update_mobilization(
    mobilization_id: int,
    payload: MobilizationStatusUpdate,
    db: AsyncSession = Depends(get_db),
) -> MobilizationResponse:
    m = (await db.execute(
        select(Mobilization).where(Mobilization.id == mobilization_id)
    )).scalar_one_or_none()
    if not m:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND"})

    # 상태 변경 시 timestamp 자동 기록
    now = datetime.utcnow()
    if payload.status == 'accepted' and not m.responded_at:
        m.responded_at = now
    elif payload.status == 'dispatched' and not m.dispatched_at:
        m.dispatched_at = now
    elif payload.status == 'completed' and not m.completed_at:
        m.completed_at = now

    m.status = payload.status
    if payload.notes:
        m.notes = payload.notes
    if payload.performance_rating:
        m.performance_rating = payload.performance_rating

    await db.commit()
    await db.refresh(m)

    op = (await db.execute(
        select(Operator).where(Operator.id == m.operator_id)
    )).scalar_one()

    # 완료 시 사업자 이행 횟수 자동 증가
    if payload.status == 'completed':
        op.completed_missions = (op.completed_missions or 0) + 1
        await db.commit()

    return mobilization_to_response(m, op.name)


# =====================================================================
# Agencies API
# =====================================================================
agency_router = APIRouter(prefix="/agencies", tags=["agencies"])


class AgencyResponse(BaseModel):
    id: int
    code: str
    name: str
    short_name: str
    type: str
    jurisdictions: list


@agency_router.get("",
                   summary="부처 목록")
async def list_agencies(db: AsyncSession = Depends(get_db)):
    agencies = (await db.execute(select(Agency))).scalars().all()
    return {
        "items": [
            AgencyResponse(
                id=a.id, code=a.code, name=a.name,
                short_name=a.short_name, type=a.type,
                jurisdictions=a.jurisdictions or [],
            )
            for a in agencies
        ]
    }


@agency_router.get("/{agency_id}",
                   response_model=AgencyResponse,
                   summary="부처 상세")
async def get_agency(agency_id: int, db: AsyncSession = Depends(get_db)) -> AgencyResponse:
    a = (await db.execute(
        select(Agency).where(Agency.id == agency_id)
    )).scalar_one_or_none()
    if not a:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND"})
    return AgencyResponse(
        id=a.id, code=a.code, name=a.name,
        short_name=a.short_name, type=a.type,
        jurisdictions=a.jurisdictions or [],
    )
