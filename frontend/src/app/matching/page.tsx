'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  getScenarios,
  matchScenario,
  generateReport,
  getReportDownloadUrl,
  type Scenario,
  type MatchResponse,
  type MatchedOperator,
} from '@/lib/api';
import {
  TopBar, Panel, PanelHeader, PanelBody, Badge, Stat, Button, StatusDot, AlertOverlay,
} from '@/components/cockpit';

type AlertPhase = 'idle' | 'incoming' | 'dispatching' | 'authorized';

const Globe3D = dynamic(() => import('@/components/VWorldMap3D'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-bg-base flex items-center justify-center">
      <div className="text-center">
        <div className="font-mono text-xs uppercase tracking-cockpit text-drone animate-pulse">
          INITIALIZING · VWORLD 3D
        </div>
      </div>
    </div>
  ),
});

const SEVERITY_LABEL: Record<string, string> = {
  low: '낮음', medium: '중간', high: '높음', critical: '심각',
};
const SEVERITY_TONE: Record<string, 'neutral' | 'warn' | 'danger'> = {
  low: 'neutral', medium: 'neutral', high: 'warn', critical: 'danger',
};
const TYPE_LABEL: Record<string, string> = {
  wildfire: '산불', flood: '홍수', marine: '해양',
  island_emergency: '도서 응급', earthquake: '지진',
};

