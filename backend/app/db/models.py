"""SQLAlchemy 모델 — PostgreSQL 스키마 매핑.

migrations/001_init_schema.sql 의 테이블 7개와 1:1 대응.
"""
from datetime import datetime
from typing import Optional

from sqlalchemy import (
    Column, Integer, String, Text, Float, Boolean, DateTime,
    ForeignKey, Numeric, ARRAY,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Persona(Base):
    __tablename__ = 'personas'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    capabilities: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    region_strength: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)


class Agency(Base):
    __tablename__ = 'agencies'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    short_name: Mapped[str] = mapped_column(String(50), nullable=False)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    jurisdictions: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    contact_email: Mapped[Optional[str]] = mapped_column(String(200))
    contact_phone: Mapped[Optional[str]] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)


class Operator(Base):
    __tablename__ = 'operators'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    business_number: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    region: Mapped[str] = mapped_column(String(50), nullable=False)
    region_detail: Mapped[Optional[str]] = mapped_column(String(100))
    latitude: Mapped[float] = mapped_column(Numeric(10, 7), nullable=False)
    longitude: Mapped[float] = mapped_column(Numeric(10, 7), nullable=False)

    drones: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)
    capabilities: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)

    scale: Mapped[Optional[str]] = mapped_column(String(20))
    registered_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                     default=datetime.utcnow, nullable=False)
    last_active_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_missions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    persona_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey('personas.id', ondelete='SET NULL'))
    persona_score: Mapped[Optional[float]] = mapped_column(Float)

    trust_score: Mapped[Optional[float]] = mapped_column(Float)
    trust_grade: Mapped[Optional[str]] = mapped_column(String(1))
    trust_breakdown: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)

    persona: Mapped[Optional['Persona']] = relationship('Persona', lazy='joined')


class Scenario(Base):
    __tablename__ = 'scenarios'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    type: Mapped[str] = mapped_column(String(30), nullable=False)
    subtype: Mapped[Optional[str]] = mapped_column(String(50))
    severity: Mapped[str] = mapped_column(String(10), default='medium', nullable=False)

    latitude: Mapped[float] = mapped_column(Numeric(10, 7), nullable=False)
    longitude: Mapped[float] = mapped_column(Numeric(10, 7), nullable=False)
    region: Mapped[Optional[str]] = mapped_column(String(50))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    golden_time_minutes: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    required_capabilities: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)

    primary_agency_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey('agencies.id', ondelete='SET NULL'))
    secondary_agency_ids: Mapped[list[int]] = mapped_column(ARRAY(Integer), default=list)

    status: Mapped[str] = mapped_column(String(20), default='active', nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)

    primary_agency: Mapped[Optional['Agency']] = relationship('Agency', lazy='joined')


class Matching(Base):
    __tablename__ = 'matchings'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scenario_id: Mapped[int] = mapped_column(
        Integer, ForeignKey('scenarios.id', ondelete='CASCADE'), nullable=False)
    operator_id: Mapped[int] = mapped_column(
        Integer, ForeignKey('operators.id', ondelete='CASCADE'), nullable=False)

    fitness_score: Mapped[float] = mapped_column(Float, nullable=False)
    component_scores: Mapped[dict] = mapped_column(JSONB, default=dict, nullable=False)

    predicted_arrival_minutes: Mapped[float] = mapped_column(Float, nullable=False)
    confidence_low: Mapped[Optional[float]] = mapped_column(Float)
    confidence_high: Mapped[Optional[float]] = mapped_column(Float)
    meets_golden_time: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    reasons: Mapped[list] = mapped_column(JSONB, default=list, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)


class Mobilization(Base):
    __tablename__ = 'mobilizations'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    scenario_id: Mapped[int] = mapped_column(
        Integer, ForeignKey('scenarios.id', ondelete='CASCADE'), nullable=False)
    operator_id: Mapped[int] = mapped_column(
        Integer, ForeignKey('operators.id', ondelete='CASCADE'), nullable=False)
    agency_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey('agencies.id', ondelete='SET NULL'))

    status: Mapped[str] = mapped_column(String(20), default='requested', nullable=False)

    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                    default=datetime.utcnow, nullable=False)
    responded_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    dispatched_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))

    performance_rating: Mapped[Optional[int]] = mapped_column(Integer)
    notes: Mapped[Optional[str]] = mapped_column(Text)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),
                                                  default=datetime.utcnow, nullable=False)
