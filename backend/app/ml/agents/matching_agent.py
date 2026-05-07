"""LangGraph Matching Agent — 자연어 매칭 에이전트.

🎯 가점: AI 분석 도구 (LangGraph + Anthropic Claude API).

흐름:
  사용자 자연어 → [1] Intent Parser (Claude)
                  → [2] Scenario Builder (룰)
                  → [3] Matching Executor (DB + 알고리즘)
                  → [4] Response Composer (Claude)
                  → 자연어 응답 + 매칭 결과

환경 변수:
  ANTHROPIC_API_KEY=sk-ant-api03-...   (필수, console.anthropic.com 발급)
  ANTHROPIC_MODEL=claude-sonnet-4-20250514  (선택, 기본값 동일)
  USE_MOCK_CLAUDE=true                  (선택, 룰베이스 fallback)

예시 입력:
  "강원 평창에서 산불 났는데 야간 가능 사업자 5명 추천해줘"

예시 출력:
  parsed_intent: {type: wildfire, region: '강원 평창', capabilities: ['fire', 'night'], top_n: 5}
  matchings: [...]
  natural_language: "강원 평창 산불에 즉시 동원 가능한 5명 매칭됐습니다..."
"""
import json
import os
from typing import Annotated, TypedDict, Optional

from langgraph.graph import StateGraph, END


# ===== 상태 정의 =====
class MatchingAgentState(TypedDict, total=False):
    user_query: str                                  # 입력 자연어
    parsed_intent: Optional[dict]                    # 파싱된 시나리오 정보
    scenario: Optional[dict]                         # 빌드된 시나리오
    scenario_id: Optional[int]                       # 생성·조회된 시나리오 ID
    matchings: Optional[list[dict]]                  # 매칭 결과
    natural_language_response: Optional[str]         # 최종 응답
    error: Optional[str]                             # 에러


# ===== 한국어 좌표 룰 (지명 → 위경도) =====
KOREAN_PLACE_COORDS = {
    '강원': (37.8228, 128.1555),
    '강원 평창': (37.3704, 128.3902),
    '강원 동해': (37.5247, 129.1146),
    '강원 인제': (38.0697, 128.1707),
    '경기': (37.4138, 127.5183),
    '경기 여주': (37.2984, 127.6370),
    '경북 안동': (36.5684, 128.7294),
    '충북 단양': (36.9847, 128.3656),
    '전남 곡성': (35.2820, 127.2920),
    '전남': (34.8160, 126.4630),
    '서울': (37.5665, 126.9780),
    '부산': (35.1796, 129.0756),
    '제주': (33.4996, 126.5312),
    '울릉도': (37.4843, 130.9056),
    '남해 통영': (34.8544, 128.4331),
    '서해 인천': (37.4563, 126.7052),
}

# 한국어 키워드 → 능력 매핑
KOREAN_CAPABILITY_MAP = {
    '야간': 'night',
    '밤': 'night',
    'BVLOS': 'bvlos',
    '비가시권': 'bvlos',
    '악천후': 'weather',
    '비': 'weather',
    '바람': 'weather',
    '산불': 'fire',
    '화재': 'fire',
    '해양': 'marine',
    '바다': 'marine',
    '도심': 'urban',
}

# 재난 종류 한국어 매핑
KOREAN_TYPE_MAP = {
    '산불': 'wildfire', '화재': 'wildfire',
    '홍수': 'flood', '집중호우': 'flood', '침수': 'flood',
    '해양': 'marine', '어선': 'marine', '해상': 'marine',
    '도서': 'island_emergency', '응급': 'island_emergency',
    '지진': 'earthquake',
}


