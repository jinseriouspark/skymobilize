-- =====================================================================
-- SkyMobilize · PostgreSQL Schema v1
-- 재난 시 민간 드론 즉시 동원 매칭 플랫폼 — Phase 1 시제품
-- =====================================================================
-- 적용 방법:
--   로컬:    psql -d skymobilize -f schema.sql
--   Supabase: SQL Editor에 붙여넣기
--   RDS:     psql -h <endpoint> -U <user> -d skymobilize -f schema.sql
-- =====================================================================

-- 확장 (UUID·PostGIS 옵션. PostGIS 없어도 작동, 있으면 더 빠름)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";


-- =====================================================================
-- 1. personas — 페르소나 카탈로그 (10개 시드)
-- =====================================================================
CREATE TABLE IF NOT EXISTS personas (
  id              SERIAL PRIMARY KEY,
  code            VARCHAR(50) UNIQUE NOT NULL,
  name            VARCHAR(100) NOT NULL,
  description     TEXT,
  capabilities    JSONB NOT NULL DEFAULT '{}'::jsonb,
  region_strength JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE personas IS '드론 사업자 페르소나 카탈로그 (10개 유형)';


-- =====================================================================
-- 2. agencies — 정부 부처
-- =====================================================================
CREATE TABLE IF NOT EXISTS agencies (
  id              SERIAL PRIMARY KEY,
  code            VARCHAR(50) UNIQUE NOT NULL,
  name            VARCHAR(200) NOT NULL,
  short_name      VARCHAR(50) NOT NULL,
  type            VARCHAR(30) NOT NULL,                  -- central, local, rescue
  jurisdictions   JSONB NOT NULL DEFAULT '[]'::jsonb,
  contact_email   VARCHAR(200),
  contact_phone   VARCHAR(30),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================================
-- 3. operators — 민간 드론 사업자 (합성 6,493명 시드)
-- =====================================================================
CREATE TABLE IF NOT EXISTS operators (
  id              SERIAL PRIMARY KEY,
  business_number VARCHAR(20) UNIQUE NOT NULL,           -- 가명처리
  name            VARCHAR(100) NOT NULL,                 -- 가명처리
  region          VARCHAR(50) NOT NULL,
  region_detail   VARCHAR(100),
  latitude        DECIMAL(10, 7) NOT NULL,
  longitude       DECIMAL(10, 7) NOT NULL,

  -- 능력 (JSONB로 유연하게)
  drones          JSONB NOT NULL DEFAULT '[]'::jsonb,    -- ["agri", "inspect"]
  capabilities    JSONB NOT NULL DEFAULT '[]'::jsonb,    -- ["night", "bvlos"]

  -- 메타
  scale           VARCHAR(20),                            -- solo, small, mid
  registered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at  TIMESTAMPTZ,
  completed_missions INTEGER NOT NULL DEFAULT 0,

  -- 페르소나 (자동 분류 결과)
  persona_id      INTEGER REFERENCES personas(id) ON DELETE SET NULL,
  persona_score   FLOAT,

  -- 신뢰등급 (TRUST_MODEL.md — 다부처 데이터 결합 산출)
  trust_score     FLOAT,                                  -- 0.0 ~ 1.0
  trust_grade     VARCHAR(1),                             -- S/A/B/C/D
  trust_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,     -- 4축 컴포넌트 + 드라이버

  -- 활성 상태
  is_active       BOOLEAN NOT NULL DEFAULT true,

  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operators_region ON operators(region);
CREATE INDEX IF NOT EXISTS idx_operators_persona ON operators(persona_id);
CREATE INDEX IF NOT EXISTS idx_operators_active ON operators(is_active);
CREATE INDEX IF NOT EXISTS idx_operators_coords ON operators(latitude, longitude);
CREATE INDEX IF NOT EXISTS idx_operators_trust_grade ON operators(trust_grade);
-- 능력 검색 GIN 인덱스 (JSONB 검색 빠름)
CREATE INDEX IF NOT EXISTS idx_operators_capabilities ON operators USING GIN (capabilities);


-- =====================================================================
-- 4. scenarios — 재난 시나리오
-- =====================================================================
CREATE TABLE IF NOT EXISTS scenarios (
  id              SERIAL PRIMARY KEY,

  -- 재난 정보
  type            VARCHAR(30) NOT NULL,                   -- wildfire, flood, marine, island_emergency
  subtype         VARCHAR(50),
  severity        VARCHAR(10) NOT NULL DEFAULT 'medium',  -- low, medium, high, critical

  -- 위치·시간
  latitude        DECIMAL(10, 7) NOT NULL,
  longitude       DECIMAL(10, 7) NOT NULL,
  region          VARCHAR(50),
  occurred_at     TIMESTAMPTZ NOT NULL,

  -- 골든타임
  golden_time_minutes INTEGER NOT NULL DEFAULT 30,

  -- 요구 능력
  required_capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- 보고 부처
  primary_agency_id    INTEGER REFERENCES agencies(id) ON DELETE SET NULL,
  secondary_agency_ids INTEGER[] DEFAULT '{}',

  -- 상태
  status          VARCHAR(20) NOT NULL DEFAULT 'active',  -- active, resolved, cancelled

  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scenarios_status ON scenarios(status);
CREATE INDEX IF NOT EXISTS idx_scenarios_occurred_at ON scenarios(occurred_at DESC);


-- =====================================================================
-- 5. matchings — 매칭 결과 (시나리오 × 사업자)
-- =====================================================================
CREATE TABLE IF NOT EXISTS matchings (
  id              SERIAL PRIMARY KEY,
  scenario_id     INTEGER NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  operator_id     INTEGER NOT NULL REFERENCES operators(id) ON DELETE CASCADE,

  -- 매칭 점수
  fitness_score   FLOAT NOT NULL,                         -- 0~100
  component_scores JSONB NOT NULL DEFAULT '{}'::jsonb,    -- {capability, distance, ...}

  -- 골든타임 예측
  predicted_arrival_minutes FLOAT NOT NULL,
  confidence_low  FLOAT,
  confidence_high FLOAT,
  meets_golden_time BOOLEAN NOT NULL DEFAULT false,

  -- 매칭 근거 (설명 가능성)
  reasons         JSONB NOT NULL DEFAULT '[]'::jsonb,     -- ["거리 8km", ...]

  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (scenario_id, operator_id)
);

CREATE INDEX IF NOT EXISTS idx_matchings_scenario_score
  ON matchings(scenario_id, fitness_score DESC);


-- =====================================================================
-- 6. mobilizations — 동원 이력
-- =====================================================================
CREATE TABLE IF NOT EXISTS mobilizations (
  id              SERIAL PRIMARY KEY,
  scenario_id     INTEGER NOT NULL REFERENCES scenarios(id) ON DELETE CASCADE,
  operator_id     INTEGER NOT NULL REFERENCES operators(id) ON DELETE CASCADE,
  agency_id       INTEGER REFERENCES agencies(id) ON DELETE SET NULL,

  status          VARCHAR(20) NOT NULL DEFAULT 'requested',
  -- requested, accepted, dispatched, completed, rejected

  requested_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at    TIMESTAMPTZ,
  dispatched_at   TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,

  performance_rating INTEGER,                             -- 1~5
  notes           TEXT,

  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mobilizations_scenario ON mobilizations(scenario_id);
CREATE INDEX IF NOT EXISTS idx_mobilizations_operator ON mobilizations(operator_id);


-- =====================================================================
-- 7. external_data_cache — 외부 API 응답 캐싱
-- =====================================================================
CREATE TABLE IF NOT EXISTS external_data_cache (
  id              SERIAL PRIMARY KEY,
  source          VARCHAR(50) NOT NULL,                   -- kma, kac, drone_portal
  data_type       VARCHAR(50) NOT NULL,
  query_params    JSONB NOT NULL DEFAULT '{}'::jsonb,
  response_data   JSONB NOT NULL,
  fetched_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_cache_source_type ON external_data_cache(source, data_type);
CREATE INDEX IF NOT EXISTS idx_cache_expires ON external_data_cache(expires_at);


-- =====================================================================
-- updated_at 자동 갱신 트리거
-- =====================================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_operators_updated_at ON operators;
CREATE TRIGGER update_operators_updated_at BEFORE UPDATE ON operators
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_scenarios_updated_at ON scenarios;
CREATE TRIGGER update_scenarios_updated_at BEFORE UPDATE ON scenarios
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();


-- =====================================================================
-- 시드 데이터: 페르소나 10개
-- =====================================================================
INSERT INTO personas (code, name, description, capabilities) VALUES
  ('forest_night',    '산림·야간 강자',     '산불 대응 + 야간 비행',
    '{"fire": 1.0, "night": 1.0, "wide_area": 0.8}'::jsonb),
  ('agri_spray',      '농업·방제 전문',     '대규모 살포·방제',
    '{"agri": 1.0, "wide_area": 0.9, "weather": 0.7}'::jsonb),
  ('facility_inspect','시설점검 전문',      '정밀 비행·인프라 점검',
    '{"inspect": 1.0, "precise": 0.9, "night": 0.6}'::jsonb),
  ('video_pro',       '영상촬영 전문',      '광역 이동·고해상도 촬영',
    '{"video": 1.0, "wide_area": 0.7, "precise": 0.6}'::jsonb),
  ('survey_precise',  '측량·검수 전문',     '정밀 측위·LiDAR',
    '{"survey": 1.0, "precise": 1.0, "wide_area": 0.5}'::jsonb),
  ('marine_special',  '해양 특화',          '염분 내성·해상 비전',
    '{"marine": 1.0, "weather": 0.9, "wide_area": 0.8}'::jsonb),
  ('urban_bvlos',     '도시 BVLOS',         '도심 비가시권 비행',
    '{"bvlos": 1.0, "urban": 0.9, "precise": 0.7}'::jsonb),
  ('versatile',       '다목적 만능형',      '여러 임무 균형',
    '{"agri": 0.6, "video": 0.6, "inspect": 0.6, "survey": 0.6}'::jsonb),
  ('newbie',          '신생 사업자',        '경험 적음·기본 임무',
    '{"video": 0.5, "agri": 0.4}'::jsonb),
  ('large_fleet',     '대형 사업자',        '다수 기체·동시 출동',
    '{"agri": 0.8, "video": 0.7, "inspect": 0.7, "survey": 0.7, "wide_area": 1.0}'::jsonb)
ON CONFLICT (code) DO NOTHING;


-- =====================================================================
-- 시드 데이터: 부처 6개
-- =====================================================================
INSERT INTO agencies (code, name, short_name, type, jurisdictions) VALUES
  ('moi',  '행정안전부 재난안전관리본부', '행안부', 'central',
    '["전국"]'::jsonb),
  ('kfs',  '산림청 산림항공본부',         '산림청', 'central',
    '["전국 산림"]'::jsonb),
  ('kcg',  '해양경찰청',                  '해경',   'central',
    '["해양"]'::jsonb),
  ('nfa',  '소방청',                      '소방청', 'central',
    '["전국"]'::jsonb),
  ('molit','국토교통부',                  '국토부', 'central',
    '["항공"]'::jsonb),
  ('local','광역지자체 재난과',           '지자체', 'local',
    '["광역시·도"]'::jsonb)
ON CONFLICT (code) DO NOTHING;


-- =====================================================================
-- 검증 쿼리 (시드 후 실행)
-- =====================================================================
-- SELECT 'personas' AS t, COUNT(*) FROM personas
-- UNION ALL
-- SELECT 'agencies', COUNT(*) FROM agencies;

-- 기대 결과: personas 10, agencies 6
