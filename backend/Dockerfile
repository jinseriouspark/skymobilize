# SkyMobilize FastAPI backend
# WeasyPrint(PDF) 의존: pango / cairo / harfbuzz / freetype 시스템 패키지
FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# WeasyPrint system deps + 한글 폰트
RUN apt-get update && apt-get install -y --no-install-recommends \
        libpango-1.0-0 \
        libpangoft2-1.0-0 \
        libharfbuzz0b \
        libcairo2 \
        libffi-dev \
        libgdk-pixbuf-2.0-0 \
        shared-mime-info \
        fonts-noto-cjk \
        fonts-noto-color-emoji \
        curl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 캐시 효율: requirements 먼저
COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY app ./app
COPY migrations ./migrations

# Render는 PORT 자동 주입, 로컬은 8000
ENV PORT=8000
EXPOSE 8000

# 헬스체크
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS "http://localhost:${PORT}/health" || exit 1

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
