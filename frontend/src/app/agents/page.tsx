'use client';

import { useState } from 'react';
import { agentQuery, type AgentQueryResponse } from '@/lib/api';
import {
  TopBar, Panel, PanelHeader, PanelBody, Badge, Stat, Button, StatusDot,
} from '@/components/cockpit';

const EXAMPLE_QUERIES = [
  '강원 평창에서 산불 났는데 야간 가능 사업자 5명 추천해줘',
  '울릉도 응급환자 발생, BVLOS 가능한 곳 알려줘',
  '서해 인천 어선 침몰. 해양 비행 가능 사업자 3명',
];

const PIPELINE = [
  { id: 'parse', label: 'INTENT · PARSER', tone: 'drone' as const },
  { id: 'plan', label: 'SCENARIO · PLANNER', tone: 'asset' as const },
  { id: 'match', label: 'MATCH · ENGINE', tone: 'match' as const },
  { id: 'compose', label: 'RESPONSE · COMPOSER', tone: 'drone' as const },
];

export default function AgentPage() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<AgentQueryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const r = await agentQuery(query);
      setResult(r);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-bg-base text-ink-high">
      <TopBar />

      <div className="max-w-6xl mx-auto px-4 lg:px-6 py-6 space-y-4">
        {/* === HEADER === */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Badge tone="match" pulse>NL · CONSOLE</Badge>
            <span className="label-micro">Claude API · LangGraph · 4 NODES</span>
          </div>
          <div className="flex items-center gap-2">
            <StatusDot tone={loading ? 'asset' : 'match'} />
            <span className="label-micro">{loading ? 'PROCESSING' : 'READY'}</span>
          </div>
        </div>

        {/* === PIPELINE BAR === */}
        <Panel>
          <div className="grid grid-cols-4 divide-x divide-line">
            {PIPELINE.map((stage, idx) => {
              const active = loading || (result !== null);
              const dotColor = {
                drone: 'bg-drone',
                asset: 'bg-asset',
                match: 'bg-match',
              }[stage.tone];
              return (
                <div key={stage.id} className="p-3 flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="num text-[10px] text-ink-low w-4">0{idx + 1}</span>
                    <span className={`w-1.5 h-1.5 rounded-full ${active ? dotColor : 'bg-ink-dim'}`} />
                  </div>
                  <span className={`label-micro ${active ? 'text-ink-mid' : 'text-ink-dim'}`}>
                    {stage.label}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>

        {/* === PROMPT CONSOLE === */}
        <Panel tone="match" glow={loading} corners>
          <PanelHeader
            label="PROMPT · INPUT"
            tone="match"
            right={<span className="label-micro">⌘ + ↵ · EXECUTE</span>}
          />
          <div className="px-4 pt-3 pb-2 flex items-start gap-3">
            <div className="font-mono text-match select-none pt-2">{'>'}</div>
            <textarea
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit();
              }}
              placeholder="자연어 질의 입력 — 예: 강원 평창 산불, 야간 가능 사업자 5명"
              rows={3}
              className="flex-1 bg-transparent resize-none outline-none font-mono text-sm text-ink-high placeholder:text-ink-dim leading-relaxed"
            />
          </div>
          <div className="px-4 pb-3 flex items-center justify-between border-t border-line pt-3">
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_QUERIES.map((eq) => (
                <button
                  key={eq}
                  onClick={() => setQuery(eq)}
                  className="text-[10px] font-mono px-2 py-1 bg-bg-elev hover:bg-bg-hover text-ink-mid hover:text-ink-high border border-line hover:border-drone/40 rounded-sm transition"
                >
                  / {eq.length > 30 ? eq.slice(0, 30) + '…' : eq}
                </button>
              ))}
            </div>
            <Button
              variant="match"
              onClick={handleSubmit}
              disabled={loading || !query.trim()}
            >
              {loading ? 'EXECUTING…' : 'EXECUTE'}
            </Button>
          </div>
        </Panel>

        {/* === ERROR === */}
        {error && (
          <Panel tone="danger" glow>
            <PanelHeader label="ERROR" tone="danger" />
            <PanelBody>
              <div className="font-mono text-sm text-danger">! {error}</div>
            </PanelBody>
          </Panel>
        )}

        {/* === RESULTS === */}
        {result && (
          <div className="space-y-4">
            {/* Step 1 — Intent */}
            <Panel tone="drone">
              <PanelHeader
                label="STEP 01 · INTENT · PARSED"
                tone="drone"
                right={<Badge tone="drone">CLAUDE</Badge>}
              />
              <PanelBody>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <Stat label="DISASTER TYPE" value={result.parsed_intent.type || '—'} size="sm" tone="drone" />
                  <Stat label="REGION" value={result.parsed_intent.region || '—'} size="sm" tone="drone" />
                  <Stat label="GOLDEN TIME" value={result.parsed_intent.golden_time_minutes} unit="MIN" size="sm" tone="drone" />
                  <Stat label="TOP N" value={result.parsed_intent.top_n} size="sm" tone="drone" />
                </div>
                {result.parsed_intent.capabilities.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-line">
                    <div className="label-micro mb-2">REQUIRED · CAPABILITIES</div>
                    <div className="flex flex-wrap gap-1.5">
                      {result.parsed_intent.capabilities.map((c) => (
                        <span key={c} className="text-[11px] font-mono px-2 py-0.5 bg-drone/10 text-drone border border-drone/30 rounded-sm">
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </PanelBody>
            </Panel>

            {/* Step 4 — Composed Response */}
            <Panel tone="match" glow>
              <PanelHeader
                label="STEP 04 · NL · RESPONSE"
                tone="match"
                right={<Badge tone="match" pulse>STREAMED</Badge>}
              />
              <PanelBody>
                <div className="font-mono text-base leading-relaxed text-ink-high whitespace-pre-wrap">
                  <span className="text-match select-none">{'> '}</span>
                  {result.natural_language_response}
                </div>
              </PanelBody>
            </Panel>

            {/* Match Results */}
            <Panel>
              <PanelHeader
                label={`MATCHED · OPERATORS · ${result.matchings.length}`}
                right={<Badge tone="asset">RANKED</Badge>}
              />
              <div className="divide-y divide-line">
                {result.matchings.map((m, idx) => (
                  <div key={m.operator_id} className="p-3 flex items-center justify-between hover:bg-bg-hover">
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="num text-xs text-ink-low w-8">#{(idx + 1).toString().padStart(2, '0')}</span>
                      <div className="min-w-0">
                        <div className="text-sm text-ink-high font-medium truncate">{m.operator_name}</div>
                        <div className="text-[11px] text-ink-mid font-mono">{m.persona_name}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <div className="label-micro">ETA</div>
                        <div className="num text-sm text-ink-mid">{m.predicted_arrival_minutes.toFixed(1)}m</div>
                      </div>
                      <div className="text-right">
                        <div className="label-micro">FITNESS</div>
                        <div className={`num text-lg font-medium ${
                          m.meets_golden_time ? 'text-match glow-match' : 'text-asset'
                        }`}>
                          {m.fitness_score.toFixed(1)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Panel>

            {/* Meta */}
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-low font-mono">
              <span className="label-micro">PIPELINE</span>
              <span>{result.metadata.agent_pipeline.join(' → ')}</span>
              <span className="text-ink-dim">|</span>
              <span className="label-micro">AI · TOOLS</span>
              <span>{result.metadata.ai_tools_used.join(' · ')}</span>
            </div>
          </div>
        )}

        {/* === IDLE STATE === */}
        {!result && !loading && !error && (
          <Panel className="border-dashed">
            <PanelBody className="py-16 text-center">
              <div className="inline-flex items-center gap-2 mb-4">
                <span className="font-mono text-3xl text-match caret">{'>'}</span>
              </div>
              <div className="label-micro mb-2">CONSOLE · IDLE</div>
              <div className="text-sm text-ink-mid">
                자연어로 질의하세요 · LangGraph 4-노드가 매칭을 처리합니다
              </div>
            </PanelBody>
          </Panel>
        )}
      </div>
    </main>
  );
}
