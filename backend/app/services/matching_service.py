"""Matching Service — 부처와 민간 드론 사업자를 매칭.

W1 패키지에서 검증된 알고리즘 (강원드론컴퍼니 99.32점 / 부산영상드론 6.50점).
AUDMAKER 페르소나 매칭 엔진의 드론 버전.
"""
from dataclasses import dataclass
from math import radians, sin, cos, sqrt, atan2

# 매칭 가중치 — 5개 지표 (TRUST_MODEL.md 통합으로 history 흡수)
# capability·distance·goldentime은 0.6 합으로 유지, trust 0.20 신설,
# availability·history는 trust에 흡수돼 비중 축소.
WEIGHTS = {
    'capability':  0.35,
    'distance':    0.20,
    'goldentime':  0.20,
    'trust':       0.20,
    'availability': 0.05,
}

MAX_DISTANCE_KM = 100  # 100km 이상은 거리 점수 0


@dataclass
class MatchResult:
    operator_id: int
    operator_name: str
    persona_name: str
    fitness_score: float
    predicted_arrival_minutes: float
    confidence_low: float
    confidence_high: float
    meets_golden_time: bool
    trust_grade: str
    trust_score: float
    trust_breakdown: dict
    reasons: list[str]
    component_scores: dict[str, float]


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """두 좌표 간 거리 (km)"""
    R = 6371
    dlat = radians(lat2 - lat1)
    dlon = radians(lon2 - lon1)
    a = sin(dlat / 2)**2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2)**2
    c = 2 * atan2(sqrt(a), sqrt(1 - a))
    return R * c


def _capability_similarity(required: list[str], operator_caps: list[str]) -> float:
    if not required:
        return 1.0
    matched = set(required) & set(operator_caps)
    return len(matched) / len(required)


def _distance_score(distance_km: float) -> float:
    return max(0.0, 1.0 - distance_km / MAX_DISTANCE_KM)


def _goldentime_score(predicted_minutes: float, golden_time: int) -> float:
    if predicted_minutes <= golden_time:
        return 1.0
    overtime = predicted_minutes - golden_time
    return max(0.0, 1.0 - overtime / 30)


def _generate_reasons(scores: dict, operator: dict, distance_km: float,
                       scenario: dict, trust_grade: str) -> list[str]:
    reasons = [f"거리 {distance_km:.1f}km"]
    op_caps = operator.get('capabilities', [])
    required = scenario.get('required_capabilities', [])
    matched_caps = set(required) & set(op_caps)

    if 'night' in matched_caps:
        reasons.append("야간 비행 가능")
    if 'bvlos' in matched_caps:
        reasons.append("BVLOS 가능")
    if 'weather' in matched_caps:
        reasons.append("악천후 운용 가능")
    if 'fire' in matched_caps:
        reasons.append("산불 대응 경험")
    if 'marine' in matched_caps:
        reasons.append("해양 비행 가능")

    if scores['capability'] > 0.8 and operator.get('persona_name'):
        reasons.append(f"{operator['persona_name']} 페르소나")

    if trust_grade in ('S', 'A'):
        reasons.append(f"신뢰등급 {trust_grade}")
    elif trust_grade == 'D':
        reasons.append(f"⚠ 신뢰등급 D (검토 필요)")

    return reasons


def calculate_match_score(scenario: dict, operator: dict, goldentime_predictor=None) -> MatchResult:
    """단일 사업자 적합도 계산"""
    capability_score = _capability_similarity(
        scenario.get('required_capabilities', []),
        operator.get('capabilities', []),
    )

    distance_km = haversine(
        scenario['latitude'], scenario['longitude'],
        operator['latitude'], operator['longitude'],
    )
    distance_score = _distance_score(distance_km)

    if goldentime_predictor:
        prediction = goldentime_predictor.predict_one(scenario, operator)
        predicted = prediction['predicted']
        low, high = prediction['low'], prediction['high']
    else:
        # Fallback: 거리 / 평균 속도 60km/h
        predicted = (distance_km / 60) * 60
        low, high = predicted * 0.8, predicted * 1.3

    golden_time = scenario.get('golden_time_minutes', 30)
    goldentime_score = _goldentime_score(predicted, golden_time)
    meets_golden_time = predicted <= golden_time

    availability_score = 1.0 if operator.get('is_active', True) else 0
    trust_score = float(operator.get('trust_score') or 0)
    trust_grade = operator.get('trust_grade') or 'C'
    trust_breakdown = operator.get('trust_breakdown') or {}

    component_scores = {
        'capability':  capability_score,
        'distance':    distance_score,
        'goldentime':  goldentime_score,
        'trust':       trust_score,
        'availability': availability_score,
    }
    final_score = sum(WEIGHTS[k] * v for k, v in component_scores.items()) * 100

    return MatchResult(
        operator_id=operator['id'],
        operator_name=operator['name'],
        persona_name=operator.get('persona_name', ''),
        fitness_score=round(final_score, 2),
        predicted_arrival_minutes=round(predicted, 1),
        confidence_low=round(low, 1),
        confidence_high=round(high, 1),
        meets_golden_time=meets_golden_time,
        trust_grade=trust_grade,
        trust_score=trust_score,
        trust_breakdown=trust_breakdown,
        reasons=_generate_reasons(component_scores, operator, distance_km, scenario, trust_grade),
        component_scores=component_scores,
    )


def rank_operators(scenario: dict, operators: list[dict], top_n: int = 10,
                   min_score: float = 0, goldentime_predictor=None) -> list[MatchResult]:
    results = [calculate_match_score(scenario, op, goldentime_predictor) for op in operators]
    results = [r for r in results if r.fitness_score >= min_score]
    results.sort(key=lambda r: r.fitness_score, reverse=True)
    return results[:top_n]
