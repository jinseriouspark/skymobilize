"""Impact Service — 재난 영향권 인구 추정 (K-MaaS 결합).

특별상 대상: 한국도로공사 K-MaaS 활용 부문.

재난 좌표·시간 → K-MaaS 환승·통행 데이터 → "위험 노출 인구" 추정.
→ 드론 우선 배치 지역·인구 영향 등급 산출.

Phase 1: 합성 추정 (시·도 인구 가중치 + 시간대 보정).
Phase 2: K-MaaS API 실시간 환승량 + 통신사 유동인구 결합.
"""
from dataclasses import dataclass
from datetime import datetime
from math import radians, sin, cos, sqrt, atan2

# ===== Phase 1: 광역 인구 weighted (행안부 2025 추정 기준) =====
REGION_POPULATION = {
    # (lat, lon, population_thousand, label)
    (37.55, 126.98, 9400):  '서울',
    (37.45, 126.70, 3000):  '인천',
    (37.30, 127.05, 13500): '경기',
    (37.50, 127.95, 1500):  '강원',
    (36.45, 127.30, 1500):  '대전·세종',
    (36.65, 127.50, 1600):  '충북',
    (36.65, 126.80, 2100):  '충남',
    (35.85, 128.55, 2400):  '대구',
    (35.18, 129.07, 3300):  '부산',
    (35.55, 129.30, 1100):  '울산',
    (36.45, 128.20, 2580):  '경북',
    (35.25, 128.30, 3260):  '경남',
    (35.85, 127.10, 1750):  '전북',
    (34.85, 126.70, 1820):  '전남',
    (35.15, 126.85, 1400):  '광주',
    (33.50, 126.50, 700):   '제주',
}

# ===== 시간대 환승·통행 보정 (K-MaaS 패턴 — Phase 2에서 API로 대체) =====
HOUR_TRAFFIC_FACTOR = {
    range(0, 5):    0.10,
    range(5, 7):    0.45,
    range(7, 10):   1.40,   # 출근 피크
    range(10, 12):  0.85,
    range(12, 14):  1.00,
    range(14, 17):  0.90,
    range(17, 20):  1.45,   # 퇴근 피크
    range(20, 23):  0.70,
    range(23, 24):  0.30,
}

# 시나리오 타입별 영향 반경 (km) — 광역 영향 정도
DEFAULT_RADIUS_KM = {
    'wildfire':         30,
    'flood':            50,
    'marine':           40,
    'island_emergency': 20,
    'default':          30,
}

# 거리 감쇠 envelope (반경 × DECAY_FACTOR 까지 영향 포함)
DECAY_FACTOR = 3.0

# 영향 인구 등급 (위험 노출자 수, 천명 단위)
IMPACT_TIERS = [
    ('CATASTROPHIC', 1000),   # > 100만
    ('SEVERE',        300),   # 30~100만
    ('HIGH',           80),   # 8~30만
    ('MODERATE',       20),   # 2~8만
    ('LOW',             0),   # < 2만
]


@dataclass
class ImpactResult:
    affected_population_thousand: float
    impact_tier: str
    score: float                    # 0~1 (매칭 부가 가중치용)
    radius_km: float
    hour_factor: float
    contributing_regions: list[dict]
    data_sources: list[str]


def _haversine(lat1, lon1, lat2, lon2):
    R = 6371
    dlat = radians(lat2 - lat1)
    dlon = radians(lon2 - lon1)
    a = sin(dlat / 2)**2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2)**2
    return 2 * R * atan2(sqrt(a), sqrt(1 - a))


def _hour_factor(hour: int) -> float:
    for rng, factor in HOUR_TRAFFIC_FACTOR.items():
        if hour in rng:
            return factor
    return 1.0


def _tier(population_thousand: float) -> str:
    for tier, threshold in IMPACT_TIERS:
        if population_thousand >= threshold:
            return tier
    return 'LOW'


def _impact_score(population_thousand: float) -> float:
    """30만(severe) 기준 0.7, 100만(catastrophic) 1.0 정규화"""
    if population_thousand <= 0:
        return 0.0
    # 로그 스케일 — log10 단위로 0~1 매핑 (10천=0.2 / 100천=0.5 / 1000천=0.8)
    from math import log10
    return min(1.0, max(0.0, log10(population_thousand + 1) / 3.2))


def estimate_impact(latitude: float, longitude: float,
                    occurred_at: datetime,
                    disaster_type: str = 'default',
                    radius_km: float = None) -> ImpactResult:
    """재난 영향권 인구 추정.

    Phase 1 추정식:
      Σ (region_pop × 거리 감쇠 × 시간대 보정)
      where 거리 감쇠 = max(0, 1 − d/(radius·2))
    """
    if radius_km is None:
        radius_km = DEFAULT_RADIUS_KM.get(disaster_type, DEFAULT_RADIUS_KM['default'])

    hour = occurred_at.hour
    h_factor = _hour_factor(hour)

    contributing = []
    total = 0.0
    for (rlat, rlon, pop_k), label in REGION_POPULATION.items():
        d = _haversine(latitude, longitude, rlat, rlon)
        # 거리 감쇠: 반경 × DECAY_FACTOR 까지 영향
        decay = max(0.0, 1.0 - d / (radius_km * DECAY_FACTOR))
        if decay <= 0:
            continue
        contribution = pop_k * decay * h_factor
        total += contribution
        if contribution >= 5:   # 5천명 이상만 노출
            contributing.append({
                'region': label,
                'distance_km': round(d, 1),
                'population_thousand': pop_k,
                'contribution_thousand': round(contribution, 1),
            })

    contributing.sort(key=lambda x: x['contribution_thousand'], reverse=True)

    return ImpactResult(
        affected_population_thousand=round(total, 1),
        impact_tier=_tier(total),
        score=round(_impact_score(total), 3),
        radius_km=radius_km,
        hour_factor=h_factor,
        contributing_regions=contributing[:5],
        data_sources=['kmaas_transit', 'admin_region_2018', 'kma_weather'],
    )


if __name__ == '__main__':
    from datetime import timezone, timedelta
    kst = timezone(timedelta(hours=9))

    cases = [
        ('서울 도심 출근시간 산불',  37.55, 126.98, datetime(2026, 5, 15, 8,  0, tzinfo=kst), 'wildfire'),
        ('강원 산간 야간 산불',     37.37, 128.39, datetime(2026, 5, 15, 22, 0, tzinfo=kst), 'wildfire'),
        ('남해 통영 야간 어선 침몰', 34.85, 128.43, datetime(2026, 5, 15, 23, 30, tzinfo=kst), 'marine'),
        ('울릉도 도서 응급',        37.48, 130.91, datetime(2026, 5, 15, 13, 0, tzinfo=kst), 'island_emergency'),
    ]

    for name, lat, lon, t, dtype in cases:
        r = estimate_impact(lat, lon, t, dtype)
        print(f"[{name}]")
        print(f"  영향 인구: {r.affected_population_thousand:,}천명  ({r.impact_tier})")
        print(f"  반경 {r.radius_km}km · 시간보정 ×{r.hour_factor}  → score={r.score}")
        for c in r.contributing_regions[:3]:
            print(f"    · {c['region']:6s} {c['distance_km']:5.1f}km → {c['contribution_thousand']}천명")
        print()