export default function MatchingPage() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selected, setSelected] = useState<Scenario | null>(null);
  const [matching, setMatching] = useState<MatchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [reportUrl, setReportUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alertPhase, setAlertPhase] = useState<AlertPhase>('idle');

  useEffect(() => {
    getScenarios()
      .then((data) => setScenarios(data.items))
      .catch((e) => setError(`시나리오 로드 실패: ${e.message}`));
  }, []);

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function handleMatch(scenario: Scenario) {
    setSelected(scenario);
    setLoading(true);
    setMatching(null);
    setReportUrl(null);
    setError(null);

    // E. ALERT 시퀀스
    setAlertPhase('incoming');
    await sleep(900);
    setAlertPhase('dispatching');

    try {
      const result = await matchScenario(scenario.id, 5);
      setMatching(result);
      setAlertPhase('authorized');
      await sleep(1400);
      setAlertPhase('idle');
    } catch (e: any) {
      setError(`매칭 실패: ${e.message}`);
      setAlertPhase('idle');
    } finally {
      setLoading(false);
    }
  }

  async function handleGenerateReport() {
    if (!selected) return;
    setLoading(true);
    try {
      const report = await generateReport(selected.id, 5);
      setReportUrl(getReportDownloadUrl(report.report_id));
    } catch (e: any) {
      setError(`보고서 생성 실패: ${e.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-bg-base text-ink-high">
      <AlertOverlay
        phase={alertPhase}
        scenarioLabel={selected ? `${selected.region || ''} · ${TYPE_LABEL[selected.type] || selected.type}` : ''}
        goldenTime={selected?.golden_time_minutes}
        matchedCount={matching?.matched_count}
      />
      <TopBar />

      {/* === COMMAND BAR === */}
      <div className="border-b border-line bg-bg-panel/60 backdrop-blur">
        <div className="max-w-[1600px] mx-auto px-4 lg:px-6 h-11 flex items-center gap-6 text-xs">
          <div className="flex items-center gap-2">
            <Badge tone="danger" pulse>DISPATCH · LIVE</Badge>
          </div>
          <Divider />
          <div className="flex items-center gap-3">
            <span className="label-micro">SCENARIOS</span>
            <span className="num text-ink-high">{scenarios.length}</span>
          </div>
          <Divider />
          <div className="flex items-center gap-3">
            <span className="label-micro">SELECTED</span>
            <span className="num text-drone">
              {selected ? `#${selected.id}` : '—'}
            </span>
          </div>
          <Divider />
          <div className="flex items-center gap-3">
            <span className="label-micro">MATCHED</span>
            <span className="num text-match">
              {matching ? matching.matched_count : '—'}
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <StatusDot tone={loading ? 'asset' : 'match'} />
            <span className="label-micro">{loading ? 'COMPUTING' : 'IDLE'}</span>
          </div>
        </div>
      </div>

      {/* === MAIN GRID === */}
      <div className="max-w-[1600px] mx-auto px-4 lg:px-6 py-4 grid grid-cols-12 gap-4">
        {/* LEFT: Scenarios */}
        <aside className="col-span-12 lg:col-span-3 space-y-4">
          <Panel tone="danger" glow={!!selected && selected.severity === 'critical'}>
            <PanelHeader
              label="ACTIVE · SCENARIOS"
              tone="danger"
              right={<span className="num text-xs text-ink-mid">{scenarios.length}</span>}
            />
            <div className="max-h-[calc(100vh-220px)] overflow-y-auto">
              {error && (
                <div className="m-3 p-3 border border-danger/40 bg-danger/10 text-xs text-danger font-mono">
                  ! {error}
                </div>
              )}
              {scenarios.length === 0 && !error && (
                <div className="p-4 label-micro text-center">LOADING ...</div>
              )}
              <div className="divide-y divide-line">
                {scenarios.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleMatch(s)}
                    className={[
                      'w-full text-left p-3 transition-colors',
                      selected?.id === s.id
                        ? 'bg-danger/5 border-l-2 border-danger'
                        : 'border-l-2 border-transparent hover:bg-bg-hover',
                    ].join(' ')}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="num text-[10px] text-ink-low">#{s.id.toString().padStart(3, '0')}</span>
                        <span className="text-sm text-ink-high font-medium truncate">
                          {s.region || '미상'}
                        </span>
                      </div>
                      <Badge tone={SEVERITY_TONE[s.severity] || 'neutral'} pulse={s.severity === 'critical'}>
                        {SEVERITY_LABEL[s.severity] || s.severity}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-ink-mid mb-2">
                      <span>{TYPE_LABEL[s.type] || s.type}</span>
                      <span className="text-ink-dim">·</span>
                      <span className="num">GT {s.golden_time_minutes}m</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {s.required_capabilities.slice(0, 3).map((c) => (
                        <span
                          key={c}
                          className="text-[10px] font-mono px-1.5 py-0.5 bg-bg-elev text-ink-mid border border-line rounded-sm"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </Panel>
        </aside>

        {/* CENTER: 3D Globe */}
        <section className="col-span-12 lg:col-span-6">
          <Panel tone="drone" corners className="overflow-hidden">
            <PanelHeader
              label="GLOBE · SITUATIONAL VIEW"
              tone="drone"
              right={
                <div className="flex items-center gap-3">
                  <span className="label-micro">DRAG · ROTATE</span>
                  <span className="label-micro">WHEEL · ZOOM</span>
                </div>
              }
            />
            <div className="relative aspect-square lg:aspect-[4/3] bg-bg-base">
              <Globe3D
                scenario={selected ? {
                  latitude: Number(selected.latitude),
                  longitude: Number(selected.longitude),
                  region: selected.region || '',
                  type: selected.type,
                  golden_time_minutes: selected.golden_time_minutes,
                } : undefined}
                matchings={matching?.matchings}
              />
              {/* Overlay HUD */}
              <div className="absolute top-3 left-3 right-3 flex items-start justify-between pointer-events-none">
                <div className="space-y-1">
                  <div className="label-micro">TARGET</div>
                  <div className="font-mono text-sm text-drone glow-drone">
                    {selected ? `${selected.region || '미상'} · ${TYPE_LABEL[selected.type] || selected.type}` : 'NO TARGET'}
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="label-micro">COORD</div>
                  <div className="font-mono text-xs text-ink-mid num">
                    {selected
                      ? `${Number(selected.latitude).toFixed(3)}°N ${Number(selected.longitude).toFixed(3)}°E`
                      : '—'}
                  </div>
                </div>
              </div>
              <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between pointer-events-none">
                <div className="flex items-center gap-3 px-3 py-1.5 bg-bg-base/70 border border-line rounded-sm backdrop-blur">
                  <LegendDot tone="danger" label="DISASTER" />
                  <LegendDot tone="match" label="MATCH" />
                  <LegendDot tone="asset" label="ASSET" />
                </div>
                {selected && (
                  <div className="text-right space-y-1">
                    <div className="label-micro">GOLDEN TIME</div>
                    <div className="font-mono text-xl text-danger glow-danger num">
                      {selected.golden_time_minutes}<span className="text-xs ml-1">MIN</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </section>

        {/* RIGHT: Match Results */}
        <aside className="col-span-12 lg:col-span-3 space-y-4">
          <Panel tone="match" glow={!!matching}>
            <PanelHeader
              label="MATCH · RESULTS"
              tone="match"
              right={matching && (
                <span className="num text-xs text-match">{matching.matched_count}</span>
              )}
            />
            <PanelBody className="space-y-3">
              {!loading && !matching && (
                <div className="text-center py-8">
                  <div className="label-micro mb-2">AWAITING SELECTION</div>
                  <div className="text-xs text-ink-low">시나리오를 선택하면 매칭이 시작됩니다</div>
                </div>
              )}

              {loading && (
                <div className="text-center py-8">
                  <div className="inline-flex items-center gap-2">
                    <StatusDot tone="asset" pulse />
                    <span className="label-micro text-asset">COMPUTING MATCH</span>
                  </div>
                  <div className="mt-3 h-1 bg-bg-elev overflow-hidden rounded-sm">
                    <div className="h-full w-1/3 bg-asset animate-pulse" />
                  </div>
                </div>
              )}

              {matching && (
                <>
                  {/* Meta */}
                  <div className="grid grid-cols-2 gap-3 pb-3 border-b border-line">
                    <Stat label="CANDIDATES" value={matching.total_candidates.toLocaleString()} size="sm" />
                    <Stat label="FUSION" value={matching.metadata.data_fusion.fusion_count} unit="SRC" size="sm" tone="drone" />
                  </div>

                  {/* K-MaaS Impact (특별상 직격) */}
                  {matching.impact && <ImpactCard impact={matching.impact} />}

                  {/* Golden Time Timeline */}
                  {selected && (
                    <GoldenTimeline
                      goldenTime={selected.golden_time_minutes}
                      matches={matching.matchings}
                    />
                  )}

                  {/* Operators */}
                  <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
                    {matching.matchings.map((m, idx) => (
                      <MatchCard
                        key={m.operator_id}
                        match={m}
                        rank={idx + 1}
                        goldenTime={selected?.golden_time_minutes || 30}
                      />
                    ))}
                  </div>

                  {/* Categories */}
                  <div>
                    <div className="label-micro mb-1.5">DATA · FUSION</div>
                    <div className="flex flex-wrap gap-1">
                      {matching.metadata.data_fusion.categories.map((c) => (
                        <span
                          key={c}
                          className="text-[10px] font-mono px-1.5 py-0.5 bg-drone/10 text-drone border border-drone/30 rounded-sm"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Report */}
                  <div className="pt-3 border-t border-line space-y-2">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={handleGenerateReport}
                      disabled={loading}
                      className="w-full"
                    >
                      {reportUrl ? '✓ PDF · READY' : 'GENERATE · REPORT'}
                    </Button>
                    {reportUrl && (
                      <a
                        href={reportUrl}
                        target="_blank"
                        rel="noopener"
                        className="block text-center font-mono text-xs uppercase tracking-cockpit text-drone hover:text-drone-glow"
                      >
                        DOWNLOAD · PDF →
                      </a>
                    )}
                  </div>
                </>
              )}
            </PanelBody>
          </Panel>
        </aside>
      </div>
    </main>
  );
}

function Divider() {
  return <span className="w-px h-4 bg-line" />;
}

function LegendDot({ tone, label }: { tone: 'danger' | 'match' | 'asset' | 'drone'; label: string }) {
  const dot = {
    danger: 'bg-danger', match: 'bg-match', asset: 'bg-asset', drone: 'bg-drone',
  }[tone];
  const text = {
    danger: 'text-danger', match: 'text-match', asset: 'text-asset', drone: 'text-drone',
  }[tone];
  return (
    <div className="flex items-center gap-1.5">
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      <span className={`text-[10px] font-mono uppercase tracking-cockpit ${text}`}>{label}</span>
    </div>
  );
}

const COMPONENT_LABELS: Record<string, string> = {
  capability: 'CAP',
  distance: 'DST',
  goldentime: 'GT',
  trust: 'TRUST',
  availability: 'AVL',
};

const TRUST_GRADE_TONE: Record<string, { bg: string; text: string; border: string }> = {
  S: { bg: 'bg-match/10', text: 'text-match', border: 'border-match/50' },
  A: { bg: 'bg-match/10', text: 'text-match', border: 'border-match/30' },
  B: { bg: 'bg-asset/10', text: 'text-asset', border: 'border-asset/30' },
  C: { bg: 'bg-asset/10', text: 'text-asset', border: 'border-asset/30' },
  D: { bg: 'bg-danger/10', text: 'text-danger', border: 'border-danger/40' },
};

const IMPACT_TIER_LABEL: Record<string, { label: string; tone: 'danger' | 'warn' | 'neutral' }> = {
  CATASTROPHIC: { label: '광역 재해', tone: 'danger' },
  SEVERE:       { label: '중대', tone: 'danger' },
  HIGH:         { label: '높음', tone: 'warn' },
  MODERATE:     { label: '보통', tone: 'warn' },
  LOW:          { label: '국지', tone: 'neutral' },
};

function MatchCard({ match, rank, goldenTime }: {
  match: MatchedOperator;
  rank: number;
  goldenTime: number;
}) {
  const meets = match.meets_golden_time;
  const cs = match.component_scores || {};
  const tone = meets ? 'match' : 'warn';

  // Confidence interval (ETA 신뢰구간) — golden time 대비 위치
  const maxScale = Math.max(goldenTime * 2, match.confidence_high || match.predicted_arrival_minutes + 5);
  const eta = match.predicted_arrival_minutes;
  const cLow = match.confidence_low ?? eta * 0.85;
  const cHigh = match.confidence_high ?? eta * 1.15;
  const pct = (v: number) => `${Math.min(100, (v / maxScale) * 100)}%`;
  const goldenPct = pct(goldenTime);

  return (
    <div className={[
      'p-3 border rounded-sm transition-colors',
      'bg-bg-elev hover:bg-bg-hover',
      meets ? 'border-match/30 hover:border-match/50' : 'border-asset/30 hover:border-asset/50',
    ].join(' ')}>
      {/* Header */}
      <div className="flex items-start justify-between mb-1">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="num text-[10px] text-ink-low">#{rank.toString().padStart(2, '0')}</span>
          <span className="text-sm text-ink-high font-medium truncate">{match.operator_name}</span>
        </div>
        <div className={`num font-medium text-base ${meets ? 'text-match glow-match' : 'text-asset glow-asset'}`}>
          {match.fitness_score.toFixed(1)}
        </div>
      </div>

      <div className="flex items-center justify-between text-[11px] mb-2.5">
        <span className="text-ink-mid font-mono truncate">{match.persona_name}</span>
        <div className="flex items-center gap-1.5">
          <TrustBadge grade={match.trust_grade} />
          <Badge tone={tone}>{meets ? 'IN GT' : 'OVER'}</Badge>
        </div>
      </div>

      {/* ETA confidence interval bar (vs golden time) */}
      <div className="mb-2.5">
        <div className="flex items-center justify-between mb-1">
          <span className="label-micro">ETA · CI</span>
          <span className="num text-[11px] text-ink-mid">
            {cLow.toFixed(1)}–{cHigh.toFixed(1)}m
          </span>
        </div>
        <div className="relative h-2 bg-bg-base border border-line rounded-sm overflow-hidden">
          {/* Golden time threshold */}
          <div
            className="absolute top-0 bottom-0 w-px bg-danger/70 z-10"
            style={{ left: goldenPct }}
            title={`Golden Time ${goldenTime}m`}
          />
          {/* Confidence interval */}
          <div
            className={`absolute top-0 bottom-0 ${meets ? 'bg-match/30' : 'bg-asset/30'}`}
            style={{ left: pct(cLow), width: `calc(${pct(cHigh)} - ${pct(cLow)})` }}
          />
          {/* ETA point */}
          <div
            className={`absolute top-0 bottom-0 w-1 ${meets ? 'bg-match' : 'bg-asset'} -translate-x-1/2`}
            style={{ left: pct(eta) }}
          />
        </div>
        <div className="flex justify-between mt-0.5">
          <span className="text-[9px] font-mono text-ink-low">0</span>
          <span className="text-[9px] font-mono text-danger">GT {goldenTime}m</span>
          <span className="text-[9px] font-mono text-ink-low">{Math.round(maxScale)}m</span>
        </div>
      </div>

      {/* Trust breakdown (S/A 만 펼침) */}
      {(match.trust_grade === 'S' || match.trust_grade === 'A') && match.trust_breakdown?.top_drivers && match.trust_breakdown.top_drivers.length > 0 && (
        <div className="pb-2 mb-2 border-b border-line">
          <div className="label-micro mb-1">TRUST · DRIVERS</div>
          <div className="flex flex-col gap-0.5">
            {match.trust_breakdown.top_drivers.slice(0, 3).map((d, i) => (
              <span key={i} className="text-[10px] font-mono text-ink-mid">· {d}</span>
            ))}
          </div>
        </div>
      )}

      {/* Component scores 5-bar (history 흡수 후 5개 지표) */}
      <div className="grid grid-cols-5 gap-1.5 pt-2 border-t border-line">
        {['capability', 'distance', 'goldentime', 'trust', 'availability'].map((key) => {
          const v = cs[key] ?? 0;
          const high = v >= 0.7;
          const mid = v >= 0.4;
          return (
            <div key={key} className="flex flex-col items-center gap-1">
              <div className="relative w-full h-8 bg-bg-base border border-line rounded-sm overflow-hidden flex items-end">
                <div
                  className={`w-full transition-all ${
                    high ? 'bg-match' : mid ? 'bg-asset' : 'bg-danger'
                  }`}
                  style={{ height: `${Math.round(v * 100)}%`, opacity: 0.7 }}
                />
              </div>
              <span className="text-[9px] font-mono uppercase text-ink-low">
                {COMPONENT_LABELS[key]}
              </span>
              <span className="text-[9px] font-mono num text-ink-mid">
                {Math.round(v * 100)}
              </span>
            </div>
          );
        })}
      </div>

      {/* Reasons */}
      {match.reasons.length > 0 && (
        <div className="flex flex-wrap gap-x-2 gap-y-0.5 pt-2 mt-2 border-t border-line">
          {match.reasons.slice(0, 4).map((r, i) => (
            <span key={i} className="text-[10px] font-mono text-ink-low">
              · {r}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function TrustBadge({ grade }: { grade: string }) {
  const t = TRUST_GRADE_TONE[grade] || TRUST_GRADE_TONE.C;
  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 border rounded-sm font-mono text-[10px] uppercase tracking-cockpit ${t.bg} ${t.text} ${t.border}`}>
      <span className="opacity-60">TRUST</span>
      <span className="font-semibold">{grade}</span>
    </span>
  );
}

function ImpactCard({ impact }: { impact: NonNullable<MatchResponse['impact']> }) {
  const tier = IMPACT_TIER_LABEL[impact.tier] || IMPACT_TIER_LABEL.LOW;
  const pop = impact.affected_population_thousand;
  const popDisplay = pop >= 10000
    ? `${(pop / 10000).toFixed(1)}M`
    : pop >= 1000
    ? `${(pop / 1000).toFixed(0)}K천명`
    : `${pop.toFixed(0)}천명`;

  return (
    <div className="bg-bg-elev border border-line rounded-sm p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="label-micro">K-MaaS · IMPACT</span>
        <Badge tone={tier.tone}>{tier.label}</Badge>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="num text-lg font-semibold text-ink-high">{popDisplay}</span>
        <span className="text-[10px] font-mono text-ink-low">영향 인구 추정</span>
      </div>
      <div className="flex items-center gap-3 text-[10px] font-mono text-ink-mid">
        <span>반경 {impact.radius_km}km</span>
        <span>·</span>
        <span>시간보정 ×{impact.hour_factor.toFixed(2)}</span>
        <span>·</span>
        <span className="num">score {impact.score.toFixed(2)}</span>
      </div>
      {impact.contributing_regions.length > 0 && (
        <div className="pt-1.5 border-t border-line flex flex-col gap-0.5">
          {impact.contributing_regions.slice(0, 3).map((r) => (
            <div key={r.region} className="flex items-center justify-between text-[10px] font-mono">
              <span className="text-ink-mid">{r.region} <span className="text-ink-low">{r.distance_km}km</span></span>
              <span className="num text-ink-high">{r.contribution_thousand.toFixed(0)}천명</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function GoldenTimeline({ goldenTime, matches }: {
  goldenTime: number;
  matches: MatchedOperator[];
}) {
  if (!matches.length) return null;
  const maxEta = Math.max(...matches.map(m => m.predicted_arrival_minutes), goldenTime * 1.5);

  return (
    <div className="bg-bg-elev border border-line rounded-sm p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="label-micro">GOLDEN · TIMELINE</span>
        <span className="num text-[11px] text-ink-mid">{matches.length} OPS</span>
      </div>
      <div className="relative h-12">
        {/* Track */}
        <div className="absolute top-1/2 left-0 right-0 h-px bg-line -translate-y-1/2" />
        {/* GT zone */}
        <div
          className="absolute top-1/2 left-0 h-3 bg-match/15 border-y border-match/30 -translate-y-1/2"
          style={{ width: `${(goldenTime / maxEta) * 100}%` }}
        />
        {/* GT marker */}
        <div
          className="absolute top-0 bottom-0 w-px bg-danger"
          style={{ left: `${(goldenTime / maxEta) * 100}%` }}
        >
          <span className="absolute -top-1 left-1 text-[9px] font-mono text-danger num whitespace-nowrap">
            GT {goldenTime}m
          </span>
        </div>
        {/* Match points */}
        {matches.map((m, i) => {
          const meets = m.meets_golden_time;
          return (
            <div
              key={m.operator_id}
              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 group"
              style={{ left: `${(m.predicted_arrival_minutes / maxEta) * 100}%` }}
            >
              <div className={`w-2 h-2 rounded-full ${meets ? 'bg-match shadow-glow-match' : 'bg-asset shadow-glow-asset'}`} />
              <span className="absolute top-3 left-1/2 -translate-x-1/2 num text-[9px] text-ink-low whitespace-nowrap">
                #{i + 1}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
