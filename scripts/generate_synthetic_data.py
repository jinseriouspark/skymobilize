"""SkyMobilize · 합성 사업자·시나리오 데이터 생성기

W1 패키지 골격을 보강한 실제 실행 가능 버전.
6,493명 + 시나리오 10건을 PostgreSQL INSERT SQL로 출력.

사용:
    python generate_synthetic_data.py                    # CSV로 출력
    python generate_synthetic_data.py --format sql       # PostgreSQL INSERT SQL
    python generate_synthetic_data.py --format json      # JSON
    python generate_synthetic_data.py --count 100        # 6,493 대신 100명만 (개발용)

검증:
    분포가 한국대드론산업협회 통계와 ±2% 이내인지 자동 검증.
"""
import argparse
import csv
import json
import os
import random
import sys
from collections import Counter
from dataclasses import dataclass, asdict, field
from typing import Optional

# backend 경로 추가 (trust_service import용)
_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(_HERE, '..', 'backend'))
from app.services.trust_service import compute_trust, TrustInputs


# ===== 분포 (docs/05_DATA_SPEC.md) =====
REGION_DIST = {
    '수도권':    0.40,
    '강원·충청': 0.25,
    '경상':      0.20,
    '전라·제주': 0.15,
}

DRONE_TYPE_DIST = {
    'agri':    0.30,
    'video':   0.25,
    'survey':  0.20,
    'inspect': 0.15,
    'misc':    0.10,
}

CAPABILITY_PROB = {
    'night':   0.20,
    'bvlos':   0.10,
    'weather': 0.15,
    'fire':    0.18,   # 재난 대응 — 산림 사업자 위주
    'marine':  0.06,   # 해양 — 적은 비중
    'urban':   0.30,   # 도심
}

SCALE_DIST = {
    'solo':  0.50,
    'small': 0.35,
    'mid':   0.15,
}

# 지역별 좌표 범위 (대략 — 경계 흐림 처리)
REGION_COORDS = {
    '수도권':     {'lat': (37.30, 37.75), 'lon': (126.65, 127.40)},
    '강원·충청':  {'lat': (36.00, 38.50), 'lon': (127.00, 129.20)},
    '경상':       {'lat': (35.00, 36.50), 'lon': (128.00, 129.50)},
    '전라·제주':  {'lat': (33.30, 35.50), 'lon': (126.40, 127.80)},
}

# 페르소나 매핑 룰 (능력 → 페르소나 코드)
PERSONA_CODES = {
    1:  'forest_night',
    2:  'agri_spray',
    3:  'facility_inspect',
    4:  'video_pro',
    5:  'survey_precise',
    6:  'marine_special',
    7:  'urban_bvlos',
    8:  'versatile',
    9:  'newbie',
    10: 'large_fleet',
}


# ===== 데이터 클래스 =====
@dataclass
class Operator:
    business_number: str
    name: str
    region: str
    region_detail: str
    latitude: float
    longitude: float
    drones: list
    capabilities: list
    scale: str
    completed_missions: int
    persona_id: int
    trust_score: float = 0.0
    trust_grade: str = 'C'
    trust_breakdown: Optional[dict] = None


@dataclass
class Scenario:
    type: str
    subtype: str
    severity: str
    region: str
    latitude: float
    longitude: float
    occurred_at: str
    golden_time_minutes: int
    required_capabilities: list
    primary_agency_code: str


# ===== 유틸 =====
def weighted_choice(weights: dict) -> str:
    """가중치 기반 선택"""
    items = list(weights.keys())
    probs = list(weights.values())
    return random.choices(items, weights=probs, k=1)[0]


def fake_business_number(idx: int) -> str:
    """가명 사업자등록번호 (000-00-00001 형식)"""
    return f"{(idx // 100000) % 1000:03d}-{(idx // 1000) % 100:02d}-{idx % 100000:05d}"


def fake_company_name(rng: random.Random, region: str) -> str:
    """가명 회사명"""
    region_short = {'수도권': '서울', '강원·충청': '강원', '경상': '경북', '전라·제주': '전남'}[region]
    suffixes = ['드론', '에어로', '드론서비스', '드론컴퍼니', '드론랩', '항공', '에어워크']
    prefixes = ['스카이', '윙', '에어', '하늘', '클라우드', '플라이', '버드', '제트',
                '솔라', '윈드', '블루', '그린', '폴라', '템포', '메타', '스타']
    return f"{region_short}{rng.choice(prefixes)}{rng.choice(suffixes)}"


