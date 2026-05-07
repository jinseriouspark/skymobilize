import { ReactNode } from 'react';

type Tone = 'neutral' | 'danger' | 'match' | 'drone' | 'asset' | 'warn';

const styles: Record<Tone, string> = {
  neutral: 'border-line text-ink-mid bg-bg-elev',
  danger:  'border-danger/40 text-danger bg-danger/10',
  match:   'border-match/30 text-match bg-match/10',
  drone:   'border-drone/30 text-drone bg-drone/10',
  asset:   'border-asset/30 text-asset bg-asset/10',
  warn:    'border-asset/30 text-asset bg-asset/10',
};

export function Badge({
  children,
  tone = 'neutral',
  pulse = false,
  className = '',
}: {
  children: ReactNode;
  tone?: Tone;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 h-5 px-2',
        'text-[10px] font-mono uppercase tracking-cockpit',
        'border rounded-sm',
        styles[tone],
        className,
      ].join(' ')}
    >
      {pulse && (
        <span className="relative flex w-1.5 h-1.5">
          <span className={`absolute inset-0 rounded-full animate-ping opacity-60 ${
            tone === 'danger' ? 'bg-danger' :
            tone === 'match' ? 'bg-match' :
            tone === 'drone' ? 'bg-drone' :
            tone === 'asset' || tone === 'warn' ? 'bg-asset' :
            'bg-ink-mid'
          }`} />
          <span className={`relative w-1.5 h-1.5 rounded-full ${
            tone === 'danger' ? 'bg-danger' :
            tone === 'match' ? 'bg-match' :
            tone === 'drone' ? 'bg-drone' :
            tone === 'asset' || tone === 'warn' ? 'bg-asset' :
            'bg-ink-mid'
          }`} />
        </span>
      )}
      {children}
    </span>
  );
}