# ===== Claude API Client =====
class ClaudeClient:
    """Anthropic Claude API direct wrapper.

    실 환경: ANTHROPIC_API_KEY 환경변수 필요 (console.anthropic.com에서 발급).
    개발 환경: USE_MOCK_CLAUDE=true 또는 키 없음 → 룰베이스 fallback 사용.
    """
    def __init__(self):
        api_key = os.getenv('ANTHROPIC_API_KEY')
        self.use_mock = (
            os.getenv('USE_MOCK_CLAUDE', 'false').lower() == 'true'
            or os.getenv('USE_MOCK_BEDROCK', 'false').lower() == 'true'
            or not api_key
        )
        self.model = os.getenv('ANTHROPIC_MODEL', 'claude-sonnet-4-20250514')

        if not self.use_mock:
            try:
                import anthropic
                self.client = anthropic.Anthropic(api_key=api_key)
            except Exception as e:
                print(f"⚠️  Claude API 초기화 실패, mock 모드로 fallback: {e}")
                self.use_mock = True

    def invoke(self, prompt: str, system: Optional[str] = None) -> str:
        if self.use_mock:
            return self._mock_response(prompt)

        try:
            kwargs = {
                'model': self.model,
                'max_tokens': 1024,
                'messages': [{'role': 'user', 'content': prompt}],
            }
            if system:
                kwargs['system'] = system
            response = self.client.messages.create(**kwargs)
            return response.content[0].text
        except Exception as e:
            print(f"⚠️  Claude API 호출 실패, mock fallback: {e}")
            return self._mock_response(prompt)

    def _mock_response(self, prompt: str) -> str:
        """ANTHROPIC_API_KEY 없거나 mock 모드일 때 — 룰베이스 fallback 유도."""
        if 'JSON' in prompt or 'json' in prompt:
            # 빈 JSON 반환 → enrich_with_rules가 룰베이스로 채움
            return json.dumps({}, ensure_ascii=False)
        return "매칭 결과 자연어 응답 (mock 모드 — ANTHROPIC_API_KEY 박으면 실제 Claude 응답)."


# 하위 호환 — 기존 코드에서 BedrockClient 부르면 ClaudeClient로 자동 교체
BedrockClient = ClaudeClient


# ===== Node 1: Intent Parser =====
def parse_intent(state: MatchingAgentState) -> MatchingAgentState:
    """사용자 자연어 → 의도 추출 (Claude)"""
    claude = ClaudeClient()

    system = """너는 재난 대응 드론 매칭 시스템의 의도 분석 에이전트야.
사용자의 한국어 질의에서 다음 정보를 추출해 JSON으로만 응답해.

추출 필드:
- type: wildfire / flood / marine / island_emergency / earthquake / other
- region: 한국어 지명 (예: '강원 평창')
- capabilities: 영어 키워드 리스트 (night/bvlos/weather/fire/marine/urban)
- top_n: 추천 수 (기본 5)
- golden_time_minutes: 산불 5, 홍수 30, 응급 60 (기본 30)

반드시 JSON만 출력. 코드 블록·주석 X.
"""

    prompt = f"질의: {state['user_query']}\n\nJSON:"

    try:
        response = claude.invoke(prompt, system=system)
        # 마크다운 fence 제거
        response = response.strip().replace('```json', '').replace('```', '').strip()
        intent = json.loads(response) if response else {}

        # 한국어 룰 백업 (Bedrock 답이 부족하거나 빈 dict면 보완)
        intent = _enrich_intent_with_rules(intent, state['user_query'])

        return {**state, 'parsed_intent': intent}

    except Exception as e:
        # Bedrock 실패 → 룰베이스로 직접 추출
        intent = _rule_based_intent(state['user_query'])
        return {**state, 'parsed_intent': intent}


