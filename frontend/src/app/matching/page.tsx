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
  TopBar, Panel, PanelHeader, PanelBody, Badge, Stat, Button, StatusDot,
} from '@/components/cockpit';

const Globe3D = dynamic(() => import('@/components/Globe3D'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full bg-bg-base flex items-center justify-center">
      <div className="text-center">
        <div className="font-mono text-xs uppercase tracking-cockpit text-drone animate-pulse">
          INITIALIZING · GLOBE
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

  useEffect(() => {
    getScenarios()
      .then((data) => setScenarios(data.items))
      .catch((e) => setError(`시나리오 로드 실패: ${e.message}`));
  }, []);

  async function handleMatch(scenario: Scenario) {
    setSelected(scenario);
    setLoading(true);
    setMatching(null);
    setReportUrl(null);
    setError(null);
    try {
      const result = await matchScenario(scenario.id, 5);
      setMatching(result);
    } catch (e: any) {
      setError(`매칭 실패: ${e.message}`);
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

                  {/* Operators */}
                  <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-1">
                    {matching.matchings.map((m, idx) => (
                      <MatchCard key={m.operator_id} match={m} rank={idx + 1} />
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

function MatchCard({ match, rank }: { match: MatchedOperator; rank: number }) {
  const meets = match.meets_golden_time;
  return (
    <div className={[
      'p-3 border rounded-sm transition-colors',
      'bg-bg-elev hover:bg-bg-hover',
      meets ? 'border-match/30 hover:border-match/50' : 'border-line hover:border-line-strong',
    ].join(' ')}>
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="num text-[10px] text-ink-low">#{rank.toString().padStart(2, '0')}</span>
          <span className="text-sm text-ink-high font-medium truncate">{match.operator_name}</span>
        </div>
        <div className={`num font-medium text-base ${meets ? 'text-match glow-match' : 'text-ink-mid'}`}>
          {match.fitness_score.toFixed(1)}
        </div>
      </div>
      <div className="flex items-center justify-between text-[11px] mb-2">
        <span className="text-ink-mid font-mono">{match.persona_name}</span>
        <div className="flex items-center gap-2">
          <span className="num text-ink-mid">{match.predicted_arrival_minutes.toFixed(1)}m</span>
          <Badge tone={meets ? 'match' : 'warn'}>{meets ? 'IN GT' : 'OVER'}</Badge>
        </div>
      </div>
      {match.reasons.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1.5 border-t border-line">
          {match.reasons.slice(0, 3).map((r, i) => (
            <span key={i} className="text-[10px] font-mono text-ink-low">
              · {r}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
