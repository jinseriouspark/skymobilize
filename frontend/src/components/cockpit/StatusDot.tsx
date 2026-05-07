type Tone = 'danger' | 'match' | 'drone' | 'asset' | 'idle';

const colors: Record<Tone, string> = {
  danger: 'bg-danger',
  match: 'bg-match',
  drone: 'bg-drone',
  asset: 'bg-asset',
  idle: 'bg-ink-low',
};

export function StatusDot({
  tone = 'idle',
  pulse = true,
  size = 'sm',
}: {
  tone?: Tone;
  pulse?: boolean;
  size?: 'xs' | 'sm' | 'md';
}) {
  const sizeClass = { xs: 'w-1.5 h-1.5', sm: 'w-2 h-2', md: 'w-2.5 h-2.5' }[size];
  return (
    <span className={`relative inline-flex ${sizeClass}`}>
      {pulse && tone !== 'idle' && (
        <span className={`absolute inset-0 rounded-full animate-ping opacity-60 ${colors[tone]}`} />
      )}
      <span className={`relative rounded-full ${sizeClass} ${colors[tone]}`} />
    </span>
  );
}