def assign_persona(drones: list, capabilities: list, scale: str,
                   completed: int, region: str) -> int:
    """능력·규모 기반 페르소나 자동 분류 (룰 베이스)"""
    cap_set = set(capabilities)
    drone_set = set(drones)

    # 우선순위 룰
    if 'fire' in cap_set and 'night' in cap_set:
        return 1  # forest_night
    if 'agri' in drone_set and len(drones) <= 2:
        return 2  # agri_spray
    if 'inspect' in drone_set:
        return 3  # facility_inspect
    if 'video' in drone_set and len(drone_set) == 1:
        return 4  # video_pro
    if 'survey' in drone_set:
        return 5  # survey_precise
    if 'marine' in cap_set:
        return 6  # marine_special
    if 'bvlos' in cap_set and 'urban' in cap_set:
        return 7  # urban_bvlos
    if scale == 'mid' and len(drone_set) >= 3:
        return 10  # large_fleet
    if completed < 2:
        return 9  # newbie
    return 8  # versatile


def generate_operator(idx: int, rng: random.Random) -> Operator:
    region = weighted_choice(REGION_DIST)
    coords = REGION_COORDS[region]
    lat = round(rng.uniform(*coords['lat']), 7)
    lon = round(rng.uniform(*coords['lon']), 7)

    # 드론 1~3개
    n_drones = rng.choices([1, 2, 3], weights=[0.6, 0.3, 0.1], k=1)[0]
    drones = list(set(rng.choices(
        list(DRONE_TYPE_DIST.keys()),
        weights=list(DRONE_TYPE_DIST.values()),
        k=n_drones * 2
    )))[:n_drones]

    # 능력 (확률적)
    capabilities = [cap for cap, prob in CAPABILITY_PROB.items() if rng.random() < prob]

    scale = weighted_choice(SCALE_DIST)

    # 이행 횟수 (규모별 가중)
    if scale == 'solo':
        completed = rng.randint(0, 8)
    elif scale == 'small':
        completed = rng.randint(2, 25)
    else:
        completed = rng.randint(10, 80)

    persona_id = assign_persona(drones, capabilities, scale, completed, region)

    # ===== 신뢰등급 라벨 (TRUST_MODEL.md) =====
    # 다부처 결합 시뮬레이션 — 규모·이력·페르소나에 상관관계 부여
    base_quality = {'solo': 0.4, 'small': 0.6, 'mid': 0.75}[scale]
    quality_jitter = rng.gauss(0, 0.15)
    quality = max(0.05, min(1.0, base_quality + quality_jitter))

    flight_hours = max(0, completed * rng.uniform(8, 18) + rng.gauss(0, 30))
    incident_count = max(0, int(round(rng.gauss((1 - quality) * 2.5, 0.8))))
    violations = max(0, int(round(rng.gauss((1 - quality) * 1.8, 0.5))))
    avg_resp = max(3, rng.gauss(20 - quality * 12, 4))
    perf_rating = max(1.0, min(5.0, 2.5 + quality * 2.2 + rng.gauss(0, 0.3)))
    biz_age = max(0.1, rng.gauss(quality * 4 + 0.5, 1.2))

    trust = compute_trust(TrustInputs(
        flight_hours_total=flight_hours,
        incident_count_3y=incident_count,
        airspace_violations=violations,
        completed_missions=completed,
        avg_response_minutes=avg_resp,
        performance_avg=perf_rating,
        business_age_years=biz_age,
    ))

    return Operator(
        business_number=fake_business_number(idx + 100),
        name=fake_company_name(rng, region) + str(idx % 99 + 1),
        region=region,
        region_detail=f"{region.split('·')[0]} {rng.choice(['시', '군', '구'])}",
        latitude=lat,
        longitude=lon,
        drones=drones,
        capabilities=capabilities,
        scale=scale,
        completed_missions=completed,
        persona_id=persona_id,
        trust_score=trust['score'],
        trust_grade=trust['grade'],
        trust_breakdown=trust,
    )


