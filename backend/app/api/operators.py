"""Operators API — 민간 드론 사업자 등록·조회·관리.

POST   /operators          사업자 등록 + 자동 페르소나 분류
GET    /operators          목록 (검색·필터)
GET    /operators/{id}     상세
PATCH  /operators/{id}     수정
DELETE /operators/{id}     비활성화 (soft delete)
"""
import re
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.db.models import Operator, Persona


router = APIRouter(prefix="/operators", tags=["operators"])


# ===== Schemas =====
class OperatorCreate(BaseModel):
    business_number: str = Field(..., description="사업자번호 (000-00-00000 형식)")
    name: str = Field(..., min_length=1, max_length=100)
    region: str
    region_detail: Optional[str] = None
    latitude: float = Field(..., ge=33.0, le=39.0, description="위도")
    longitude: float = Field(..., ge=124.0, le=132.0, description="경도")
    drones: list[str] = Field(default_factory=list)
    capabilities: list[str] = Field(default_factory=list)
    scale: Optional[str] = Field(default="solo")

    @field_validator('business_number')
    @classmethod
    def validate_business_number(cls, v: str) -> str:
        if not re.match(r'^\d{3}-\d{2}-\d{5}$', v):
            raise ValueError("사업자번호 형식: 000-00-00000")
        return v

    @field_validator('drones')
    @classmethod
    def validate_drones(cls, v: list) -> list:
        valid = {'agri', 'video', 'survey', 'inspect', 'misc'}
        for d in v:
            if d not in valid:
                raise ValueError(f"드론 유형 {d} 무효. 가능: {valid}")
        return v

    @field_validator('capabilities')
    @classmethod
    def validate_capabilities(cls, v: list) -> list:
        valid = {'night', 'bvlos', 'weather', 'fire', 'marine', 'urban'}
        for c in v:
            if c not in valid:
                raise ValueError(f"능력 {c} 무효. 가능: {valid}")
        return v


class OperatorUpdate(BaseModel):
    name: Optional[str] = None
    region_detail: Optional[str] = None
    drones: Optional[list[str]] = None
    capabilities: Optional[list[str]] = None
    scale: Optional[str] = None
    is_active: Optional[bool] = None


class PersonaSummary(BaseModel):
    id: int
    code: str
    name: str


class OperatorResponse(BaseModel):
    id: int
    business_number: str
    name: str
    region: str
    region_detail: Optional[str]
    latitude: float
    longitude: float
    drones: list
    capabilities: list
    scale: Optional[str]
    completed_missions: int
    is_active: bool
    persona: Optional[PersonaSummary]
    registered_at: str

    class Config:
        from_attributes = True


class OperatorListResponse(BaseModel):
    total: int
    page: int
    size: int
    items: list[OperatorResponse]


# ===== 페르소나 자동 분류 (룰 베이스) =====
def classify_persona(drones: list[str], capabilities: list[str],
                      scale: str, completed: int) -> int:
    """
    드론·능력·규모·이력 → 페르소나 ID

    docs/06_ML_SPEC.md 룰. Phase 2에서 XGBoost 모델로 대체.
    """
    cap_set = set(capabilities)
    drone_set = set(drones)

    if 'fire' in cap_set and 'night' in cap_set:
        return 1   # forest_night
    if 'agri' in drone_set and len(drones) <= 2:
        return 2   # agri_spray
    if 'inspect' in drone_set:
        return 3   # facility_inspect
    if 'video' in drone_set and len(drone_set) == 1:
        return 4   # video_pro
    if 'survey' in drone_set:
        return 5   # survey_precise
    if 'marine' in cap_set:
        return 6   # marine_special
    if 'bvlos' in cap_set and 'urban' in cap_set:
        return 7   # urban_bvlos
    if scale == 'mid' and len(drone_set) >= 3:
        return 10  # large_fleet
    if completed < 2:
        return 9   # newbie
    return 8       # versatile


def to_response(op: Operator) -> OperatorResponse:
    persona = None
    if op.persona:
        persona = PersonaSummary(id=op.persona.id, code=op.persona.code, name=op.persona.name)
    return OperatorResponse(
        id=op.id,
        business_number=op.business_number,
        name=op.name,
        region=op.region,
        region_detail=op.region_detail,
        latitude=float(op.latitude),
        longitude=float(op.longitude),
        drones=op.drones,
        capabilities=op.capabilities,
        scale=op.scale,
        completed_missions=op.completed_missions,
        is_active=op.is_active,
        persona=persona,
        registered_at=op.registered_at.isoformat() if op.registered_at else "",
    )


