# SkyMobilize · W2 풀스택 패키지

> **W2 작업 완성**. 백엔드 17개 API 엔드포인트 + 매칭 알고리즘 + PDF 보고서 자동 생성 + 22개 단위 테스트 통과.

---

## 📦 구성

```
skymobilize_w2/
├── README.md                                     이 파일
├── SETUP.md                                      ⭐ 1시간 환경 셋업 가이드
├── backend/
│   ├── requirements.txt
│   ├── migrations/
│   │   └── 001_init_schema.sql                  PostgreSQL 스키마 (테이블 7 + 시드 16)
│   ├── app/
│   │   ├── main.py                              FastAPI 진입점
│   │   ├── api/
│   │   │   ├── operators.py                     사업자 등록·조회 (5 endpoints)
│   │   │   ├── scenarios.py                     재난 시나리오 (4)
│   │   │   ├── matching.py                      ⭐ 매칭 알고리즘 (1)
│   │   │   ├── mobilizations.py                 동원 + 부처 (3 + 2)
│   │   │   └── reports.py                       PDF 보고서 (2)
│   │   ├── services/
│   │   │   └── matching_service.py              ⭐ 검증된 매칭 알고리즘
│   │   ├── db/
│   │   │   ├── models.py                        SQLAlchemy 모델 6개
│   │   │   └── session.py                       async DB 세션
│   │   └── templates/
│   │       └── base.html                        ⭐ WeasyPrint 부처 보고서 양식
│   └── tests/
│       ├── test_matching_service.py             12 테스트 PASS
│       └── test_persona_classification.py       10 테스트 PASS
└── scripts/
    └── generate_synthetic_data.py               ⭐ 6,493명 + 분포 검증 ±2%
```

---

## ✅ W2 검증 완료 항목

| 항목 | 결과 |
|---|---|
| PostgreSQL 스키마 SQL 파싱 | 29 statement ✅ |
| 합성 데이터 6,493명 생성 + 분포 검증 | 지역·규모 ±2% ✅ |
| 합성 INSERT SQL 6,503개 PostgreSQL 문법 | 통과 ✅ |
| SQLAlchemy 모델 6개 | import OK ✅ |
| **FastAPI 라우트 17개 등록** | OK ✅ |
| **매칭 알고리즘 단위 테스트** | **12/12 PASS** ✅ |
| **페르소나 분류 룰 단위 테스트** | **10/10 PASS** ✅ |
| **PDF 부처 보고서 렌더링** | **61KB 2페이지 ✅** |

---

## 🔌 API 엔드포인트 17개

### Operators (사업자) — 5개
- `POST   /api/v1/operators` 사업자 등록 + 자동 페르소나 분류
- `GET    /api/v1/operators` 목록 (지역·페르소나·능력 필터)
- `GET    /api/v1/operators/{id}` 상세
- `PATCH  /api/v1/operators/{id}` 수정 (능력 변경 시 페르소나 재분류)
- `DELETE /api/v1/operators/{id}` 비활성화 (soft delete)

### Scenarios (재난) — 4개
- `POST   /api/v1/scenarios` 재난 시나리오 생성
- `GET    /api/v1/scenarios` 목록 (status·type 필터)
- `GET    /api/v1/scenarios/{id}` 상세
- `PATCH  /api/v1/scenarios/{id}/status` 상태 변경 (resolved/cancelled)

### Matching ⭐ — 1개
- `POST   /api/v1/scenarios/{id}/match` **재난 ↔ 사업자 매칭 실행**

### Mobilizations (동원) — 3개
- `POST   /api/v1/mobilizations` 동원 요청
- `GET    /api/v1/mobilizations` 이력 조회
- `PATCH  /api/v1/mobilizations/{id}` 상태 변경 (자동 timestamp + 완료 시 이력 증가)

### Agencies (부처) — 2개
- `GET    /api/v1/agencies` 부처 목록
- `GET    /api/v1/agencies/{id}` 부처 상세

### Reports (PDF) ⭐ — 2개
- `POST   /api/v1/reports/generate` **부처 양식 PDF 자동 생성** (WeasyPrint)
- `GET    /api/v1/reports/{id}/download` PDF 다운로드

---

## 🚀 진슬님이 할 일

### 1. 환경 셋업 (1시간) — `SETUP.md`
- Supabase 프로젝트 생성
- 스키마 적용
- 합성 데이터 6,493명 시드

### 2. FastAPI 실행
```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload
```

### 3. 데모 시나리오 (E2E 테스트)

```bash
# ① 부처 목록
curl http://localhost:8000/api/v1/agencies

# ② 시나리오 1번 (강원 평창 산불) 매칭
curl -X POST http://localhost:8000/api/v1/scenarios/1/match \
  -H "Content-Type: application/json" \
  -d '{"top_n": 5}'

# ③ 매칭 결과로 PDF 생성
curl -X POST http://localhost:8000/api/v1/reports/generate \
  -H "Content-Type: application/json" \
  -d '{"scenario_id": 1, "top_n": 5}'

# ④ PDF 다운로드 (응답의 download_url)
curl http://localhost:8000/api/v1/reports/{report_id}/download \
  -o report.pdf
```

### 4. OpenAPI 문서
- http://localhost:8000/docs (Swagger UI)
- http://localhost:8000/redoc

---

## 🎬 W2 잔여 (옵션)

### Phase 1 데모 한정 — 선택
- ⬜ 매칭 응답 시간 < 3초 측정 (6,493명 기준)
- ⬜ Persona Classifier ML 모델 학습 (XGBoost)
- ⬜ Goldentime Predictor ML 모델 학습 (XGBoost 회귀)

### W3 (다음 주) — 프론트엔드
- ⬜ Next.js 화면 3개 (사업자 등록·매칭·대시보드)
- ⬜ Leaflet 지도
- ⬜ 데모 시나리오 3건 사전 입력
- ⬜ 시연 동영상 녹화

### W4 (5/22~5/23) — 출품
- ⬜ 제안서 PDF
- ⬜ 발표자료 10슬라이드
- ⬜ 제출

---

## 🛡️ 진슬님이 막히는 부분

다음 중 하나라도 막히면 즉시 알려주세요:

- Supabase 연결 (DATABASE_URL 형식)
- 스키마 적용 시 권한 오류
- 합성 데이터 시드 후 분포 검증
- FastAPI 실행 시 import 오류
- 매칭 API 응답 시간 (>3초이면 인덱스 추가)
- PDF 생성 시 한글 깨짐 (폰트 설정)

---

## 📊 핵심 성능 지표

- 매칭 응답 시간: <3초 (6,493명 기준 목표)
- PDF 생성 시간: <5초
- API 처리 동시 요청: 100 (Phase 1)
- DB 사이즈: ~2.3MB (시드 후)