def _rule_based_intent(query: str) -> dict:
    """Bedrock 없이 한국어 룰베이스로 의도 추출 (fallback)"""
    intent = {'type': 'other', 'region': '', 'capabilities': [], 'top_n': 5,
              'golden_time_minutes': 30}

    # 재난 종류
    for kw, type_ in KOREAN_TYPE_MAP.items():
        if kw in query:
            intent['type'] = type_
            break

    # 지역 (긴 매칭 우선)
    for place in sorted(KOREAN_PLACE_COORDS.keys(), key=len, reverse=True):
        if place in query:
            intent['region'] = place
            break

    # 능력
    for kw, cap in KOREAN_CAPABILITY_MAP.items():
        if kw in query and cap not in intent['capabilities']:
            intent['capabilities'].append(cap)

    # 골든타임 (산불은 5분, 응급은 60분, 나머지 30분)
    if intent['type'] == 'wildfire':
        intent['golden_time_minutes'] = 5
    elif intent['type'] == 'island_emergency':
        intent['golden_time_minutes'] = 60

    # top_n (숫자 추출)
    import re
    m = re.search(r'(\d+)\s*(명|개)', query)
    if m:
        intent['top_n'] = int(m.group(1))

    return intent


def _enrich_intent_with_rules(intent: dict, query: str) -> dict:
    """Bedrock 응답이 누락된 필드를 룰로 보강"""
    rule_based = _rule_based_intent(query)

    if not intent.get('type') or intent.get('type') == 'other':
        intent['type'] = rule_based['type']
    if not intent.get('region'):
        intent['region'] = rule_based['region']
    if not intent.get('capabilities'):
        intent['capabilities'] = rule_based['capabilities']
    if not intent.get('top_n'):
        intent['top_n'] = rule_based['top_n']
    if not intent.get('golden_time_minutes'):
        intent['golden_time_minutes'] = rule_based['golden_time_minutes']

    return intent


# ===== Node 2: Scenario Builder =====
def build_scenario(state: MatchingAgentState) -> MatchingAgentState:
    """파싱된 의도 → 임시 시나리오 dict (DB 저장은 외부에서)"""
    intent = state['parsed_intent']
    if not intent:
        return {**state, 'error': 'parsed_intent 없음'}

    # 좌표 확인
    region = intent.get('region', '')
    coords = KOREAN_PLACE_COORDS.get(region) or KOREAN_PLACE_COORDS.get(region.split()[0] if region else '')
    if not coords:
        coords = (36.5, 127.5)  # 한국 중심 fallback

    scenario = {
        'type': intent['type'],
        'region': region,
        'latitude': coords[0],
        'longitude': coords[1],
        'golden_time_minutes': intent.get('golden_time_minutes', 30),
        'required_capabilities': intent.get('capabilities', []),
    }

    return {**state, 'scenario': scenario}


# ===== Node 3: Matching Executor =====
def execute_matching(state: MatchingAgentState, matching_executor=None) -> MatchingAgentState:
    """
    matching_executor: callable(scenario_dict, top_n) → list[matching_dict]
    DB·서비스에 따라 외부에서 주입.
    """
    if not matching_executor:
        return {**state, 'error': 'matching_executor 미주입'}

    scenario = state.get('scenario')
    if not scenario:
        return {**state, 'error': 'scenario 없음'}

    try:
        top_n = state['parsed_intent'].get('top_n', 5)
        matchings = matching_executor(scenario, top_n)
        return {**state, 'matchings': matchings}
    except Exception as e:
        return {**state, 'error': f'매칭 실행 실패: {e}'}


