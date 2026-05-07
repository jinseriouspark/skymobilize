import Link from 'next/link';
import { TopBar, Panel, PanelHeader, PanelBody, Badge, Stat, StatusDot } from '@/components/cockpit';

export default function HomePage() {
  return (
    <main className="min-h-screen relative overflow-hidden">
      <TopBar />

      {/* 배경 글로우 + 그리드 */}
      <div className="absolute inset-0 bg-grid pointer-events-none opacity-60" />
      <div
        className="absolute top-0 left-1/2 -translate-x-1/2 w-[1200px] h-[600px] pointer-events-none blur-3xl"
        style={{ background: 'radial-gradient(ellipse at center top, rgba(74,163,255,0.18), transparent 60%)' }}
      />

      <div className="relative max-w-7xl mx-auto px-4 lg:px-6 py-8 lg:py-12">
        {/* === HERO STRIP === */}
        <section className="relative mb-12">
          <div className="flex items-center gap-3 mb-6">
            <Badge tone="danger" pulse>LIVE · OPERATIONS</Badge>
            <span className="label-micro">2026 · 국토교통 데이터활용 경진대회</span>
            <span className="ml-auto label-micro hidden sm:inline">박진슬 · DATA ENG · 8YR</span>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8">
              <div className="font-mono text-[10px] tracking-micro text-drone uppercase mb-4">
                /// 재난 대응 · 민간 자원 동원 · 골든타임
              </div>
              <h1 className="font-display font-semibold tracking-tight leading-[0.95] text-5xl md:text-7xl lg:text-[88px] mb-6">
                <span className="text-ink-high">SKY</span>
                <span className="text-drone glow-drone">MOBILIZE</span>
              </h1>
              <p className="text-ink-mid text-lg max-w-2xl leading-relaxed">
                재난 시 민간 드론을 즉시 동원해 연결하는 매칭 콕핏.<br />
                <span className="text-ink-low">전국 사업자 네트워크 · AI 매칭 알고리즘 · 골든타임 최적화</span>
              </p>
            </div>

            <div className="lg:col-span-4 grid grid-cols-2 gap-px bg-line border border-line rounded-md overflow-hidden">
              <div className="bg-bg-panel p-4">
                <Stat label="ACTIVE OPS" value="6,493" tone="asset" size="lg" hint="민간 드론 사업자" />
              </div>
              <div className="bg-bg-panel p-4">
                <Stat label="GOLDEN TIME" value="<30" unit="MIN" tone="match" size="lg" hint="평균 매칭 도착" />
              </div>
              <div className="bg-bg-panel p-4">
                <Stat label="DATA SRC" value="7+" tone="drone" size="lg" hint="공공·민간 융합" />
              </div>
              <div className="bg-bg-panel p-4">
                <Stat label="MATCH ACC" value="92.4" unit="%" tone="match" size="lg" hint="피트니스 정확도" />
              </div>
            </div>
          </div>
        </section>

        {/* === COLOR LEGEND BAR (컬러 시스템 시연용) === */}
        <Panel className="mb-8" corners>
          <PanelHeader label="SIGNAL · COLOR LEGEND" right={
            <span className="label-micro">H · UMAN · CODE</span>
          } />
          <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-line">
            <LegendCell tone="danger" label="DISASTER" desc="재난 시나리오 · 비상 신호" />
            <LegendCell tone="match" label="MATCH" desc="매칭 결과 · 도착 가능" />
            <LegendCell tone="drone" label="DRONE" desc="드론 자산 · 비행 능력" />
            <LegendCell tone="asset" label="ASSET" desc="민간 자원 · 사업자 풀" />
          </div>
        </Panel>

        {/* === CTA TILES === */}
        <section className="grid md:grid-cols-2 gap-4 mb-8">
          <CTAtile
            href="/matching"
            label="DISPATCH CONSOLE"
            tone="danger"
            title="매칭 대시보드"
            desc="활성 재난 시나리오를 선택하고 3D 지구본에서 매칭 결과를 확인합니다."
            stat="시나리오 → 매칭 → PDF"
          />
          <CTAtile
            href="/agents"
            label="NL · AI CONSOLE"
            tone="match"
            title="자연어 매칭"
            desc="Claude API + LangGraph 4-노드 멀티 에이전트로 자연어 질의를 매칭합니다."
            stat="parse · plan · match · respond"
          />
        </section>

        {/* === EVIDENCE === */}
        <Panel>
          <PanelHeader label="SCORING · EVIDENCE" right={<Badge tone="match" pulse>+15 PT</Badge>} />
          <PanelBody>
            <div className="grid md:grid-cols-3 gap-4">
              <EvidenceCard score="5" label="데이터 융합" tag="DATA · FUSION" />
              <EvidenceCard score="5" label="AI 학습 도구" tag="AI · TRAINING" />
              <EvidenceCard score="5" label="AI 분석 도구" tag="AI · ANALYSIS" />
            </div>
          </PanelBody>
        </Panel>

        <footer className="mt-12 pt-6 border-t border-line flex items-center justify-between text-ink-low">
          <div className="flex items-center gap-3">
            <StatusDot tone="match" />
            <span className="label-micro">박진슬 · pressame@gmail.com</span>
          </div>
          <span className="label-micro">2026 © SKYMOBILIZE</span>
        </footer>
      </div>
    </main>
  );
}

