'use client';

import { useEffect, useState } from 'react';

type Phase = 'idle' | 'incoming' | 'dispatching' | 'authorized';

interface Props {
  phase: Phase;
  scenarioLabel?: string;
  goldenTime?: number;
  matchedCount?: number;
}

export function AlertOverlay({ phase, scenarioLabel, goldenTime, matchedCount }: Props) {
  // 매번 phase 변경 시 살짝 시각 흔들림
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (phase === 'incoming') {
      setShake(true);
      const t = setTimeout(() => setShake(false), 600);
      return () => clearTimeout(t);
    }
  }, [phase]);

  if (phase === 'idle') return null;

  const config = {
    incoming: {
      label: 'ALERT · INCOMING',
      title: '재난 발생 감지',
      sub: scenarioLabel || '',
      tone: 'danger' as const,
    },
    dispatching: {
      label: 'COMPUTING · DISPATCH',
      title: '6,493명 매칭 산출 중',
      sub: '데이터 융합 · 적합도 평가 · 골든타임 계산',
      tone: 'asset' as const,
    },
    authorized: {
      label: 'DISPATCH · AUTHORIZED',
      title: matchedCount ? `상위 ${matchedCount}명 동원 권고` : '매칭 완료',
      sub: goldenTime ? `골든타임 ${goldenTime}분` : '',
      tone: 'match' as const,
    },
  }[phase];

  const colors = {
    danger: { ring: 'border-danger', text: 'text-danger glow-danger', bg: 'bg-danger/5' },
    asset: { ring: 'border-asset', text: 'text-asset glow-asset', bg: 'bg-asset/5' },
    match: { ring: 'border-match', text: 'text-match glow-match', bg: 'bg-match/5' },
  }[config.tone];

  return (
    <div
      className={`fixed inset-0 z-50 pointer-events-none flex items-center justify-center ${colors.bg}`}
      style={{ animation: 'alert-fade 0.4s ease-out' }}
    >
      {/* Vignette */}
      <div className="absolute inset-0"
        style={{
          background: phase === 'incoming'
            ? 'radial-gradient(ellipse at center, transparent 30%, rgba(255,59,74,0.18) 100%)'
            : phase === 'dispatching'
            ? 'radial-gradient(ellipse at center, transparent 40%, rgba(255,216,74,0.10) 100%)'
            : 'radial-gradient(ellipse at center, transparent 40%, rgba(16,255,161,0.10) 100%)',
        }}
      />

      {/* Top + bottom scan bars */}
      <div className={`absolute top-0 left-0 right-0 h-px ${colors.ring} opacity-80`} />
      <div className={`absolute bottom-0 left-0 right-0 h-px ${colors.ring} opacity-80`} />
      <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-b from-current to-transparent opacity-30" />

      {/* Center text block */}
      <div
        className={`relative px-12 py-8 border-2 ${colors.ring} bg-bg-base/85 backdrop-blur-md rounded-sm corner-marks`}
        style={shake ? { animation: 'alert-shake 0.6s ease-out' } : undefined}
      >
        <div className="flex items-center gap-3 mb-4">
          <span className={`relative flex w-2.5 h-2.5`}>
            <span className={`absolute inset-0 rounded-full animate-ping opacity-75 ${
              config.tone === 'danger' ? 'bg-danger' :
              config.tone === 'asset' ? 'bg-asset' : 'bg-match'
            }`} />
            <span className={`relative w-2.5 h-2.5 rounded-full ${
              config.tone === 'danger' ? 'bg-danger' :
              config.tone === 'asset' ? 'bg-asset' : 'bg-match'
            }`} />
          </span>
          <span className={`font-mono text-xs uppercase tracking-micro ${colors.text}`}>
            {config.label}
          </span>
        </div>
        <h2 className={`text-3xl font-display font-semibold ${colors.text} mb-2`}>
          {config.title}
        </h2>
        {config.sub && (
          <p className="font-mono text-sm text-ink-mid">{config.sub}</p>
        )}
      </div>

      <style jsx>{`
        @keyframes alert-fade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes alert-shake {
          0%, 100% { transform: translate(0, 0); }
          20% { transform: translate(-3px, 1px); }
          40% { transform: translate(3px, -2px); }
          60% { transform: translate(-2px, 2px); }
          80% { transform: translate(2px, -1px); }
        }
      `}</style>
    </div>
  );
}
