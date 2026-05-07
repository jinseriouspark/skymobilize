import { ReactNode } from 'react';

type Tone = 'default' | 'danger' | 'match' | 'drone' | 'asset';

const valueColor: Record<Tone, string> = {
  default: 'text-ink-high',
  danger: 'text-danger glow-danger',
  match: 'text-match glow-match',
  drone: 'text-drone glow-drone',
  asset: 'text-asset glow-asset',
};

export function Stat({
  label,
  value,
  unit,
  hint,
  tone = 'default',
  size = 'md',
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: string;
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const valueSize = {
    sm: 'text-lg',
    md: 'text-2xl',
    lg: 'text-3xl',
    xl: 'text-5xl',
  }[size];

  return (
    <div className="flex flex-col gap-1">
      <span className="label-micro">{label}</span>
      <div className="flex items-baseline gap-1.5">
        <span className={`num font-medium ${valueSize} ${valueColor[tone]}`}>
          {value}
        </span>
        {unit && <span className="text-xs text-ink-low font-mono">{unit}</span>}
      </div>
      {hint && <span className="text-[10px] text-ink-low">{hint}</span>}
    </div>
  );
}