function LegendCell({ tone, label, desc }: {
  tone: 'danger' | 'match' | 'drone' | 'asset';
  label: string;
  desc: string;
}) {
  const dot = {
    danger: 'bg-danger shadow-glow-danger',
    match: 'bg-match shadow-glow-match',
    drone: 'bg-drone shadow-glow-drone',
    asset: 'bg-asset shadow-glow-asset',
  }[tone];
  const text = {
    danger: 'text-danger',
    match: 'text-match',
    drone: 'text-drone',
    asset: 'text-asset',
  }[tone];
  return (
    <div className="p-4 flex items-center gap-3">
      <div className={`w-3 h-3 rounded-full ${dot}`} />
      <div>
        <div className={`font-mono text-xs uppercase tracking-cockpit ${text}`}>{label}</div>
        <div className="text-[11px] text-ink-low mt-0.5">{desc}</div>
      </div>
    </div>
  );
}

function CTAtile({ href, label, tone, title, desc, stat }: {
  href: string;
  label: string;
  tone: 'danger' | 'match' | 'drone';
  title: string;
  desc: string;
  stat: string;
}) {
  const text = { danger: 'text-danger', match: 'text-match', drone: 'text-drone' }[tone];
  const border = {
    danger: 'group-hover:border-danger/60 group-hover:shadow-glow-danger',
    match: 'group-hover:border-match/60 group-hover:shadow-glow-match',
    drone: 'group-hover:border-drone/60 group-hover:shadow-glow-drone',
  }[tone];
  const dot = { danger: 'bg-danger', match: 'bg-match', drone: 'bg-drone' }[tone];
  return (
    <Link href={href} className="group block">
      <div className={`relative bg-bg-panel border border-line rounded-md p-6 transition-all ${border}`}>
        <div className="flex items-center gap-2 mb-4">
          <div className={`w-1.5 h-1.5 rounded-full ${dot}`} />
          <span className="label-micro">{label}</span>
        </div>
        <h2 className="text-2xl font-semibold text-ink-high mb-2">{title}</h2>
        <p className="text-sm text-ink-mid leading-relaxed mb-6">{desc}</p>
        <div className="flex items-center justify-between pt-4 border-t border-line">
          <span className="font-mono text-[11px] text-ink-low">{stat}</span>
          <span className={`font-mono text-xs uppercase tracking-cockpit ${text}`}>
            ENGAGE →
          </span>
        </div>
      </div>
    </Link>
  );
}

function EvidenceCard({ score, label, tag }: { score: string; label: string; tag: string }) {
  return (
    <div className="bg-bg-elev border border-line rounded-sm p-4 flex items-center justify-between">
      <div>
        <div className="label-micro mb-1">{tag}</div>
        <div className="text-sm text-ink-high">{label}</div>
      </div>
      <div className="num text-3xl font-medium text-match glow-match">+{score}</div>
    </div>
  );
}