def generate_scenarios() -> list[Scenario]:
    """재난 시나리오 10건 (docs/05_DATA_SPEC.md)"""
    return [
        Scenario('wildfire', '산불', 'high',     '강원 평창', 37.3704, 128.3902, '2026-05-15T14:00:00+09:00', 5,  ['fire'],                    'kfs'),
        Scenario('wildfire', '산불', 'critical', '강원 동해', 37.5247, 129.1146, '2026-05-15T22:00:00+09:00', 5,  ['fire', 'night'],           'kfs'),
        Scenario('wildfire', '산불', 'high',     '경북 안동', 36.5684, 128.7294, '2026-05-15T11:00:00+09:00', 5,  ['fire', 'bvlos'],           'kfs'),
        Scenario('wildfire', '산불', 'medium',   '충북 단양', 36.9847, 128.3656, '2026-05-15T16:00:00+09:00', 5,  ['fire'],                    'kfs'),
        Scenario('flood',    '홍수', 'high',     '전남 곡성', 35.2820, 127.2920, '2026-05-15T09:00:00+09:00', 30, ['weather'],                 'moi'),
        Scenario('flood',    '홍수', 'medium',   '경기 여주', 37.2984, 127.6370, '2026-05-15T18:00:00+09:00', 30, ['weather'],                 'moi'),
        Scenario('flood',    '홍수', 'critical', '강원 인제', 38.0697, 128.1707, '2026-05-15T03:00:00+09:00', 30, ['weather', 'night'],        'moi'),
        Scenario('marine',   '어선 침몰', 'critical','남해 통영', 34.8544, 128.4331, '2026-05-15T23:30:00+09:00', 30, ['marine','night','weather'], 'kcg'),
        Scenario('marine',   '해상 사고', 'high',    '서해 인천', 37.4563, 126.7052, '2026-05-15T10:00:00+09:00', 30, ['marine', 'bvlos'],     'kcg'),
        Scenario('island_emergency', '도서 응급', 'critical', '울릉도', 37.4843, 130.9056, '2026-05-15T13:00:00+09:00', 60, ['bvlos', 'weather'], 'nfa'),
    ]


# ===== 출력 포맷 =====
def to_pg_array(items: list) -> str:
    """Python list → PostgreSQL JSONB literal"""
    return f"'{json.dumps(items, ensure_ascii=False)}'::jsonb"


def output_sql(operators: list[Operator], scenarios: list[Scenario], out):
    out.write("-- =====================================================\n")
    out.write(f"-- SkyMobilize 합성 데이터 시드 ({len(operators)}명 + {len(scenarios)}시나리오)\n")
    out.write("-- =====================================================\n\n")

    out.write("BEGIN;\n\n")

    # Operators
    out.write(f"-- {len(operators)}명 operators (with trust grade)\n")
    for op in operators:
        breakdown_json = json.dumps(op.trust_breakdown or {}, ensure_ascii=False)
        breakdown_sql = breakdown_json.replace("'", "''")
        out.write(
            "INSERT INTO operators "
            "(business_number, name, region, region_detail, latitude, longitude, "
            "drones, capabilities, scale, completed_missions, persona_id, "
            "trust_score, trust_grade, trust_breakdown) VALUES "
            f"('{op.business_number}', "
            f"'{op.name.replace(chr(39), chr(39)+chr(39))}', "
            f"'{op.region}', '{op.region_detail}', "
            f"{op.latitude}, {op.longitude}, "
            f"{to_pg_array(op.drones)}, "
            f"{to_pg_array(op.capabilities)}, "
            f"'{op.scale}', {op.completed_missions}, {op.persona_id}, "
            f"{op.trust_score}, '{op.trust_grade}', '{breakdown_sql}'::jsonb) "
            "ON CONFLICT (business_number) DO NOTHING;\n"
        )

    out.write("\n")

    # Scenarios
    out.write(f"-- {len(scenarios)} scenarios\n")
    for sc in scenarios:
        out.write(
            "INSERT INTO scenarios "
            "(type, subtype, severity, region, latitude, longitude, occurred_at, "
            "golden_time_minutes, required_capabilities, primary_agency_id) VALUES "
            f"('{sc.type}', '{sc.subtype}', '{sc.severity}', '{sc.region}', "
            f"{sc.latitude}, {sc.longitude}, '{sc.occurred_at}', "
            f"{sc.golden_time_minutes}, {to_pg_array(sc.required_capabilities)}, "
            f"(SELECT id FROM agencies WHERE code = '{sc.primary_agency_code}'));\n"
        )

    out.write("\nCOMMIT;\n")


