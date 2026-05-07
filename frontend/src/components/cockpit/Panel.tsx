import { ReactNode } from 'react';

type Tone = 'default' | 'danger' | 'match' | 'drone' | 'asset';

const toneRing: Record<Tone, string> = {
  default: 'border-line',
  danger: 'border-danger/40',
  match: 'border-match/30',
  drone: 'border-drone/30',
  asset: 'border-asset/30',
};

const toneShadow: Record<Tone, string> = {
  default: '',
  danger: 'shadow-glow-danger',
  match: 'shadow-glow-match',
  drone: 'shadow-glow-drone',
  asset: 'shadow-glow-asset',
};

export function Panel({
  children,
  className = '',
  tone = 'default',
  glow = false,
  corners = false,
}: {
  children: ReactNode;
  className?: string;
  tone?: Tone;
  glow?: boolean;
  corners?: boolean;
}) {
  return (
    <div
      className={[
        'relative bg-bg-panel border rounded-md',
        toneRing[tone],
        glow ? toneShadow[tone] : '',
        corners ? 'corner-marks' : '',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
}

export function PanelHeader({
  label,
  right,
  tone = 'default',
}: {
  label: string;
  right?: ReactNode;
  tone?: Tone;
}) {
  const dotColor = {
    default: 'bg-ink-low',
    danger: 'bg-danger',
    match: 'bg-match',
    drone: 'bg-drone',
    asset: 'bg-asset',
  }[tone];
  return (
    <div className="flex items-center justify-between px-4 h-9 border-b border-line">
      <div className="flex items-center gap-2">
        <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
        <span className="label-micro">{label}</span>
      </div>
      {right && <div className="flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function PanelBody({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`p-4 ${className}`}>{children}</div>;
}
