"""Trust Service — 드론 사업자 재난동원 신뢰등급 산출.

TRUST_MODEL.md 의 산출 로직 구현.

다부처 데이터 결합 (Phase 1: 합성 / Phase 2: 가명정보 결합):
  - 비행이력 (드론정보포털)
  - 사고·준사고 (교통안전공단·국토안전관리원)
  - 공역 위반 (드론정보포털)
  - 매칭 이행 이력 (자사 mobilizations)
  - 평균 응답시간·평가 (자사 mobilizations)
  - 사업자 등록 (국세청)

출력: trust_score [0,1] · trust_grade {S,A,B,C,D} · trust_breakdown
"""
from dataclasses import dataclass
from math import log1p

# 4축 컴포넌트 가중치 (TRUST_MODEL.md §3)
COMPONENT_WEIGHTS = {
    'safety':      0.35,   # 안전성 — incident + violations
    'operations':  0.30,   # 운영능력 — hours + missions + response
    'performance': 0.20,   # 성과 — rating
    'stability':   0.15,   # 사업 안정성 — age + financial
}

# 등급 컷오프 (TRUST_MODEL.md §4)
GRADE_CUTOFFS = [
    ('S', 0.85),
    ('A', 0.70),
    ('B', 0.55),
    ('C', 0.40),
    ('D', 0.0),
]


@dataclass
class TrustInputs:
    """다부처 결합 입력 — Phase 1 합성, Phase 2 가명정보 결합으로 교체"""
    flight_hours_total: float = 0       # 드론정보포털
    incident_count_3y: int = 0          # 교통안전공단
    airspace_violations: int = 0        # 드론정보포털
    completed_missions: int = 0         # 자사
    avg_response_minutes: float = 0     # 자사
    performance_avg: float = 0          # 자사 (1~5)
    business_age_years: float = 0       # 국세청


def _safety_score(incidents: int, violations: int) -> float:
    incident_score = max(0.0, 1.0 - incidents / 5)
    violation_score = max(0.0, 1.0 - violations / 3)
    return 0.6 * incident_score + 0.4 * violation_score


def _operations_score(hours: float, missions: int, resp_min: float) -> float:
    hours_score = min(1.0, log1p(hours) / log1p(500))     # 500시간 만점
    mission_score = min(1.0, missions / 20)
    resp_score = max(0.0, 1.0 - min(1.0, resp_min / 30))  # 30분 이상이면 0
    return 0.4 * hours_score + 0.3 * mission_score + 0.3 * resp_score


def _performance_score(rating: float) -> float:
    if rating <= 0:
        return 0.5  # 미평가 — 중립
    return max(0.0, min(1.0, (rating - 1) / 4))           # 1~5 → 0~1


def _stability_score(age_years: float) -> float:
    return min(1.0, age_years / 5)                         # 5년 만점


def _grade(score: float) -> str:
    for grade, threshold in GRADE_CUTOFFS:
        if score >= threshold:
            return grade
    return 'D'


def _top_drivers(components: dict, inputs: TrustInputs) -> list[str]:
    """등급에 가장 크게 기여·감점한 요인 자연어 설명"""
    drivers = []
    if inputs.incident_count_3y == 0:
        drivers.append("최근 3년 무사고 (+안전성)")
    elif inputs.incident_count_3y >= 3:
        drivers.append(f"3년간 사고 {inputs.incident_count_3y}건 (-안전성)")

    if inputs.airspace_violations >= 2:
        drivers.append(f"공역 위반 {inputs.airspace_violations}회 (-안전성)")

    if inputs.completed_missions >= 10 and inputs.performance_avg >= 4.0:
        drivers.append(
            f"이행 임무 {inputs.completed_missions}건 평균 {inputs.performance_avg:.1f}점 (+성과)"
        )
    elif inputs.completed_missions < 2:
        drivers.append("이행 이력 부족 (-운영)")

    if inputs.business_age_years >= 3:
        drivers.append(f"사업 등록 {inputs.business_age_years:.0f}년 (+안정성)")
    elif inputs.business_age_years < 1:
        drivers.append("신규 사업자 (-안정성)")

    if inputs.flight_hours_total >= 200:
        drivers.append(f"비행 누적 {inputs.flight_hours_total:.0f}시간 (+운영)")

    return drivers[:4]   # 최대 4개


def compute_trust(inputs: TrustInputs) -> dict:
    """신뢰등급 산출. 매칭·라벨링·발표 모두 동일 함수 사용.

    Returns:
        {
          'score': float,
          'grade': 'S'/'A'/'B'/'C'/'D',
          'components': {safety, operations, performance, stability},
          'top_drivers': [...],
        }
    """
    components = {
        'safety':      _safety_score(inputs.incident_count_3y, inputs.airspace_violations),
        'operations':  _operations_score(inputs.flight_hours_total,
                                          inputs.completed_missions,
                                          inputs.avg_response_minutes),
        'performance': _performance_score(inputs.performance_avg),
        'stability':   _stability_score(inputs.business_age_years),
    }

    score = sum(COMPONENT_WEIGHTS[k] * v for k, v in components.items())
    score = round(score, 3)

    return {
        'score': score,
        'grade': _grade(score),
        'components': {k: round(v, 3) for k, v in components.items()},
        'top_drivers': _top_drivers(components, inputs),
    }


if __name__ == '__main__':
    print("=== Trust Service 데모 ===\n")

    cases = [
        ("S급 베테랑", TrustInputs(
            flight_hours_total=480, incident_count_3y=0, airspace_violations=0,
            completed_missions=22, avg_response_minutes=8, performance_avg=4.6,
            business_age_years=5,
        )),
        ("A급 중견", TrustInputs(
            flight_hours_total=160, incident_count_3y=0, airspace_violations=0,
            completed_missions=12, avg_response_minutes=14, performance_avg=4.2,
            business_age_years=3,
        )),
        ("C급 신생", TrustInputs(
            flight_hours_total=30, incident_count_3y=1, airspace_violations=0,
            completed_missions=2, avg_response_minutes=22, performance_avg=3.6,
            business_age_years=0.5,
        )),
        ("D급 리스크", TrustInputs(
            flight_hours_total=60, incident_count_3y=3, airspace_violations=2,
            completed_missions=4, avg_response_minutes=25, performance_avg=2.8,
            business_age_years=1,
        )),
    ]

    for name, inp in cases:
        r = compute_trust(inp)
        print(f"[{name}] grade={r['grade']} score={r['score']}")
        for k, v in r['components'].items():
            print(f"  {k:12s} {v}")
        for d in r['top_drivers']:
            print(f"  · {d}")
        print()
