"""SkyMobilize Backend API
재난 시 민간 드론 동원 매칭 플랫폼.
"""
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import operators, scenarios, matching, reports, agents
from app.api.mobilizations import mobilization_router, agency_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("🚁 SkyMobilize starting")
    yield
    print("🚁 SkyMobilize shutting down")


app = FastAPI(
    title="SkyMobilize API",
    description="재난 시 민간 드론 즉시 동원 매칭 플랫폼",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "https://skymobilize.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(operators.router,  prefix="/api/v1")
app.include_router(scenarios.router,  prefix="/api/v1")
app.include_router(matching.router,   prefix="/api/v1")
app.include_router(mobilization_router, prefix="/api/v1")
app.include_router(agency_router,     prefix="/api/v1")
app.include_router(reports.router,    prefix="/api/v1")
app.include_router(agents.router,     prefix="/api/v1")  # 🎯 AI 분석 도구 가점


@app.get("/health")
async def health():
    return {"status": "ok", "service": "skymobilize", "version": "0.1.0"}


@app.get("/")
async def root():
    return {
        "service": "SkyMobilize",
        "tagline": "재난 시 민간 드론 즉시 동원 매칭",
        "docs": "/docs",
        "api": "/api/v1",
    }
