"""매칭 알고리즘 단위 테스트.

DB 없이 알고리즘만 검증. W1 검증 시나리오 동일 결과 나오는지.

실행:
    cd backend
    pytest tests/test_matching_service.py -v
"""
import pytest
from app.services.matching_service import (
    calculate_match_score, rank_operators, haversine, MatchResult
)


# ===== 픽스처 =====
@pytest.fixture
def gangwon_wildfire_scenario():
    """강원 평창 야간 산불"""
    return {
        "latitude": 37.3704,
        "longitude": 128.3902,
        "golden_time_minutes": 5,
        "required_capabilities": ["fire", "night"],
    }


@pytest.fixture
def perfect_match_operator():
    """완벽 매칭 사업자: 가까움 + 모든 능력 + S급 신뢰"""
    return {
        "id": 1,
        "name": "강원드론컴퍼니",
        "persona_name": "산림·야간 강자",
        "latitude": 37.4,
        "longitude": 128.4,
        "capabilities": ["night", "fire", "weather"],
        "is_active": True,
        "completed_missions": 12,
        "trust_score": 0.92,
        "trust_grade": "S",
        "trust_breakdown": {},
    }


@pytest.fixture
def far_unfit_operator():
    """먼 사업자 + 능력 부족 + 낮은 신뢰"""
    return {
        "id": 2,
        "name": "부산영상드론",
        "persona_name": "영상촬영 전문",
        "latitude": 35.18,
        "longitude": 129.07,
        "capabilities": ["video"],
        "is_active": True,
        "completed_missions": 3,
        "trust_score": 0.45,
        "trust_grade": "C",
        "trust_breakdown": {},
    }


@pytest.fixture
def medium_match_operator():
    """중간 매칭"""
    return {
        "id": 3,
        "name": "평창에어로",
        "persona_name": "시설점검 전문",
        "latitude": 37.5,
        "longitude": 128.5,
        "capabilities": ["night", "inspect"],
        "is_active": True,
        "completed_missions": 8,
        "trust_score": 0.72,
        "trust_grade": "A",
        "trust_breakdown": {},
    }


# ===== 테스트 =====
class TestHaversine:
    def test_same_location_zero_distance(self):
        assert haversine(37.5, 127.0, 37.5, 127.0) == 0

    def test_seoul_to_busan_about_325km(self):
        # 서울 (37.5665, 126.9780) → 부산 (35.1796, 129.0756)
        d = haversine(37.5665, 126.9780, 35.1796, 129.0756)
        assert 320 < d < 330  # 약 325km


class TestPerfectMatch:
    def test_high_fitness_score(self, gangwon_wildfire_scenario, perfect_match_operator):
        result = calculate_match_score(gangwon_wildfire_scenario, perfect_match_operator)
        assert result.fitness_score > 90, f"기대 90+, 실제 {result.fitness_score}"

    def test_meets_golden_time(self, gangwon_wildfire_scenario, perfect_match_operator):
        # 거리 ~3.4km, 60km/h → ~3.4분 (골든타임 5분 통과)
        result = calculate_match_score(gangwon_wildfire_scenario, perfect_match_operator)
        assert result.meets_golden_time

    def test_reasons_include_capabilities(self, gangwon_wildfire_scenario, perfect_match_operator):
        result = calculate_match_score(gangwon_wildfire_scenario, perfect_match_operator)
        assert any("야간" in r for r in result.reasons)
        assert any("산불" in r for r in result.reasons)
        assert any("신뢰등급" in r for r in result.reasons)


class TestUnfitMatch:
    def test_low_fitness_score(self, gangwon_wildfire_scenario, far_unfit_operator):
        result = calculate_match_score(gangwon_wildfire_scenario, far_unfit_operator)
        assert result.fitness_score < 20, f"기대 <20, 실제 {result.fitness_score}"

    def test_does_not_meet_golden_time(self, gangwon_wildfire_scenario, far_unfit_operator):
        result = calculate_match_score(gangwon_wildfire_scenario, far_unfit_operator)
        assert not result.meets_golden_time