# ===== Endpoints =====
@router.post("",
             response_model=OperatorResponse,
             status_code=status.HTTP_201_CREATED,
             summary="사업자 등록 + 자동 페르소나 분류")
async def create_operator(
    payload: OperatorCreate,
    db: AsyncSession = Depends(get_db),
) -> OperatorResponse:
    # 중복 검사
    existing = (await db.execute(
        select(Operator).where(Operator.business_number == payload.business_number)
    )).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            detail={"code": "DUPLICATE", "message": "이미 등록된 사업자번호"},
        )

    persona_id = classify_persona(payload.drones, payload.capabilities,
                                   payload.scale or 'solo', 0)

    op = Operator(
        business_number=payload.business_number,
        name=payload.name,
        region=payload.region,
        region_detail=payload.region_detail,
        latitude=payload.latitude,
        longitude=payload.longitude,
        drones=payload.drones,
        capabilities=payload.capabilities,
        scale=payload.scale,
        completed_missions=0,
        persona_id=persona_id,
    )
    db.add(op)
    await db.commit()
    await db.refresh(op)
    # persona join refresh
    op_loaded = (await db.execute(
        select(Operator).where(Operator.id == op.id)
    )).scalar_one()
    return to_response(op_loaded)


@router.get("",
            response_model=OperatorListResponse,
            summary="사업자 목록 (필터)")
async def list_operators(
    region: Optional[str] = Query(None, description="지역 필터"),
    persona_id: Optional[int] = Query(None, description="페르소나 ID 필터"),
    capability: Optional[str] = Query(None, description="능력 필터 (1개)"),
    is_active: Optional[bool] = Query(True),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> OperatorListResponse:
    query = select(Operator)
    if is_active is not None:
        query = query.where(Operator.is_active == is_active)
    if region:
        query = query.where(Operator.region == region)
    if persona_id:
        query = query.where(Operator.persona_id == persona_id)
    if capability:
        # JSONB contains 검색
        query = query.where(Operator.capabilities.contains([capability]))

    # Count
    count_query = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_query)).scalar_one()

    # Pagination
    query = query.offset((page - 1) * size).limit(size)
    rows = (await db.execute(query)).scalars().all()

    return OperatorListResponse(
        total=total,
        page=page,
        size=size,
        items=[to_response(op) for op in rows],
    )


@router.get("/{operator_id}",
            response_model=OperatorResponse,
            summary="사업자 상세")
async def get_operator(
    operator_id: int,
    db: AsyncSession = Depends(get_db),
) -> OperatorResponse:
    op = (await db.execute(
        select(Operator).where(Operator.id == operator_id)
    )).scalar_one_or_none()
    if not op:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND",
                                     "message": f"사업자 {operator_id} 없음"})
    return to_response(op)


@router.patch("/{operator_id}",
              response_model=OperatorResponse,
              summary="사업자 수정")
async def update_operator(
    operator_id: int,
    payload: OperatorUpdate,
    db: AsyncSession = Depends(get_db),
) -> OperatorResponse:
    op = (await db.execute(
        select(Operator).where(Operator.id == operator_id)
    )).scalar_one_or_none()
    if not op:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND",
                                     "message": f"사업자 {operator_id} 없음"})

    # 업데이트 가능한 필드만
    update_data = payload.model_dump(exclude_unset=True)
    for k, v in update_data.items():
        setattr(op, k, v)

    # 능력·드론·규모 변경 시 페르소나 재분류
    if any(k in update_data for k in ['drones', 'capabilities', 'scale']):
        op.persona_id = classify_persona(
            op.drones, op.capabilities, op.scale or 'solo', op.completed_missions
        )

    await db.commit()
    await db.refresh(op)
    return to_response(op)


@router.delete("/{operator_id}",
               status_code=status.HTTP_204_NO_CONTENT,
               summary="사업자 비활성화 (soft delete)")
async def deactivate_operator(
    operator_id: int,
    db: AsyncSession = Depends(get_db),
):
    op = (await db.execute(
        select(Operator).where(Operator.id == operator_id)
    )).scalar_one_or_none()
    if not op:
        raise HTTPException(status.HTTP_404_NOT_FOUND,
                             detail={"code": "NOT_FOUND",
                                     "message": f"사업자 {operator_id} 없음"})
    op.is_active = False
    await db.commit()
    return None
