# SkyMobilize

> **재난 대응 민간 드론 즉시 동원 매칭 콕핏**
> 전국 사업자 6,493명 풀 → 골든타임 안에 매칭 → 부처 PDF 보고서 자동 생성

[![status](https://img.shields.io/badge/status-W3-success)]() [![next](https://img.shields.io/badge/Next.js-14-black)]() [![fastapi](https://img.shields.io/badge/FastAPI-0.115-009688)]() [![claude](https://img.shields.io/badge/Claude-Sonnet%204.6-D77757)]()

---

## 🌐 라이브

| | |
|---|---|
| **데모** | _배포 후 채워질 자리_ — `https://skymobilize.vercel.app` |
| **API** | _배포 후_ — `https://skymobilize-backend.onrender.com/docs` |
| **시연 영상** | _녹화 후_ |

---

## 🎯 한 줄

재난(산불·홍수·해양·도서응급·지진) 발생 즉시,
**6,493명 민간 드론 사업자 풀**에서
**거리·역량·골든타임·이력·가용성** 5축 가중 매칭으로 상위 N명 추천 +
부처 양식 PDF 자동 생성.

## 🧠 데이터 융합 + AI

- **데이터 융합 7+ 출처**: 사업자 등록 / 행정구역(2018) / 기상청(KMA) / 한국공항공사 / 페르소나 분류 / 매칭 이력 / 부처 매핑
- **AI 학습**: 페르소나 분류 룰베이스 + (XGBoost 옵션)
- **AI 분석**: Claude Sonnet 4.6 + LangGraph 4-노드 (intent → plan → match → respond)

---

## 🖥️ 화면

| 화면 | 핵심 |
|---|---|
| `/` | 다크 콕핏 홈 + 라이브 메트릭 + CTA |
| `/matching` | 좌 시나리오 패널 + **3D 글로브** + 우 매칭 결과 (component_scores 5-bar + ETA 신뢰구간 + Golden Timeline) |
| `/agents` | 자연어 콘솔 (4-노드 파이프라인 시각화) |

디자인: Linear / Vercel / Bloomberg Terminal 계열 다크 콕핏.
색상 시맨틱: 🔴 재난 / 🟢 매칭 / 🔵 드론 / 🟡 자원

---

## 🛠️ 스택

```
Frontend  Next.js 14 · Tailwind · Three.js (자체 글로브) · TypeScript
Backend   FastAPI · SQLAlchemy(async) · LangGraph · Anthropic SDK · WeasyPrint
DB        PostgreSQL (Supabase 한국 리전)
Deploy    Vercel(frontend) + Render(backend Docker) + Supabase(DB)
```

---

## ⚡ 로컬 실행

### 1. DB
`SETUP.md` 참고 — Supabase 또는 로컬 Postgres에 `backend/migrations/001_init_schema.sql` + `002_seed_data.sql` 적용.

### 2. Backend
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # 키 채우기 (ANTHROPIC_API_KEY, DATABASE_URL)

# macOS WeasyPrint deps
brew install pango libffi gdk-pixbuf cairo

DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib \
  uvicorn app.main:app --reload --port 8000
```

### 3. Frontend
```bash
cd frontend
pnpm install
echo "NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1" > .env.local
pnpm dev   # http://localhost:3000
```

---

## 🚀 배포

### Frontend → Vercel
1. Vercel → New Project → **Import** `jinseriouspark/skymobilize`
2. **Root Directory**: `frontend`
3. Environment Variables: `NEXT_PUBLIC_API_URL=https://<your-render-url>/api/v1`
4. Deploy

### Backend → Render
1. Render → New → **Blueprint** → 이 repo 선택 → `render.yaml` 자동 인식
2. 환경변수 입력:
   - `DATABASE_URL` (Supabase Connection string)
   - `ANTHROPIC_API_KEY`
   - `KMA_SERVICE_KEY`, `KAA_SERVICE_KEY` (옵션)
   - `CORS_ORIGINS` (Vercel URL 추가)
3. Deploy. 첫 빌드 5–8분 (WeasyPrint 시스템 패키지 설치).

### DB → Supabase
1. https://supabase.com → New Project (Northeast Asia · Seoul)
2. SQL Editor → `backend/migrations/001_init_schema.sql` 실행
3. 시드: `cd scripts && python3 generate_synthetic_data.py --count 6493 --output ../backend/migrations/002_seed_data.sql` 후 SQL Editor에 붙여넣기
4. Settings → Database → **Connection string** 복사 → Render의 `DATABASE_URL`

---

## 📊 매칭 알고리즘

5개 component (각 0~1로 정규화) 가중합:

| component | 의미 | 기본 가중치 |
|---|---|---|
| `capability` | 시나리오 요구 능력 ∩ 사업자 능력 비율 | 0.30 |
| `distance` | 사업자 ↔ 사고지점 거리 (가까울수록 ↑) | 0.25 |
| `goldentime` | 예상 도착 분 vs 골든타임 | 0.25 |
| `availability` | 사업자 active 상태 | 0.10 |
| `history` | 과거 미션 수행 이력 | 0.10 |

→ `fitness_score = Σ wᵢ · scoreᵢ × 100`

응답 시간 목표: **< 3초** (6,493명 기준).

---

## 📜 라이선스 / 대회

2026 국토교통 데이터활용 경진대회 출품작
박진슬 · pressame@gmail.com
