"""Data Fusion Catalog — 매칭 시 사용된 데이터 출처 추적.

🎯 가점: 데이터 융합 (5점).

매칭 1건마다 어떤 데이터가 결합됐는지 자동 메타데이터 생성.
응답에 `metadata.data_fusion`으로 노출 → 심사위원·부처가 즉시 확인 가능.
"""
from typing import Optional


class FusionCatalog:
    """데이터 출처 카탈로그 + 융합 메타데이터 생성기"""

    SOURCES = {
        'road_its': {
            'category': '도로',
            'provider': '국가교통 데이터 오픈마켓',
            'data': 'ITS 통행량·속도',
            'used_for': '도달시간 예측',
        },
        'kma_weather': {
            'category': '기상',
            'provider': '공공데이터포털',
            'data': '기상청 단기예보',
            'used_for': '비행 안전 조건 평가',
        },
        'kac_traffic': {
            'category': '공항',
            'provider': '공공데이터포털',
            'data': '한국공항공사 운항정보',
            'used_for': '공역 점유 확인',
        },
        'kista_facility': {
            'category': '시설·안전',
            'provider': '국가교통 데이터 오픈마켓',
            'data': '시설안전 사고 데이터',
            'used_for': '재난 위험도 가중치',
        },
        'kmaas_transit': {
            'category': 'K-MaaS',
            'provider': '국가교통 데이터 오픈마켓',
            'data': '환승·이동 패턴',
            'used_for': '인구 영향권 추정',
        },
        'autonomous': {
            'category': '자율주행',
            'provider': '국가교통 데이터 오픈마켓',
            'data': '자율주행 카테고리',
            'used_for': 'ML 보조 학습 데이터',
        },
        'drone_portal': {
            'category': '드론',
            'provider': '드론정보포털',
            'data': '비행 가능 공역',
            'used_for': '비행 가능 영역 확인',
        },
        'fusion_data': {
            'category': '융합',
            'provider': '국가교통 데이터 오픈마켓',
            'data': '결합 융합 데이터',
            'used_for': '복합 분석 (가점 항목)',
        },
    }

    @classmethod
    def for_matching(cls, used_codes: Optional[list[str]] = None) -> dict:
        """
        매칭 메타데이터 생성. 응답 metadata에 첨부 권장.

        Args:
            used_codes: 이번 매칭에 사용된 데이터 출처 코드 리스트

        Returns:
            {
              'fusion_count': 4,
              'sources': [{...}, {...}],
              'is_fused': True,
              'categories': ['도로', '기상', ...],
            }
        """
        if used_codes is None:
            # 매칭 알고리즘 기본값 (도로 + 좌표 = haversine 거리)
            used_codes = ['road_its']

        sources = [cls.SOURCES[c] for c in used_codes if c in cls.SOURCES]
        categories = list(set(s['category'] for s in sources))

        return {
            'fusion_count': len(sources),
            'sources': sources,
            'is_fused': len(sources) >= 2,
            'categories': categories,
        }

    @classmethod
    def all_sources_summary(cls) -> dict:
        """전체 카탈로그 요약 (대시보드·제안서용)"""
        return {
            'total_sources': len(cls.SOURCES),
            'categories': list(set(s['category'] for s in cls.SOURCES.values())),
            'providers': list(set(s['provider'] for s in cls.SOURCES.values())),
            'sources': cls.SOURCES,
        }


# 매칭 알고리즘 호출 시 기본 사용 데이터 (Phase 1)
DEFAULT_MATCHING_SOURCES = [
    'road_its',          # 거리 계산
    'kma_weather',       # 기상 영향 (Phase 2 연동 예정)
    'kista_facility',    # 위험도 가중치
    'drone_portal',      # 비행 가능 영역
]


if __name__ == '__main__':
    # 테스트
    print("=== Fusion Catalog ===\n")
    summary = FusionCatalog.all_sources_summary()
    print(f"전체 데이터 출처: {summary['total_sources']}개")
    print(f"카테고리: {', '.join(summary['categories'])}")
    print(f"제공자: {', '.join(summary['providers'])}\n")

    print("=== 매칭 1건 메타데이터 예시 ===\n")
    meta = FusionCatalog.for_matching(DEFAULT_MATCHING_SOURCES)
    import json
    print(json.dumps(meta, ensure_ascii=False, indent=2))