# ===== Node 4: Response Composer =====
def compose_response(state: MatchingAgentState) -> MatchingAgentState:
    """매칭 결과 → 자연어 응답 (Claude)"""
    matchings = state.get('matchings', [])
    if not matchings:
        return {**state, 'natural_language_response': '매칭 결과 없음.'}

    claude = ClaudeClient()

    # 매칭 데이터 요약
    summary = []
    for i, m in enumerate(matchings[:5], 1):
        gt = '⭕' if m.get('meets_golden_time') else '△'
        summary.append(
            f"{i}. {m.get('operator_name', '?')} "
            f"({m.get('persona_name', '')}) — "
            f"{m.get('fitness_score', 0):.1f}점 / "
            f"{m.get('predicted_arrival_minutes', 0):.1f}분 / "
            f"골든타임 {gt}"
        )

    summary_text = '\n'.join(summary)

    system = """너는 재난 대응 부처 담당자에게 매칭 결과를 보고하는 에이전트야.
사실에 충실하고, 짧고 단정한 한국어로 응답해. 과장·이모지 X. 200자 이내."""

    prompt = f"""질의: {state['user_query']}
시나리오: {state.get('parsed_intent', {})}

매칭 결과:
{summary_text}

위 결과를 기반으로 부처 담당자에게 보고할 자연어 응답을 작성해."""

    try:
        response = claude.invoke(prompt, system=system)
        return {**state, 'natural_language_response': response.strip()}
    except Exception as e:
        # Fallback
        met = sum(1 for m in matchings if m.get('meets_golden_time'))
        fallback = (
            f"{state['parsed_intent'].get('region', '해당 지역')} "
            f"{state['parsed_intent'].get('type', '재난')} 시나리오에 "
            f"{len(matchings)}명 매칭됐습니다. "
            f"골든타임 충족 {met}명. "
            f"상위 사업자: {matchings[0].get('operator_name', '')}."
        )
        return {**state, 'natural_language_response': fallback}


# ===== Graph 구성 =====
def build_matching_agent(matching_executor=None):
    """LangGraph 매칭 에이전트 컴파일.

    matching_executor: 외부 주입 — DB와 매칭 알고리즘에 접근하는 callable.
    """
    graph = StateGraph(MatchingAgentState)

    graph.add_node('parse_intent', parse_intent)
    graph.add_node('build_scenario', build_scenario)
    graph.add_node('execute_matching',
                    lambda state: execute_matching(state, matching_executor))
    graph.add_node('compose_response', compose_response)

    graph.set_entry_point('parse_intent')
    graph.add_edge('parse_intent', 'build_scenario')
    graph.add_edge('build_scenario', 'execute_matching')
    graph.add_edge('execute_matching', 'compose_response')
    graph.add_edge('compose_response', END)

    return graph.compile()


# ===== CLI 시연 =====
if __name__ == '__main__':
    # Bedrock 없이 시연 (룰베이스 fallback)
    os.environ['USE_MOCK_BEDROCK'] = 'true'

    # Mock matching executor
    def mock_executor(scenario: dict, top_n: int) -> list[dict]:
        return [
            {'operator_name': '강원드론컴퍼니', 'persona_name': '산림·야간 강자',
             'fitness_score': 92.4, 'predicted_arrival_minutes': 8.2,
             'meets_golden_time': False},
            {'operator_name': '평창에어로', 'persona_name': '시설점검',
             'fitness_score': 89.1, 'predicted_arrival_minutes': 12.5,
             'meets_golden_time': False},
            {'operator_name': '강릉드론서비스', 'persona_name': '영상촬영',
             'fitness_score': 81.3, 'predicted_arrival_minutes': 16.0,
             'meets_golden_time': False},
        ]

    agent = build_matching_agent(matching_executor=mock_executor)

    test_queries = [
        '강원 평창에서 산불 났는데 야간 가능 사업자 5명 추천해줘',
        '울릉도 응급환자 발생, BVLOS 가능한 곳 알려줘',
        '서해 인천 어선 침몰. 해양 비행 가능 사업자 3명',
    ]

    print('🤖 LangGraph 매칭 에이전트 시연 (mock 모드)\n')
    print('=' * 70)

    for q in test_queries:
        print(f"\n📥 질의: {q}\n")
        result = agent.invoke({'user_query': q,
                               'parsed_intent': None, 'scenario_id': None,
                               'matchings': None, 'natural_language_response': None,
                               'error': None})

        print(f"   [Intent] {result.get('parsed_intent')}")
        print(f"   [매칭] {len(result.get('matchings', []))}명")
        print(f"   [응답] {result.get('natural_language_response')}")
        if result.get('error'):
            print(f"   ⚠️ 에러: {result['error']}")
        print('-' * 70)