class TestRanking:
    def test_perfect_match_ranks_first(self, gangwon_wildfire_scenario,
                                         perfect_match_operator, far_unfit_operator,
                                         medium_match_operator):
        operators = [far_unfit_operator, medium_match_operator, perfect_match_operator]
        results = rank_operators(gangwon_wildfire_scenario, operators)

        assert len(results) == 3
        assert results[0].operator_id == perfect_match_operator['id']
        assert results[-1].operator_id == far_unfit_operator['id']
        # 순서 검증
        assert results[0].fitness_score > results[1].fitness_score > results[2].fitness_score

    def test_top_n_filter(self, gangwon_wildfire_scenario,
                          perfect_match_operator, far_unfit_operator):
        operators = [perfect_match_operator, far_unfit_operator]
        results = rank_operators(gangwon_wildfire_scenario, operators, top_n=1)
        assert len(results) == 1

    def test_min_score_filter(self, gangwon_wildfire_scenario,
                                perfect_match_operator, far_unfit_operator):
        operators = [perfect_match_operator, far_unfit_operator]
        results = rank_operators(gangwon_wildfire_scenario, operators, min_score=50)
        assert len(results) == 1
        assert results[0].operator_id == perfect_match_operator['id']


class TestEdgeCases:
    def test_empty_required_capabilities(self, perfect_match_operator):
        scenario = {
            "latitude": 37.3704, "longitude": 128.3902,
            "golden_time_minutes": 30, "required_capabilities": [],
        }
        result = calculate_match_score(scenario, perfect_match_operator)
        # 능력 요구 없으면 capability_score = 1.0
        assert result.component_scores['capability'] == 1.0

    def test_inactive_operator(self, gangwon_wildfire_scenario):
        op = {
            "id": 99, "name": "비활성", "persona_name": "",
            "latitude": 37.4, "longitude": 128.4,
            "capabilities": ["night", "fire"],
            "is_active": False, "completed_missions": 5,
            "trust_score": 0.7, "trust_grade": "A", "trust_breakdown": {},
        }
        result = calculate_match_score(gangwon_wildfire_scenario, op)
        assert result.component_scores['availability'] == 0


class TestTrust:
    def test_trust_pulled_through_to_result(self, gangwon_wildfire_scenario,
                                              perfect_match_operator):
        result = calculate_match_score(gangwon_wildfire_scenario, perfect_match_operator)
        assert result.trust_grade == "S"
        assert result.trust_score == 0.92

    def test_higher_trust_beats_equal_match(self, gangwon_wildfire_scenario,
                                              perfect_match_operator):
        """동일 거리·능력일 때 신뢰등급 높은 쪽이 우위"""
        low_trust = {**perfect_match_operator, "id": 99,
                      "trust_score": 0.40, "trust_grade": "D"}
        high = calculate_match_score(gangwon_wildfire_scenario, perfect_match_operator)
        low = calculate_match_score(gangwon_wildfire_scenario, low_trust)
        assert high.fitness_score > low.fitness_score


if __name__ == '__main__':
    # pytest 없이 실행할 때
    import sys
    print("=== 매칭 알고리즘 단위 테스트 ===\n")

    scenario = {
        "latitude": 37.3704, "longitude": 128.3902,
        "golden_time_minutes": 5,
        "required_capabilities": ["fire", "night"],
    }

    perfect = {"id": 1, "name": "강원드론컴퍼니", "persona_name": "산림·야간 강자",
                "latitude": 37.4, "longitude": 128.4,
                "capabilities": ["night", "fire", "weather"],
                "is_active": True, "completed_missions": 12}

    far = {"id": 2, "name": "부산영상드론", "persona_name": "영상촬영",
            "latitude": 35.18, "longitude": 129.07,
            "capabilities": ["video"], "is_active": True, "completed_missions": 3}

    print("강원 평창 야간 산불 시나리오:\n")
    for op in [perfect, far]:
        r = calculate_match_score(scenario, op)
        print(f"  {r.operator_name} ({r.persona_name})")
        print(f"    적합도 {r.fitness_score}점")
        print(f"    도달 {r.predicted_arrival_minutes}분 (신뢰구간 {r.confidence_low}~{r.confidence_high})")
        print(f"    골든타임 충족: {r.meets_golden_time}")
        print(f"    근거: {', '.join(r.reasons)}")
        print()

    # 검증
    perfect_r = calculate_match_score(scenario, perfect)
    far_r = calculate_match_score(scenario, far)
    assert perfect_r.fitness_score > 90, f"❌ 완벽 매칭이 90점 미만: {perfect_r.fitness_score}"
    assert far_r.fitness_score < 20, f"❌ 부적합이 20점 이상: {far_r.fitness_score}"
    print("✅ 모든 검증 통과")