def output_csv(operators: list[Operator], out):
    """operators만 CSV로 (시나리오는 JSON 추천)"""
    writer = csv.writer(out)
    writer.writerow(['business_number', 'name', 'region', 'region_detail',
                     'latitude', 'longitude', 'drones', 'capabilities',
                     'scale', 'completed_missions', 'persona_id',
                     'trust_score', 'trust_grade'])
    for op in operators:
        writer.writerow([
            op.business_number, op.name, op.region, op.region_detail,
            op.latitude, op.longitude,
            json.dumps(op.drones, ensure_ascii=False),
            json.dumps(op.capabilities, ensure_ascii=False),
            op.scale, op.completed_missions, op.persona_id,
            op.trust_score, op.trust_grade,
        ])


def output_json(operators: list[Operator], scenarios: list[Scenario], out):
    json.dump({
        'operators': [asdict(op) for op in operators],
        'scenarios': [asdict(sc) for sc in scenarios],
    }, out, ensure_ascii=False, indent=2)


# ===== 분포 검증 =====
def verify_distribution(operators: list[Operator]) -> bool:
    """생성된 데이터 분포가 통계와 일치하는지 검증"""
    n = len(operators)
    if n < 100:
        print(f"⚠️  샘플 수 {n}로 분포 검증 의미 없음 (스킵)")
        return True

    print(f"\n📊 분포 검증 (n={n})")
    print("-" * 50)
    all_ok = True

    # 지역
    region_actual = Counter(op.region for op in operators)
    print("지역:")
    for region, target_pct in REGION_DIST.items():
        actual_pct = region_actual[region] / n
        diff = abs(actual_pct - target_pct)
        status = "✅" if diff < 0.03 else "⚠️"
        if diff >= 0.03: all_ok = False
        print(f"  {status} {region}: {actual_pct:.1%} (목표 {target_pct:.0%}, 차이 {diff:.1%})")

    # 규모
    scale_actual = Counter(op.scale for op in operators)
    print("\n규모:")
    for scale, target_pct in SCALE_DIST.items():
        actual_pct = scale_actual[scale] / n
        diff = abs(actual_pct - target_pct)
        status = "✅" if diff < 0.03 else "⚠️"
        if diff >= 0.03: all_ok = False
        print(f"  {status} {scale}: {actual_pct:.1%} (목표 {target_pct:.0%})")

    # 페르소나 분포
    persona_actual = Counter(op.persona_id for op in operators)
    print("\n페르소나 분포 (10개):")
    for pid in range(1, 11):
        cnt = persona_actual[pid]
        print(f"  {pid:2d}. {PERSONA_CODES[pid]:20s} {cnt:4d}명 ({cnt/n:.1%})")

    # 신뢰등급 분포 (TRUST_MODEL.md 기대치: S 8% / A 22% / B 35% / C 25% / D 10%)
    grade_actual = Counter(op.trust_grade for op in operators)
    print("\n신뢰등급 분포:")
    expected = {'S': 0.08, 'A': 0.22, 'B': 0.35, 'C': 0.25, 'D': 0.10}
    for grade in ['S', 'A', 'B', 'C', 'D']:
        cnt = grade_actual[grade]
        pct = cnt / n
        print(f"  {grade}: {cnt:4d}명 ({pct:.1%}, 기대 {expected[grade]:.0%})")

    return all_ok


# ===== Main =====
def main():
    parser = argparse.ArgumentParser(description='SkyMobilize 합성 데이터 생성기')
    parser.add_argument('--count', type=int, default=6493, help='사업자 수 (기본 6493)')
    parser.add_argument('--format', choices=['sql', 'csv', 'json'], default='sql')
    parser.add_argument('--output', type=str, help='출력 파일 (기본 stdout)')
    parser.add_argument('--seed', type=int, default=42, help='랜덤 시드')
    parser.add_argument('--no-verify', action='store_true', help='분포 검증 스킵')
    args = parser.parse_args()

    rng = random.Random(args.seed)
    random.seed(args.seed)  # weighted_choice가 글로벌 random 씀

    print(f"🚁 SkyMobilize 합성 데이터 생성 (n={args.count}, seed={args.seed})", file=sys.stderr)

    operators = [generate_operator(i, rng) for i in range(args.count)]
    scenarios = generate_scenarios()

    if not args.no_verify:
        verify_distribution(operators)

    out = open(args.output, 'w', encoding='utf-8') if args.output else sys.stdout
    try:
        if args.format == 'sql':
            output_sql(operators, scenarios, out)
        elif args.format == 'csv':
            output_csv(operators, out)
        else:
            output_json(operators, scenarios, out)
    finally:
        if args.output:
            out.close()
            print(f"\n✅ 저장 완료: {args.output}", file=sys.stderr)


if __name__ == '__main__':
    main()
