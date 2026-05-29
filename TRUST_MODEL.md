# TRUST GRADE MODEL · SkyMobilize

> **드론 사업자 재난동원 신뢰등급 모델 (Phase 1 시제품)**
>
> 우수사례 #1 "화물차 개인사업자 신용도 평가모델"과 동일 골격을
> 드론 사업자에 적용. 다부처 데이터 결합으로 "이 사업자에게 골든타임
> 임무를 맡겨도 되는가"를 등급(S/A/B/C/D)으로 산출.

---

## 1. 문제 정의

**입력**: 드론 사업자 1명의 메타·이력·이용 데이터
**출력**: `trust_score ∈ [0, 1]` + `trust_grade ∈ {S, A, B, C, D}`
**용도**: 매칭 5개 지표 중 1개 (가중치 0.20). 동일 거리·능력일 때 등급으로 우선순위 결정.

---

## 2. 입력 피처 (다부처 결합)

| # | 피처 | 출처 (실 운영) | Phase 1 시제품 | 정규화 |
|---|------|--------------|----------------|--------|
| 1 | `flight_hours_total` | 드론정보포털 비행이력 | 합성 (규모·이력 기반) | log → [0,1] |
| 2 | `incident_count_3y` | 교통안전공단·국토안전관리원 항공사고·준사고 | 합성 (역분포) | 1 − count/5 |
| 3 | `airspace_violations` | 드론정보포털 비행공역 위반 | 합성 (5% 발생 가정) | 1 − violations/3 |
| 4 | `completed_missions` | 자사 매칭 이력 (mobilizations) | 시드값 | min(1, n/20) |
| 5 | `avg_response_minutes` | mobilizations.requested→responded | 합성 (이력에 비례) | 1 − min(1, t/30) |
| 6 | `performance_avg` | mobilizations.performance_rating (1~5) | 합성 (4.0±0.5) | (rating − 1) / 4 |
| 7 | `business_age_years` | 국세청 사업자등록 | 합성 (regional_pool) | min(1, years/5) |
| 8 | `financial_health` | 신용정보 결합전문기관 (Phase 2) | Phase 1: 미사용 | (Phase 2) |

**가명정보 결합 트랙**:
피처 1, 2, 3, 7, 8은 모두 *외부 기관 데이터 결합* 시 가치가 폭증.
Phase 1에선 합성 라벨로 시연 → Phase 2에서 도로공사 결합전문기관 의뢰
계획을 발표 자료에 명시 → 가명정보 결합 가점 부분점수 노림.

---

## 3. 스코어 산출

```
trust_score = Σ wᵢ · fᵢ   (가중합)

가중치 (Phase 1, 룰기반):
  안전성 (incident + violations)     0.35
  운영능력 (hours + missions + resp) 0.30
  성과 (performance)                  0.20
  사업 안정성 (age + financial)       0.15
```

**Phase 2 ML 전환**: `mobilizations.performance_rating ≥ 4` 를 양성
라벨로 두고 XGBoost 분류기 학습 → 가중치 자동 도출. 이력 데이터
n ≥ 500 시점 전환.

---

## 4. 등급 컷오프

| 등급 | trust_score | 의미 | 매칭 동작 |
|------|------------|------|----------|
| **S** | ≥ 0.85 | 골든타임 임무 최우선 | 자동 우선 호출 |
| **A** | 0.70 ~ 0.85 | 일반 재난 임무 우선 | 정상 순위 |
| **B** | 0.55 ~ 0.70 | 보조 임무 적합 | 정상 순위 |
| **C** | 0.40 ~ 0.55 | 비핵심 임무만 | 경고 표시 |
| **D** | < 0.40 | 동원 비추 | 후순위 + 사유 표시 |

기대 분포 (합성 6,493명): S 8% · A 22% · B 35% · C 25% · D 10%.

---

## 5. 설명 가능성 (XAI)

매 매칭 응답에 `trust_breakdown`이 함께 나감:

```json
"trust": {
  "grade": "A",
  "score": 0.78,
  "components": {
    "safety":      0.92,
    "operations":  0.71,
    "performance": 0.80,
    "stability":   0.55
  },
  "top_drivers": [
    "최근 3년 무사고 (+안전성)",
    "이행 임무 14건 평균 4.3점 (+성과)",
    "사업 등록 2년 — 안정성 보통"
  ]
}
```

→ 심사위원이 "왜 이 사업자가 1순위인가" 질문 시 즉시 응답.

---

## 6. 가점 매핑

| 가점 | 어떻게 충족하는가 |
|------|------------------|
| **데이터 융합 (5점)** | 비행이력·사고·공역위반·매칭이력·사업등록 5+ 출처 결합 |
| **AI 학습 도구 (5점)** | Phase 2 XGBoost 등급 분류기 |
| **AI 분석 도구 (5점)** | 매칭 응답에 LLM 기반 trust_breakdown 자연어 설명 |
| **가명정보 결합 (5점)** | 사업자 등록·신용·사고이력의 결합전문기관 의뢰 로드맵 명시 |
| **안심구역 (5점)** | 1인 권한상 미실현 (Phase 3 비전) |

→ **현실적 가점: 15점, 부분점수 시 20점**

---

## 7. 구현 위치 (Phase 1)

- `backend/app/services/trust_service.py` — 점수 계산 + 등급 부여
- `backend/app/db/models.py` — Operator.trust_score, trust_grade 컬럼
- `backend/migrations/001_init_schema.sql` — 컬럼 추가 ALTER
- `scripts/generate_synthetic_data.py` — 합성 데이터에 라벨 부여
- `backend/app/services/matching_service.py` — 5개 지표 매칭에 trust 통합
- `backend/app/api/matching.py` — 응답에 trust 노출
