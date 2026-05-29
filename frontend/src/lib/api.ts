/**
 * SkyMobilize Backend API Client
 *
 * Base URL: http://localhost:8000/api/v1
 * 환경변수: NEXT_PUBLIC_API_URL
 */

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api/v1';

// ===== Types =====
export interface Operator {
  id: number;
  name: string;
  business_number: string;
  region: string;
  region_detail: string | null;
  latitude: number;
  longitude: number;
  drones: string[];
  capabilities: string[];
  scale: string | null;
  completed_missions: number;
  is_active: boolean;
  persona: { id: number; code: string; name: string } | null;
  registered_at: string;
}

export interface Scenario {
  id: number;
  type: string;
  subtype: string | null;
  severity: string;
  latitude: number;
  longitude: number;
  region: string | null;
  occurred_at: string;
  golden_time_minutes: number;
  required_capabilities: string[];
  status: string;
  primary_agency: { id: number; code: string; short_name: string } | null;
}

export interface TrustBreakdown {
  score?: number;
  grade?: string;
  components?: Record<string, number>;
  top_drivers?: string[];
}

export interface MatchedOperator {
  operator_id: number;
  operator_name: string;
  persona_name: string;
  fitness_score: number;
  predicted_arrival_minutes: number;
  confidence_low: number | null;
  confidence_high: number | null;
  meets_golden_time: boolean;
  trust_grade: string;
  trust_score: number;
  trust_breakdown: TrustBreakdown;
  reasons: string[];
  component_scores: Record<string, number>;
}

export interface ImpactPayload {
  affected_population_thousand: number;
  tier: string;
  score: number;
  radius_km: number;
  hour_factor: number;
  contributing_regions: Array<{
    region: string;
    distance_km: number;
    population_thousand: number;
    contribution_thousand: number;
  }>;
  data_sources: string[];
}

export interface MatchResponse {
  scenario_id: number;
  matched_at: string;
  total_candidates: number;
  matched_count: number;
  matchings: MatchedOperator[];
  impact?: ImpactPayload;
  metadata: {
    data_fusion: {
      fusion_count: number;
      sources: Array<{ category: string; provider: string; data: string; used_for: string }>;
      is_fused: boolean;
      categories: string[];
    };
    algorithm: string;
    weights: Record<string, number>;
  };
}

export interface AgentQueryResponse {
  user_query: string;
  parsed_intent: {
    type: string;
    region: string;
    capabilities: string[];
    top_n: number;
    golden_time_minutes: number;
  };
  scenario_id: number | null;
  matchings: MatchedOperator[];
  natural_language_response: string;
  metadata: {
    agent_pipeline: string[];
    ai_tools_used: string[];
  };
}

// ===== API Functions =====
async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return res.json();
}

// Scenarios
export async function getScenarios(): Promise<{ items: Scenario[]; total: number }> {
  return fetchJson(`${API_BASE}/scenarios?status=active`);
}

export async function getScenario(id: number): Promise<Scenario> {
  return fetchJson(`${API_BASE}/scenarios/${id}`);
}

// Matching
export async function matchScenario(
  scenarioId: number,
  topN: number = 5
): Promise<MatchResponse> {
  return fetchJson(`${API_BASE}/scenarios/${scenarioId}/match`, {
    method: 'POST',
    body: JSON.stringify({ top_n: topN }),
  });
}

// Operators
export async function getOperators(params?: {
  region?: string;
  page?: number;
  size?: number;
}): Promise<{ items: Operator[]; total: number; page: number; size: number }> {
  const url = new URL(`${API_BASE}/operators`);
  if (params?.region) url.searchParams.set('region', params.region);
  url.searchParams.set('page', String(params?.page || 1));
  url.searchParams.set('size', String(params?.size || 20));
  return fetchJson(url.toString());
}

// Agencies
export async function getAgencies(): Promise<{ items: Array<{ id: number; code: string; name: string; short_name: string }> }> {
  return fetchJson(`${API_BASE}/agencies`);
}

// Agent (자연어 매칭)
export async function agentQuery(query: string): Promise<AgentQueryResponse> {
  return fetchJson(`${API_BASE}/agents/query`, {
    method: 'POST',
    body: JSON.stringify({ query, persist_scenario: false }),
  });
}

// Reports
export async function generateReport(
  scenarioId: number,
  topN: number = 10
): Promise<{ report_id: string; download_url: string; pdf_size_bytes: number }> {
  return fetchJson(`${API_BASE}/reports/generate`, {
    method: 'POST',
    body: JSON.stringify({ scenario_id: scenarioId, top_n: topN }),
  });
}

export function getReportDownloadUrl(reportId: string): string {
  return `${API_BASE.replace('/api/v1', '')}/api/v1/reports/${reportId}/download`;
}
